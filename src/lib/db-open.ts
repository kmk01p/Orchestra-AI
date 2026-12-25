import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool, type PoolClient } from "pg";
import { dbConfig } from "./db-ssl";
import type { Embedded } from "./db-embedded";

/**
 * DB 열기
 * - 서버판: DATABASE_URL 의 Postgres에 접속
 * - 실행파일판: ORCH_DATA_DIR 이 있으면 앱 안에 든 Postgres(PGlite)를 그 폴더에서 연다. 표 만들기(마이그레이션)도 여기서 한다.
 */
const g = globalThis as unknown as { pgPool?: Pool; pgEmbedded?: Promise<Embedded> };
export const embeddedDir = () => process.env.ORCH_DATA_DIR || "";

export function openPool(): Pool {
  if (g.pgPool) return g.pgPool;
  if (!embeddedDir()) return (g.pgPool = new Pool({ ...dbConfig(process.env.DATABASE_URL), max: Number(process.env.DATABASE_POOL_MAX) || 10 }));
  const pool = {
    query: async (sql: string, params?: unknown[]) => (await openEmbeddedDb()).pool.query(sql, params),
    connect: async () => (await openEmbeddedDb()).pool.connect() as Promise<PoolClient>,
    on: () => pool,
    end: async () => { if (g.pgEmbedded) await (await g.pgEmbedded).close(); },
  };
  return (g.pgPool = pool as unknown as Pool);
}

/** 앱 안에 든 DB (한 번만 연다). 여러 화면이 동시에 불러도 같은 것을 돌려준다 */
export function openEmbeddedDb(): Promise<Embedded> {
  return (g.pgEmbedded ??= start());
}

async function start(): Promise<Embedded> {
  const dir = embeddedDir();
  const { openEmbedded } = await import("./db-embedded");
  const db = await openEmbedded(join(dir, "db"));
  await migrate(db);
  return db;
}

/** scripts/migrate.mjs 와 같은 일: db/migrations/*.sql 을 이름순으로 한 번씩 */
async function migrate(db: Embedded) {
  const dir = process.env.ORCH_MIGRATIONS_DIR || join(/* turbopackIgnore: true */ process.cwd(), "db", "migrations");
  if (!existsSync(/* turbopackIgnore: true */ dir)) throw new Error(`DB 표 만들기 파일이 없어요: ${dir}`);
  await db.admin("CREATE TABLE IF NOT EXISTS _migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())");
  const done = new Set((await db.admin("SELECT name FROM _migrations")).rows.map((r) => r.name as string));
  const todo = readdirSync(/* turbopackIgnore: true */ dir).filter((f) => f.endsWith(".sql") && !done.has(f)).sort();
  for (const file of todo) {
    const sql = readFileSync(/* turbopackIgnore: true */ join(dir, file), "utf8");
    try {
      await db.admin(`BEGIN;\n${sql}\n;INSERT INTO _migrations (name) VALUES ('${file.replace(/'/g, "''")}');\nCOMMIT;`);
    } catch (e) {
      await db.admin("ROLLBACK").catch(() => {});
      throw new Error(`${file}: ${(e as Error).message}`);
    }
  }
  if (todo.length) console.log(`[오케스트라] DB 준비 끝 (${todo.length}개 적용)`);
}

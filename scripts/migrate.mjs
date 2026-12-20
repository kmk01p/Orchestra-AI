// DB 마이그레이션 실행기: db/migrations/*.sql 을 이름순으로 한 번씩 실행한다.
//   node scripts/migrate.mjs          → 아직 안 한 마이그레이션만 실행
//   node scripts/migrate.mjs --reset  → 모든 테이블 삭제 후 처음부터 (개발용!)
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
loadEnv(join(root, ".env"));

const url = process.env.DATABASE_ADMIN_URL;
if (!url) {
  console.error("❌ DATABASE_ADMIN_URL 이 없습니다. .env.example 을 .env 로 복사하세요.");
  process.exit(1);
}

// 바깥 DB(Supabase 등) 암호화 연결: src/lib/db-ssl.ts 와 같은 규칙
function dbConfig(u) {
  const mode = (process.env.DATABASE_SSL ?? "").toLowerCase();
  const on = mode === "require" || mode === "verify" || (mode !== "off" && /supabase\.(co|com)/i.test(u));
  if (!on) return { connectionString: u };
  const x = new URL(u); x.searchParams.delete("sslmode"); x.searchParams.delete("ssl");
  const ca = process.env.DATABASE_CA_FILE ? readFileSync(process.env.DATABASE_CA_FILE, "utf8") : undefined;
  return { connectionString: x.toString(), ssl: ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false } };
}
const client = new pg.Client(dbConfig(url));
await client.connect();

if (process.argv.includes("--reset")) {
  console.log("⚠️  --reset: public 스키마를 비웁니다 (개발용)");
  await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await client.query("GRANT ALL ON SCHEMA public TO public;");
}

await client.query(`CREATE TABLE IF NOT EXISTS _migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())`);
const done = new Set((await client.query("SELECT name FROM _migrations")).rows.map((r) => r.name));
const available = new Set(
  (await client.query("SELECT name FROM pg_available_extensions")).rows.map((r) => r.name),
);

const dir = join(root, "db", "migrations");
for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
  if (done.has(file)) continue;
  const sql = readFileSync(join(dir, file), "utf8");
  const need = sql.match(/@requires-extension (\w+)/)?.[1];
  if (need && !available.has(need)) {
    console.log(`⏭️  ${file} 건너뜀 (Postgres에 '${need}' 확장이 없음 — docker compose의 pgvector 이미지를 쓰면 해결)`);
    continue;
  }
  process.stdout.write(`▶️  ${file} ... `);
  await client.query("BEGIN");
  try {
    await client.query(sql);
    await client.query("INSERT INTO _migrations (name) VALUES ($1)", [file]);
    await client.query("COMMIT");
    console.log("완료");
  } catch (e) {
    await client.query("ROLLBACK");
    console.log("실패");
    console.error(e.message);
    process.exit(1);
  }
}
// 운영 서버: 앱 계정 비밀번호를 개발용 기본값에서 바꾼다 (APP_DB_PASSWORD 가 있을 때만)
if (process.env.APP_DB_PASSWORD) {
  await client.query(`ALTER ROLE orchestra_app PASSWORD ${client.escapeLiteral(process.env.APP_DB_PASSWORD)}`);
  console.log("🔑 orchestra_app 비밀번호를 APP_DB_PASSWORD 값으로 바꿨어요");
}
await client.end();
console.log("✅ 마이그레이션 끝");

function loadEnv(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

import { Duplex } from "node:stream";
import { mkdirSync } from "node:fs";
import pg, { type Pool, type PoolClient, type QueryResult } from "pg";

/**
 * 실행파일(맥·윈도우)용 내장 DB.
 * Postgres를 통째로 담은 PGlite를 앱 안에서 돌린다. 도커도, 따로 설치하는 DB도 필요 없다.
 * - 권한 낮은 orchestra_app 역할 + RLS는 서버판과 똑같이 적용된다 (프로젝트끼리 자료가 섞이지 않게).
 * - PGlite는 '창구가 하나'라서, 여기서 줄을 세워 여러 요청이 pg의 Pool처럼 쓰게 해 준다.
 *   트랜잭션(BEGIN~COMMIT) 동안은 그 손님이 창구를 붙잡는다.
 */
type Lite = { execProtocolRaw(m: Uint8Array): Promise<Uint8Array>; close(): Promise<void>; waitReady: Promise<void> };

/** pg 드라이버의 네트워크 자리에 PGlite를 끼운다: 값 변환 규칙이 서버판(pg)과 완전히 같아진다 */
class LiteStream extends Duplex {
  private chain: Promise<void> = Promise.resolve();
  constructor(private lite: Lite) { super(); }
  connect() { queueMicrotask(() => this.emit("connect")); return this; }
  setNoDelay() { return this; }
  setKeepAlive() { return this; }
  ref() { return this; }
  unref() { return this; }
  _read() {}
  _write(chunk: Buffer, _enc: string, cb: (e?: Error | null) => void) {
    this.chain = this.chain.then(async () => {
      if (chunk[0] === 0x58) { this.push(null); return; } // 'X' = 접속 끊기
      const out = await this.lite.execProtocolRaw(new Uint8Array(chunk));
      if (out.length) this.push(Buffer.from(out));
    });
    this.chain.then(() => cb(), cb);
  }
}

class Turn {
  private tail: Promise<void> = Promise.resolve();
  take(): Promise<() => void> {
    let done!: () => void;
    const mine = new Promise<void>((r) => (done = r));
    const before = this.tail;
    this.tail = before.then(() => mine);
    return before.then(() => done);
  }
}

export type Embedded = { pool: Pool; admin: (sql: string, params?: unknown[]) => Promise<QueryResult>; close: () => Promise<void> };

export async function openEmbedded(dir: string): Promise<Embedded> {
  const [{ PGlite }, { pgcrypto }, { vector }] = await Promise.all([
    import("@electric-sql/pglite"), import("@electric-sql/pglite/contrib/pgcrypto"), import("@electric-sql/pglite-pgvector"),
  ]);
  mkdirSync(dir, { recursive: true });
  const lite = new PGlite({ dataDir: dir, extensions: { pgcrypto, vector } });
  await lite.waitReady;
  const real = new pg.Client({ user: "postgres", database: "postgres", stream: () => new LiteStream(lite as unknown as Lite) as never });
  await real.connect();

  const turn = new Turn();
  let tenantNow = "";   // 창구에 지금 찍혀 있는 출입증
  let asApp = false;    // 지금 권한 낮은 역할인가

  class Session {
    private tenant = "";
    private free: (() => void) | null = null; // 트랜잭션 동안 잡고 있는 차례표
    query = async (sql: string, params?: unknown[]): Promise<QueryResult> => {
      const word = /^\s*(BEGIN|COMMIT|ROLLBACK)\b/i.exec(sql)?.[1].toUpperCase();
      if (word !== "BEGIN" && word && !this.free) return { rows: [], rowCount: 0 } as unknown as QueryResult;
      const held = this.free;
      const free = held ?? (await turn.take());
      try {
        if (!held) {
          if (!asApp) { await real.query("SET ROLE orchestra_app"); asApp = true; }
          if (tenantNow !== this.tenant) { await real.query("SELECT set_config('app.tenant_id', $1, false)", [this.tenant]); tenantNow = this.tenant; }
        }
        const r = await real.query(sql, params as never);
        if (/set_config\('app\.tenant_id',.*false\)/.test(sql)) this.tenant = tenantNow = String((r.rows[0] as { set_config: string }).set_config ?? "");
        if (word === "BEGIN") this.free = free;
        return r;
      } finally {
        if (word === "COMMIT" || word === "ROLLBACK") { this.free = null; free(); }
        else if (!this.free) free();
      }
    };
    release = () => { if (this.free) void this.query("ROLLBACK").catch(() => {}); };
  }

  const pool = {
    query: (sql: string, params?: unknown[]) => new Session().query(sql, params),
    connect: async () => new Session() as unknown as PoolClient,
    on: () => pool, end: async () => {},
  };
  return {
    pool: pool as unknown as Pool,
    admin: async (sql, params) => {
      const free = await turn.take();
      try {
        if (asApp) { await real.query("RESET ROLE"); asApp = false; }
        return await real.query(sql, params as never);
      } finally { free(); }
    },
    close: async () => { const free = await turn.take(); try { await lite.close(); } finally { free(); } },
  };
}

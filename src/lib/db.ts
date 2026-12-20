import { Pool, type PoolClient } from "pg";
import { inLang } from "./i18n-server";
import { dbConfig } from "./db-ssl";

// 앱은 RLS를 우회할 수 없는 orchestra_app 계정으로만 접속한다.
const globalForPool = globalThis as unknown as { pgPool?: Pool };
export const pool =
  globalForPool.pgPool ?? new Pool({ ...dbConfig(process.env.DATABASE_URL), max: Number(process.env.DATABASE_POOL_MAX) || 10 });
if (process.env.NODE_ENV !== "production") globalForPool.pgPool = pool;

/**
 * 테넌트 컨텍스트 안에서 DB 작업을 실행한다.
 * 트랜잭션 시작 → app.tenant_id 설정 → fn 실행 → 커밋.
 * RLS 정책이 app.tenant_id 로 행을 걸러내므로, 이 함수 밖에서는 업무 데이터가 하나도 안 보인다.
 * (비유: 출입증을 찍고 들어가야만 그 회사 사무실 서류가 보인다)
 */
export async function withTenant<T>(tenantId: string, fn: (db: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    const result = await inLang(client, tenantId, () => fn(client)); // 이 회사의 언어로
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

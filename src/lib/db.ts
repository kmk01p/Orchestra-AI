import type { Pool, PoolClient } from "pg";
import { inLang } from "./i18n-server";
import { openPool } from "./db-open";

// 앱은 RLS를 우회할 수 없는 orchestra_app 계정으로만 접속한다. (실행파일판은 앱 안에 든 DB를 쓴다: db-open.ts)
export const pool: Pool = openPool();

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

/**
 * withTenant와 같지만 한 묶음(트랜잭션)으로 잠그지 않고 한 줄씩 바로 저장한다.
 * AI에게 물어보는 동안(몇 초~몇십 초) DB를 붙잡고 있지 않게, 중간에 AI를 부르는 일은 이것을 쓴다.
 */
export async function withTenantSteps<T>(tenantId: string, fn: (db: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("SELECT set_config('app.tenant_id', $1, false)", [tenantId]);
    return await inLang(client, tenantId, () => fn(client));
  } finally {
    await client.query("SELECT set_config('app.tenant_id', '', false)").catch(() => {});
    client.release();
  }
}

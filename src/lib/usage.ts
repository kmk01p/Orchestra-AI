import { VERSION } from "@/lib/version";
import type { PoolClient } from "pg";
import { pool } from "./db";
import { isLocal } from "./mode";

/**
 * 익명 사용 통계 (설치형에서만, 동의한 사람만).
 * 보내는 것: 무작위 설치 번호, 앱 버전, 운영체제, 날짜, 실행 횟수·결과물 수·토큰 수, 한 문항 설문의 시간 두 개.
 * 보내지 않는 것: 이름, 이메일, 프로젝트·작업 제목, 대화, 파일, 결과물 내용, AI 키.
 * USAGE_URL=off 면 기능 전체가 꺼진다.
 */
const URL_ = process.env.USAGE_URL || "https://orchestra-ai-team.vercel.app/api/usage";
export const usageOn = () => isLocal() && URL_ !== "off";
export type Consent = "yes" | "no" | null;

export const getConsent = async () => (await pool.query<{ consent: Consent }>("SELECT consent FROM usage_state")).rows[0]?.consent ?? null;

/** 동의하면 그때부터 센다 (예전 기록은 보내지 않는다). 거두면 번호와 보내려던 묶음까지 지운다 */
export async function setConsent(yes: boolean) {
  if (yes) await pool.query("UPDATE usage_state SET consent = 'yes', install_id = COALESCE(install_id, gen_random_uuid()), sent_to = CASE WHEN consent = 'yes' THEN sent_to ELSE now() END");
  else await pool.query("UPDATE usage_state SET consent = 'no', install_id = NULL, sent_to = NULL, pending = NULL");
}

/** 물어볼 만한 일: 최근 3일 안에 진짜 AI로 끝낸, 아직 묻지 않은 일. 하루에 한 번만 묻는다 */
export async function nextQuestion(db: PoolClient) {
  const r = await db.query<{ id: string; title: string }>(
    `SELECT t.id, t.title FROM tasks t
      WHERE t.status = 'done' AND t.source <> 'meeting' AND t.updated_at > now() - interval '3 days'
        AND NOT EXISTS (SELECT 1 FROM usage_answers WHERE created_at > now() - interval '20 hours')
        AND NOT EXISTS (SELECT 1 FROM usage_answers a WHERE a.task_id = t.id)
        AND EXISTS (SELECT 1 FROM worker_sessions w WHERE w.task_id = t.id AND w.status = 'completed' AND w.model <> 'mock')
      ORDER BY t.updated_at DESC LIMIT 1`);
  return r.rows[0] ?? null;
}

/** 답 저장. 실제 걸린 시간은 첫 세션 시작부터 마지막 세션 끝까지 (쉬었던 시간도 넣어 부풀리지 않는다) */
export const answer = (db: PoolClient, taskId: string, manual: number | null) => db.query(
  `INSERT INTO usage_answers (task_id, manual_min, actual_min)
   SELECT t.id, $2::int, GREATEST(1, ceil(extract(epoch FROM max(w.ended_at) - min(w.started_at)) / 60))::int
     FROM tasks t JOIN worker_sessions w ON w.task_id = t.id AND w.status = 'completed' AND w.model <> 'mock'
    WHERE t.id = $1 AND t.status = 'done' GROUP BY t.id
   ON CONFLICT (task_id) DO NOTHING`, [taskId, manual]);

let sending = false;
/** 모아 둔 횟수를 보낸다. 실패하면 조용히 두고 다음에 똑같은 묶음을 다시 보낸다 */
export async function sendUsage() {
  if (!usageOn() || sending) return;
  sending = true;
  try {
    const p = (await pool.query<{ p: Record<string, unknown> | null }>("SELECT usage_collect() AS p")).rows[0].p;
    if (!p) return;
    const { till: _till, ...counts } = p;
    const r = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({ ...counts, app: VERSION, os: process.platform }) });
    // 400 = 받는 쪽이 이해하지 못한 묶음. 계속 다시 보내지 않고 버린다
    if (r.ok || r.status === 400) await pool.query("SELECT usage_ack($1)", [p.batch]);
  } catch { /* 인터넷이 없으면 다음에 */ } finally { sending = false; }
}

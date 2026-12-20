import { tx } from "@/lib/i18n";
import { inLang } from "../i18n-server";
import { pool } from "../db";
import type { PoolClient } from "pg";
import { HttpError } from "../http";
import { getLead, say, setActivity } from "./office";
import * as H from "./handlers";
import { relang } from "./relang";

/**
 * 오케스트레이션 엔진: jobs 테이블에서 쪽지를 하나씩 꺼내 처리한다.
 * - 여러 회사(테넌트)의 쪽지가 섞여 있어도, 쪽지마다 그 회사의 '출입증(app.tenant_id)'을 찍고 처리하므로
 *   다른 회사 데이터에 손댈 수 없다(RLS).
 * - 각 단계를 바로바로 저장(autocommit)해서 가상 오피스 화면에 아바타 움직임이 실시간으로 보이게 한다.
 */
const HANDLERS: Record<string, (ctx: { db: import("pg").PoolClient; tenantId: string }, p: never) => Promise<unknown>> = {
  "manager.handle": H.managerHandle,
  "worker.run": H.workerRun,
  "review.run": H.reviewRun,
  "approval.after": H.approvalAfter,
  "meeting.run": H.meetingRun,
  "routine.run": H.routineRun,
  "bot.settle": H.botSettle,
  "bot.retire": H.botRetire,
  "org.relang": relang,
};

type Job = { id: string; tenant_id: string; type: string; payload: unknown; attempts: number };

async function runOne(): Promise<boolean> {
  const claimed = await pool.query<Job>("SELECT * FROM claim_job()");
  const job = claimed.rows[0];
  if (!job) return false;
  const db = await pool.connect();
  try {
    await db.query("SELECT set_config('app.tenant_id', $1, false)", [job.tenant_id]);
    const handler = HANDLERS[job.type];
    if (!handler) throw new Error(`unknown job type ${job.type}`);
    await inLang(db, job.tenant_id, () => handler({ db, tenantId: job.tenant_id }, job.payload as never));
    await db.query("UPDATE jobs SET status = 'done' WHERE id = $1", [job.id]);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`[engine] job ${job.id} ${job.type} failed:`, msg);
    // 한도·연결 문제(다시 해도 똑같은 오류)는 바로 멈추고, 마지막 실패면 대표에게 팀장 입으로 알려 준다
    const final = (e instanceof HttpError && [402, 409, 429].includes(e.status)) || job.attempts >= 3;
    await db.query(
      `UPDATE jobs SET status = CASE WHEN $3 THEN 'failed' ELSE 'queued' END,
              run_at = now() + interval '10 seconds', last_error = $2 WHERE id = $1`, [job.id, msg, final]).catch(() => {});
    if (final) await inLang(db, job.tenant_id, () => tellFailure(db, job, msg)).catch(() => {});
  } finally {
    await db.query("SELECT set_config('app.tenant_id', '', false)").catch(() => {});
    db.release();
  }
  return true;
}

async function tellFailure(db: PoolClient, job: Job, msg: string) {
  const p = (job.payload ?? {}) as { botId?: string; taskId?: string };
  let botId = p.botId;
  if (p.taskId) {
    const t = (await db.query<{ owner_bot_id: string }>(`UPDATE tasks SET status = 'failed', updated_at = now() WHERE id = $1 AND status NOT IN ('done') RETURNING owner_bot_id`, [p.taskId])).rows[0];
    botId = botId ?? t?.owner_bot_id;
  }
  if (botId) await setActivity(db, botId, "idle");
  // 대표는 팀장하고만 이야기하므로, 실패 소식도 팀장 대화방에 남긴다
  const lead = await getLead(db);
  if (lead) await say(db, job.tenant_id, lead.id, tx("일을 이어서 하지 못했어요. {0}", [msg.split("\n")[0]]), p.taskId ?? null, "system");
}

let started = false;
/** 엔진 시작: 동시에 N개의 쪽지를 처리하는 일꾼 루프를 돌린다 */
export function startEngine(concurrency = Number(process.env.ENGINE_CONCURRENCY ?? 4)) {
  if (started) return;
  started = true;
  console.log(tx("[engine] 오케스트레이션 엔진 시작 (동시 처리 {0}개, {1})", [concurrency, process.env.ANTHROPIC_API_KEY ? "실제 AI" : "모의 모드"]));
  // 반복 업무 예약 확인 (30초마다): 시간이 된 예약을 쪽지로 바꿔 넣는다
  const tick = () => pool.query("SELECT fire_due_routines() AS n")
    .then((r) => { if (r.rows[0].n) console.log(tx("[engine] 반복 업무 {0}건 시작", [r.rows[0].n])); })
    .catch((e) => console.error("[engine] routine tick", e.message));
  // 인사팀 자동 퇴근 (30초마다): 일이 없는 팀장을 퇴근시켜 AI 사용을 막는다
  const hr = () => pool.query("SELECT hr_auto_offduty()").catch((e) => console.error("[engine] hr tick", e.message));
  tick(); hr();
  setInterval(() => { tick(); hr(); }, 30_000);
  for (let i = 0; i < concurrency; i++) {
    (async function loop() {
      for (;;) {
        try {
          if (!(await runOne())) await new Promise((r) => setTimeout(r, 700));
        } catch (e) {
          console.error("[engine] loop error", e);
          await new Promise((r) => setTimeout(r, 3000));
        }
      }
    })();
  }
}

import { guideCheck, guidePlan, guideWeek } from "../guide";
import { tx } from "@/lib/i18n";
import { inLang } from "../i18n-server";
import { pool, withTenant } from "../db";
import type { PoolClient } from "pg";
import { HttpError } from "../http";
import { getLead, say, setActivity } from "./office";
import * as H from "./handlers";
import { rested, waitFor } from "./plan";
import { relang } from "./relang";
import { wikiIngest } from "./wiki";
import { fileSummary } from "./file-summary";
import { sendUsage } from "../usage";
import { inTopic } from "./topic";
import { addWork, TIMED_JOBS } from "./overtime";

/**
 * 오케스트레이션 엔진: jobs 테이블에서 쪽지를 하나씩 꺼내 처리한다.
 * - 여러 회사(테넌트)의 쪽지가 섞여 있어도, 쪽지마다 그 회사의 '출입증(app.tenant_id)'을 찍고 처리하므로
 *   다른 회사 데이터에 손댈 수 없다(RLS).
 * - 각 단계를 바로바로 저장(autocommit)해서 가상 오피스 화면에 아바타 움직임이 실시간으로 보이게 한다.
 */
const HANDLERS: Record<string, (ctx: { db: import("pg").PoolClient; tenantId: string; attempt?: number }, p: never) => Promise<unknown>> = {
  "manager.handle": H.managerHandle,
  "worker.run": H.workerRun,
  "review.run": H.reviewRun,
  "approval.after": H.approvalAfter,
  "meeting.run": H.meetingRun,
  "routine.run": H.routineRun,
  "bot.settle": H.botSettle,
  "bot.retire": H.botRetire,
  "org.relang": relang,
  "file.summary": fileSummary,
  "wiki.ingest": wikiIngest,
  "doc.step": H.docStep,
  "plan.auto": H.planAuto,
  "task.due": H.dueCheck,
  "guide.plan": guidePlan,
  "guide.check": guideCheck,
  "guide.week": guideWeek,
};

type Job = { id: string; tenant_id: string; type: string; payload: unknown; attempts: number };
const topicOf = (job: Job) => (job.payload as { topic?: number } | null)?.topic ?? null;

async function runOne(): Promise<boolean> {
  const claimed = await pool.query<Job>("SELECT * FROM claim_job()");
  const job = claimed.rows[0];
  if (!job) return false;
  const db = await pool.connect();
  // 큰 일을 나눠 하면 5분이 넘을 수 있다. 일하는 동안 1분마다 '아직 하는 중'이라고 표시해 같은 쪽지를 두 번 꺼내지 않게 한다
  // 작업 시간 제한도 여기서 잰다: 일한 만큼 더하고, 정한 시간을 넘으면 멈춘다
  const timed = TIMED_JOBS.includes(job.type) ? (job.payload as { taskId?: string } | null)?.taskId : undefined;
  let since = Date.now();
  const spent = () => { const s = (Date.now() - since) / 1000; since = Date.now(); return s; };
  const beat = setInterval(() => {
    withTenant(job.tenant_id, async (c) => {
      await c.query("UPDATE jobs SET locked_at = now() WHERE id = $1 AND status = 'running'", [job.id]);
      if (timed) await inLang(c, job.tenant_id, () => inTopic(topicOf(job), () => addWork(c, job.tenant_id, timed, spent())));
    }).catch((e) => console.error("[engine] beat", (e as Error).message));
  }, Number(process.env.ENGINE_BEAT_MS) || 60_000);
  try {
    await db.query("SELECT set_config('app.tenant_id', $1, false)", [job.tenant_id]);
    const handler = HANDLERS[job.type];
    if (!handler) throw new Error(`unknown job type ${job.type}`);
    await inLang(db, job.tenant_id, () => inTopic(topicOf(job), () => handler({ db, tenantId: job.tenant_id, attempt: job.attempts }, job.payload as never)));
    await db.query("UPDATE jobs SET status = 'done' WHERE id = $1", [job.id]);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (await inLang(db, job.tenant_id, () => putOff(db, job, e)).catch(() => false)) return true;
    console.error(`[engine] job ${job.id} ${job.type} failed:`, msg);
    // 한도·연결 문제(다시 해도 똑같은 오류)는 바로 멈추고, 마지막 실패면 대표에게 팀장 입으로 알려 준다
    const final = (e instanceof HttpError && [402, 409, 429].includes(e.status)) || job.attempts >= 3;
    await db.query(
      `UPDATE jobs SET status = CASE WHEN $3 THEN 'failed' ELSE 'queued' END,
              run_at = now() + interval '10 seconds', last_error = $2 WHERE id = $1`, [job.id, msg, final]).catch(() => {});
    if (final) await inLang(db, job.tenant_id, () => inTopic(topicOf(job), () => tellFailure(db, job, msg))).catch(() => {});
  } finally {
    clearInterval(beat);
    if (timed) await inLang(db, job.tenant_id, () => inTopic(topicOf(job), () => addWork(db, job.tenant_id, timed, spent()))).catch((e) => console.error("[engine] work time", (e as Error).message));
    await db.query("SELECT set_config('app.tenant_id', '', false)").catch(() => {});
    db.release();
  }
  return true;
}

/**
 * 무료 한도에 걸렸거나(429·503) 이미 취소한 일이면 실패로 치지 않는다.
 * 한도: 쪽지를 나중으로 미뤄 저절로 이어 하게 한다 / 취소: 조용히 끝낸다
 */
async function putOff(db: PoolClient, job: Job, e: unknown): Promise<boolean> {
  const p = (job.payload ?? {}) as { taskId?: string; _retry?: number };
  if (p.taskId) {
    const st = (await db.query<{ status: string }>(`SELECT status FROM tasks WHERE id = $1`, [p.taskId])).rows[0]?.status;
    if (st === "cancelled") { await db.query(`UPDATE jobs SET status = 'done', last_error = 'cancelled' WHERE id = $1`, [job.id]); return true; }
  }
  if (!(e instanceof HttpError) || !["worker.run", "review.run", "doc.step", "routine.run"].includes(job.type)) return false;
  const n = p._retry ?? 0, sec = waitFor(e.status, n);
  if (sec === null) return false;
  console.log(`[engine] job ${job.id} ${job.type} rests ${sec}s (${e.status})`);
  await db.query(`UPDATE jobs SET status = 'queued', attempts = 0, run_at = now() + make_interval(secs => $2), last_error = $3, payload = payload || jsonb_build_object('_retry', $4::int) WHERE id = $1`,
    [job.id, sec, e.message.slice(0, 500), n + 1]);
  if (p.taskId) await rested(db, job.tenant_id, p.taskId, sec, e.status, n === 0);
  return true;
}

async function tellFailure(db: PoolClient, job: Job, msg: string) {
  const p = (job.payload ?? {}) as { botId?: string; taskId?: string };
  let botId = p.botId;
  if (p.taskId) {
    const t = (await db.query<{ owner_bot_id: string }>(`UPDATE tasks SET status = 'failed', updated_at = now() WHERE id = $1 AND status NOT IN ('done', 'cancelled') RETURNING owner_bot_id`, [p.taskId])).rows[0];
    await db.query(`UPDATE worker_sessions SET status = 'failed', ended_at = now() WHERE task_id = $1 AND status IN ('running', 'queued')`, [p.taskId]);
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
  // 팀장이 먼저 하는 점검과 매주 제안 (5분마다): 때가 된 프로젝트에만 쪽지를 넣는다
  const guide = () => pool.query("SELECT fire_guide_checks()").catch((e) => console.error("[engine] guide tick", e.message));
  // 쪽지를 잃어버리고 멈춘 일 (5분마다): 앱이 도중에 꺼졌던 일을 찾아 다시 시작한다
  const revive = () => pool.query("SELECT revive_tasks() AS n")
    .then((r) => { if (r.rows[0].n) console.log(`[engine] revived ${r.rows[0].n} lost task(s)`); })
    .catch((e) => console.error("[engine] revive tick", e.message));
  tick(); hr(); guide(); revive();
  setInterval(() => { tick(); hr(); }, 30_000);
  setInterval(() => { guide(); revive(); }, 300_000);
  // 익명 사용 통계 (동의한 사람만): 켜고 1분 뒤, 그다음 1시간마다
  setTimeout(sendUsage, Number(process.env.USAGE_FIRST_MS) || 60_000);
  setInterval(sendUsage, 3_600_000);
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

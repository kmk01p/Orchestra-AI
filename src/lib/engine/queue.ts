import type { PoolClient } from "pg";

export type JobType =
  | "bot.settle" | "manager.handle" | "worker.run" | "review.run" | "approval.after" | "meeting.run" | "bot.retire" | "routine.run" | "org.relang" | "file.summary"
  | "doc.step" | "plan.auto" | "task.due" | "guide.plan" | "guide.check" | "guide.week" | "wiki.ingest";

/** 엔진에게 '할 일 쪽지'를 남긴다. delaySec 뒤에 처리된다. (현재 테넌트에만 넣을 수 있음: RLS) */
export async function enqueue(db: PoolClient, tenantId: string, type: JobType, payload: object, delaySec = 0) {
  await db.query(
    `INSERT INTO jobs (tenant_id, type, payload, run_at) VALUES ($1, $2, $3, now() + make_interval(secs => $4))`,
    [tenantId, type, payload, delaySec]);
}

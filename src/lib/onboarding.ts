import type { PoolClient } from "pg";
import type { ChatMessage } from "./atlas/atlas";
import { HttpError } from "./http";
import type { Kind, Org } from "./org/types";

export type OnboardingRow = { id: string; status: string; transcript: ChatMessage[]; proposed_org: Org | null; kind: Kind; name: string };

export async function loadOnboarding(db: PoolClient, id: string) {
  const { rows } = await db.query<OnboardingRow>(
    `SELECT o.id, o.status, o.transcript, o.proposed_org, t.kind, t.name
       FROM onboarding_sessions o CROSS JOIN tenants t WHERE o.id = $1 FOR UPDATE OF o`, [id]);
  if (!rows[0]) throw new HttpError(404, "인터뷰를 찾을 수 없어요. 처음부터 다시 시작해 주세요.");
  return rows[0];
}

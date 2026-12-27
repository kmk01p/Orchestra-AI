/**
 * 팀원과 하는 통화. 팀원은 자기가 하는 일과 만든 결과물을 알고 짧은 말로 답한다.
 * 통화로 부탁한 새 일은 팀장 대화방에 대표의 말로 남겨 팀장이 나누게 한다: 통화라고 검수나 결재를 건너뛰지 않는다.
 */
import type { PoolClient } from "pg";
import { z } from "zod";
import { HttpError } from "../http";
import { tx } from "../i18n";
import { callJSON, isMock } from "../llm";
import { ownerContext } from "./common";
import { mockCall } from "./mock";
import { activeBots, getLead } from "./office";
import { enqueue } from "./queue";

const Reply = z.object({
  say: z.string().min(1).max(1200).describe("전화로 할 말. 한두 문장, 많아야 세 문장. 표·목록·기호 없이 말하듯이"),
  task: z.string().max(1000).default("").describe("대표가 새로 해 달라고 하거나 고쳐 달라고 한 일이 있으면 그 부탁을 빠짐없이 한 문장으로. 묻기만 했으면 빈 문자열"),
});
export type CallWork = { title: string; status: string; text: string };

export async function memberCall(db: PoolClient, tenantId: string, botId: string, text: string, said: { who: "me" | "bot"; text: string }[]): Promise<{ say: string; passed: boolean }> {
  const bot = (await activeBots(db)).find((b) => b.id === botId);
  if (!bot || bot.is_system) throw new HttpError(404, "팀원을 찾을 수 없어요.");
  if (bot.role === "lead") throw new HttpError(400, "팀장과의 통화는 대화방으로 이어져요.");
  const work = (await db.query<CallWork>(
    `SELECT t.title, t.status, COALESCE((SELECT left(content, 1500) FROM deliverables d WHERE d.task_id = t.id ORDER BY version DESC LIMIT 1), '') AS text
       FROM tasks t WHERE t.owner_bot_id = $1 AND t.status <> 'cancelled' ORDER BY t.updated_at DESC LIMIT 4`, [bot.id])).rows;
  const r = (await isMock(db)) ? mockCall(bot, work, text) : (await callJSON({
    db, tier: "light", source: "atlas", schema: Reply, maxTokens: 500, effort: "low",
    system: `${bot.soul_md}

지금 대표와 화상통화 중이다. 당신은 ${bot.name}이다. 소리로 읽히므로 짧게 말하듯이 답한다.
- 아래 '내 일'에 있는 것만 안다. 없는 것은 모른다고 말하고, 하지 않은 일을 했다고 하지 않는다.
- 새 일을 부탁받으면 task에 적고, 팀장에게 전하겠다고 말한다. 직접 시작했다고 말하지 않는다. 결재와 발송도 통화로 끝낼 수 없다.${await ownerContext(db)}

## 내 일
${work.map((w) => `- ${w.title} (${w.status})${w.text ? `\n  결과물 앞부분: ${w.text.replace(/\s+/g, " ")}` : ""}`).join("\n") || "아직 맡은 일이 없다"}`,
    messages: [...merge(said), { role: "user", content: text }],
  })).data;
  const lead = r.task.trim() ? await getLead(db) : null;
  if (lead) {
    const ask = tx("{0} 님과 통화하면서 부탁한 일이에요: {1}", [bot.name, r.task.trim()]);
    await db.query(`INSERT INTO bot_messages (tenant_id, bot_id, author, content) VALUES ($1,$2,'user',$3)`, [tenantId, lead.id, ask]);
    await enqueue(db, tenantId, "manager.handle", { botId: lead.id, text: ask, fileIds: [] }, 0);
  }
  return { say: r.say, passed: !!lead };
}
/** 같은 사람이 이어서 한 말은 하나로, 첫 말은 대표의 말로 (AI마다 순서를 따지는 곳이 있다) */
function merge(said: { who: "me" | "bot"; text: string }[]) {
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (const l of said) {
    const role = l.who === "me" ? "user" as const : "assistant" as const, last = out.at(-1);
    if (last?.role === role) last.content += `\n${l.text}`; else if (last || role === "user") out.push({ role, content: l.text });
  }
  if (out.at(-1)?.role === "user") out.pop();
  return out;
}

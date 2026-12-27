import { tx } from "@/lib/i18n";
import { josa, quoted } from "@/lib/ko";
import type { PoolClient } from "pg";
import { z } from "zod";
import { callJSON, callText, chooseModel, isMock } from "../llm";
import { enqueue } from "./queue";
import { wakeIfAway } from "./hr";
import { getBot, getLead, log, say, setActivity, sleep, teamMembers, tell, type BotRow } from "./office";
import { mockCode, mockDeliverable, mockFromTemplate, mockHandoff, mockMeetingLine, mockMeetingSummary, mockReview, mockTriage } from "./mock";
import { firstLine, guessKind, memoryBlock, remember, rememberRequest } from "../memory";
import { fileBlock, fileBudget, fileList, templateOf } from "../files";
import { deliver, knownNames, notifyOwner, type SendChoice } from "../integrations";
import { parseSchedule, whenText } from "../calendar";
import { isCodeField, parseCode, resultMd, runInSandbox, sandboxEnabled, type SandboxResult } from "../sandbox";
import { research } from "./research";
import { designBrief, designOf, hidePhotos, noteDesign, planDesign, putPhotos, siteSoFar, type Design } from "./design";
import { ensureSources, needsMarket } from "../web-text";
import { isWebWork } from "../look-text";
import { HttpError } from "../http";
import { falseClaims, looseStats, ReviewSchema, settle, wantsSend, wrongSums, type Verdict } from "./review";
import { LONG_PAGES, occurrences, parseDue, parsePages, parseRepeat, parseStart, PROPOSE_PAGES, REPEAT_RE, repeatText, when, type Repeat } from "../schedule";
import { brokenCode } from "./checks";
import { alive, clean, getTask, isChecker, isReviewer, ownerContext, ownRules, projectLine, type Ctx, type TaskRow } from "./common";
import { mailDraft, wantsMail } from "../mail-text";
import { docLine, docReview, docStart, isLong, pickText } from "./longdoc";
import { AUTO_MIN, launch, planFor, planText, quickReply, remindDue, groupOf } from "./plan";
import { currentTopic } from "./topic";
import { toolWait } from "./overtime";
import { AskSchema, checkDue, cleanAsks, guideBlock, listSuggestions } from "../guide";
import { vagueAsk, wantsHelp } from "../guide-text";
import { autosaveWiki, namesPlugin, planWrites, pluginBrief, pluginLine, readPlugins, runWrites } from "../plugins/use";
import type { PluginAction } from "../plugins/types";
export { docStep } from "./longdoc";
export { dueCheck, planAuto } from "./plan";

/** 무료 한도·하루 한도에 걸린 것: 실패가 아니라 나중에 이어 한다 (runner가 쪽지를 미룬다) */
const isRest = (e: unknown) => e instanceof HttpError && (e.status === 429 || e.status === 503);


const APPROVAL_KINDS = ["none", "code_merge", "production_deploy", "external_email", "payment", "certificate_issue"] as const;
export const APPROVAL_LABEL: Record<string, string> = {
  code_merge: "코드 반영(머지)", production_deploy: "서비스 배포", external_email: "외부 발송",
  payment: "결제", certificate_issue: "수료증 발급", bot_termination: "팀원 내보내기", org_change: "조직 변경", plugin_action: "플러그인에서 만들기",
};

// ─────────────────────────────────────────────────────────────
// 1) 팀장이 대표의 말을 받는다 → 바로 답하거나, 알맞은 팀원에게 일을 나눠 준다(1~3단계)
//    판단은 가벼운 모델로: 팀장은 '정리·분배'만 하고 긴 실무는 하지 않는다.
// ─────────────────────────────────────────────────────────────
const StepSchema = z.object({
  member: z.string().describe("맡을 팀원 이름 (내 팀원 목록 중에서)"),
  title: z.string().describe("작업 제목 15자 이내"),
  brief: z.string().describe("팀원에게 줄 작업 지시서: 목표, 범위, 완료 기준, 하지 말 것"),
  tier: z.enum(["reasoning", "coding", "light"]).describe("작업 난이도에 맞는 모델 등급"),
  approval_kind: z.enum(APPROVAL_KINDS).describe("이 단계가 끝난 뒤 실행에 사람 결재가 필요한 되돌릴 수 없는 일, 필요 없으면 none"),
  approval_summary: z.string().describe("결재 요청 문장(무엇을 실행할지), 필요 없으면 빈 문자열"),
  pages: z.number().int().min(0).default(0).describe("이 단계 결과물이 긴 문서면 A4 쪽수, 아니면 0. 대표가 장수를 말했으면 그 수. 제안서·사업계획서·매뉴얼처럼 원래 긴 문서는 말이 없어도 30 이상, 보고서는 5~15, 짧은 글·표·코드는 0"),
  together: z.boolean().default(false).describe("true면 바로 앞 단계와 '동시에' 한다 (같은 분야 팀원 여러 명이 한 일을 나눠 맡을 때). false면 앞 단계가 끝난 뒤 시작"),
});
export const TriageSchema = z.object({
  reply: z.string().describe("대표에게 보낼 짧은 답변(2~3문장, 쉬운 존댓말). 누구에게 맡겼는지 말한다"),
  action: z.enum(["answer", "delegate", "ask"]).describe("answer=인사·간단한 질문에 바로 답, delegate=팀원에게 일을 맡김, ask=일을 맡기기 전에 꼭 필요한 것을 대표에게 되물음"),
  questions: z.array(AskSchema).default([]).describe("ask일 때만 1~3개. 아니면 빈 배열"),
  project: z.string().describe("프로젝트 이름(10자 이내). 모르면 '일반'"),
  steps: z.array(StepSchema).describe("delegate일 때 할 단계 1~4개. together=false인 단계는 앞 단계 결과를 받아 이어서 하고, together=true인 단계는 앞 단계와 동시에 한다. answer면 빈 배열"),
  due: z.string().default("").describe("대표가 언제까지 해 달라고 했으면 서울 시간으로 'YYYY-MM-DD HH:MM', 아니면 빈 문자열"),
  start: z.string().default("").describe("대표가 나중의 어느 때에 시작하거나 실행하라고 했을 때만 서울 시간으로 'YYYY-MM-DD HH:MM', 아니면 빈 문자열"),
  repeat: z.object({ days: z.array(z.number().int().min(0).max(6)).describe("요일 (0=일 … 6=토)"), at: z.string().describe("HH:MM"), month_day: z.number().int().min(0).max(31).describe("매월 며칠이면 그 날짜, 아니면 0") }).nullable().default(null)
    .describe("대표가 매일·매주·매월 되풀이해서 해 달라고 했을 때만, 아니면 null"),
  based_on: z.array(z.number().int()).default([]).describe("전에 만든 결과물을 고치거나 이어 달라는 말이면 '최근 결과물' 목록의 번호, 아니면 빈 배열"),
  remember: z.array(z.string()).describe("대표가 기억해 달라고 했거나 앞으로도 지켜야 할 선호·사실(브랜드, 고객, 말투, 금지할 것)이 있으면 한 문장씩. 없으면 빈 배열"),
});
export type Triage = z.infer<typeof TriageSchema>;

async function history(db: PoolClient, botId: string, topic: number | null = null) {
  const { rows } = await db.query<{ author: string; content: string }>(
    `SELECT author, content FROM (SELECT * FROM bot_messages WHERE bot_id = $1 AND author <> 'system' AND ($2::bigint IS NULL OR topic = $2 OR id = $2) ORDER BY id DESC LIMIT 12) t ORDER BY id`,
    [botId, topic]);
  // 역할이 번갈아 나오도록 합치고, 반드시 user로 시작하게 정리
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (const r of rows) {
    const role = r.author === "user" ? "user" : "assistant";
    if (out.length && out[out.length - 1].role === role) out[out.length - 1].content += "\n" + r.content;
    else out.push({ role, content: r.content });
  }
  while (out.length && out[0].role !== "user") out.shift();
  // 긴 표·글을 붙여 넣은 말은 앞뒤만 보여 준다 (일을 나누는 데는 충분하고, 원문은 팀원에게 그대로 간다)
  return out.map((m, i) => {
    const max = i === out.length - 1 ? 5000 : 800;
    return m.content.length <= max ? m : { ...m, content: `${m.content.slice(0, Math.floor(max * 0.8))}\n…(가운데 ${(m.content.length - max).toLocaleString()}자 줄임. 팀원은 원문 전체를 받는다)…\n${m.content.slice(-Math.floor(max * 0.2))}` };
  });
}

async function activeRules(db: PoolClient) {
  return (await db.query<{ max_round_trips: number; approval_kinds: string[] }>(
    `SELECT max_round_trips, approval_kinds FROM org_rules WHERE is_active`)).rows[0] ?? { max_round_trips: 3, approval_kinds: [...APPROVAL_KINDS].slice(1) };
}

/** 이름이 틀려도 알맞은 팀원 찾기: 이름 → 분야 단어 → 모델 등급 → 첫 팀원.
 *  같은 분야 팀원이 여러 명이면 이번에 아직 안 맡은 사람 → 덜 바쁜 사람 순으로 (busy: 팀원 id → 하고 있는 일 수) */
export function findMember(team: BotRow[], name: string, hint = "", tier?: string, used: Set<string> = new Set(), busy: Map<string, number> = new Map()) {
  const n = name.trim();
  const exact = team.find((m) => m.name === n);
  if (exact) return exact;
  const best = (list: BotRow[]) => list.length ? [...list].sort((a, b) =>
    (used.has(a.id) ? 1 : 0) - (used.has(b.id) ? 1 : 0) || (busy.get(a.id) ?? 0) - (busy.get(b.id) ?? 0))[0] : undefined;
  return team.find((m) => n && n.includes(m.name)) ?? best(team.filter((m) => n && m.field && n.includes(m.field)))
    ?? best(team.filter((m) => m.field && hint.includes(m.field))) ?? best(team.filter((m) => m.model_tier === tier)) ?? best(team) ?? null;
}

/** 팀장에게 온 말. ask: 되물은 질문에 답한 것이면 처음 부탁 / form: 질문 카드로 고른 답 / suggestionId: 제안에서 시작한 일 */
type ManagerJob = { botId: string; text: string; source?: string; fileIds?: string[]; ask?: { request: string }; form?: boolean; suggestionId?: string };
/** 연결해 둔 메일 주소 (없으면 null) */
const mailAddress = async (db: PoolClient) => (await db.query<{ label: string }>(`SELECT label FROM integrations WHERE kind = 'email'`)).rows[0]?.label ?? null;
/** 묻지 말고 바로 하라는 말 */
const JUST_DO = /알아서|바로\s*(해|시작|만들|진행)|묻지\s*말|just do it|don't ask|you decide/i;

export async function managerHandle({ db, tenantId }: Ctx, p: ManagerJob) {
  const fileIds = p.fileIds ?? [];
  const lead = await getBot(db, p.botId);
  if (!lead || lead.role !== "lead") return;
  const team = await teamMembers(db);
  // 팀원별로 지금 맡고 있는 일 수 (같은 분야 여러 명일 때 덜 바쁜 사람에게)
  const busy = new Map((await db.query<{ id: string; n: number }>(
    `SELECT owner_bot_id AS id, count(*)::int AS n FROM tasks WHERE status IN ('queued','in_progress','in_review') AND dispatched GROUP BY 1`)).rows.map((r) => [r.id, r.n] as const));
  await setActivity(db, lead.id, "working", tx("요청 정리 중"));

  // "기억해 줘: ~" → 회사 기억에 저장하고 끝 (AI 호출 없음, 비용 0)
  const asked = rememberRequest(p.text);
  if (asked) {
    await remember(db, tenantId, { content: asked, kind: guessKind(asked), source: "user" });
    await say(db, tenantId, lead.id, tx("기억해 둘게요. 앞으로 팀원들이 일할 때 참고해요: \"{0}\"", [asked.slice(0, 80)]));
    await log(db, tenantId, lead.id, tx("회사 기억에 저장: {0}", [asked.slice(0, 40)]));
    await setActivity(db, lead.id, "idle");
    return;
  }

  const routine = p.source === "routine";
  // 되물은 질문에 답했으면 처음 부탁과 합쳐서 하나의 부탁으로 본다. 날짜·장수는 고른 답이 아니라 부탁 글에서만 읽는다
  const text = p.ask ? `${p.ask.request}\n\n## 팀장이 되물은 것과 대표의 답\n${p.text}` : p.text;
  const saidText = p.form && p.ask ? p.ask.request : text;
  // "진행해", "취소해", "기한을 1월 3일로" → 바로 처리 (AI 호출 없음)
  if (!routine && !p.form && !p.suggestionId && await quickReply({ db, tenantId }, lead.id, p.text)) { await setActivity(db, lead.id, "idle"); return; }

  // "매주 월요일 9시에 주간보고 써줘" → 한 번만 말하면 그때마다 알아서 (AI 호출 없음)
  const rep = routine || p.suggestionId ? null : parseRepeat(saidText);
  if (rep) { await addRoutine(db, tenantId, lead, saidText, rep); return; }

  // "내 이메일 연결해 줘" → 연결 버튼을 바로 보여 준다 (AI 호출 없음)
  if (!routine && !p.form && !p.suggestionId && wantsMail(p.text)) {
    const on = await mailAddress(db);
    await say(db, tenantId, lead.id, on ? tx("이미 {0}로 연결돼 있어요. 보낼 메일을 말씀해 주시면 써 드리고, 결재해 주시면 그 주소로 보낼게요.", [on])
      : tx("아래 버튼을 누르면 이메일을 연결할 수 있어요. 연결한 뒤에도 메일은 결재해 주신 것만 보내요."), null, "bot", on ? null : { type: "mail" });
    await setActivity(db, lead.id, "idle");
    return;
  }

  // "12월 24일 3시 미팅 일정 잡아줘" → 팀 캘린더에 넣고 끝 (AI 호출 없음)
  const ev = routine || p.form || p.suggestionId ? null : parseSchedule(p.text);
  if (ev) {
    await db.query(`INSERT INTO calendar_events (tenant_id, title, starts_at, minutes, created_by) VALUES ($1,$2,$3,$4,'team')`, [tenantId, ev.title, ev.starts_at, ev.minutes]);
    await say(db, tenantId, lead.id, tx("{0}에 \"{1}\" 일정을 넣었어요. 아래 캘린더 탭에서 볼 수 있어요.", [whenText(ev), ev.title]));
    await log(db, tenantId, lead.id, tx("일정 추가: {0}", [ev.title]));
    await setActivity(db, lead.id, "idle");
    return;
  }

  // "뭐부터 해야 할지 모르겠어" → 정리해 둔 할 일 순서를 보여 준다. 없으면 지금 찾아본다 (AI 호출 없음)
  if (!routine && !p.ask && wantsHelp(p.text)) {
    if ((await listSuggestions(db)).some((s) => s.state === "open")) await say(db, tenantId, lead.id, tx("이 순서로 하시면 돼요. 맨 위 것부터 눌러 보세요. 바로 맡겨도 되고, 고쳐서 맡겨도 돼요."), null, "bot", { type: "steps" });
    else { await say(db, tenantId, lead.id, tx("지금 상황에 맞는 할 일을 찾아볼게요. 잠시만 기다려 주세요.")); await enqueue(db, tenantId, "guide.plan", { refresh: true, ...(currentTopic() ? { topic: currentTopic() } : {}) }, 0); }
    await setActivity(db, lead.id, "idle");
    return;
  }

  let t: Triage;
  let prior: string[] = []; // 이어서 할 지난 결과물
  if ((await isMock(db))) {
    await sleep(1200);
    const vague = routine || p.ask || p.suggestionId || JUST_DO.test(text) ? null : vagueAsk(text, (await db.query<{ goal: string | null }>(`SELECT goal FROM tenants`)).rows[0]?.goal ?? "");
    t = mockTriage(lead, team, text, busy, p.suggestionId ? (await db.query<{ title: string }>(`SELECT title FROM suggestions WHERE id = $1`, [p.suggestionId])).rows[0]?.title : "");
    if (vague) t = { ...t, action: "ask", reply: tx("더 잘 맞는 결과를 드리려고 몇 가지만 여쭤볼게요."), questions: vague };
  } else {
    const topic = currentTopic();
    const about = topic ? await topicStart(db, topic) : null;
    const recent = await recentResults(db, topic);
    const mail = await mailAddress(db);
    const canAsk = !routine && !p.ask && !p.suggestionId && !JUST_DO.test(text);
    const system = `${lead.soul_md}

지금은 서울 시간 ${when(new Date())} ${new Date().toISOString().slice(0, 4)}년이다.

## 지금 할 일
대표의 말을 읽고 어떻게 처리할지 정한다.
- 대표는 이 업무를 잘 모른다. 말한 것만 하지 말고, 이 분야 전문가라면 꼭 챙길 것(절차, 규정, 비용, 안전, 품질)을 먼저 떠올려 지시서에 넣고, 무엇을 더 챙겼는지 reply에 한 문장으로 알린다.
- 인사나 짧은 질문은 answer로 바로 답한다.${canAsk ? `
- ask: 답에 따라 결과물이 크게 달라지는데 부탁 글·이 프로젝트 정보·기억·파일 어디에도 없을 때만 되묻는다. 1~3개를 한 번에 묻고, 질문마다 왜 묻는지, 보기 3~4개, 추천을 준다. 이 분야 사람이 실제로 확인하는 구체적인 것을 묻고, 짐작해도 되는 것은 묻지 말고 가정으로 적어 맡긴다.` : "\n- 이번에는 되묻지 않는다. 모자란 것은 알맞게 가정하고, 그 가정을 지시서에 적어 맡긴다."}
- 실무가 필요하면 delegate: 알맞은 팀원에게 작업 지시서(brief)를 써서 맡긴다. 나는 직접 실무를 하지 않는다.
- 여러 분야가 필요한 일은 steps를 2~3개로 나눈다. 예: 리서치가 조사 → 마케팅이 글쓰기. 앞 단계 결과가 다음 단계로 넘어간다.
- 같은 분야 팀원이 여러 명이고 일을 나눌 수 있으면, 나눠서 together=true로 동시에 맡긴다. 예: 개발 2명이면 화면(프론트엔드)과 서버(백엔드). 한 명이 다 해도 되는 작은 일은 나누지 않는다.
- 맡길 팀원은 이름으로 정확히 쓴다. 같은 분야 여러 명 중에는 지금 덜 바쁜 사람에게 맡긴다.
- 결과물은 만든 팀원과 다른 사람이 확인한다(자동). 검수 담당에게 '만들기'를 맡기지 않는다.
- 긴 문서(A4 ${LONG_PAGES}쪽 이상)는 쓰는 단계 하나에 pages를 정해서 한 팀원에게 통째로 맡긴다. 앱이 목차를 짜고 절마다 나눠 끝까지 쓰므로 여러 단계로 쪼개지 않는다. 그 앞에 조사 단계는 둘 수 있다.
- 지시서(brief)에는 목표, 읽는 사람, 꼭 들어갈 내용, 참고할 파일 이름, 먼저 찾아볼 것, 분량, 완료 기준(처음 하는 사람이 보고 바로 따라 할 수 있는지)을 구체적으로 적는다. 분량을 임의로 줄이지 않는다.
- 끝난 뒤 되돌릴 수 없는 실행(머지, 배포, 외부 발송, 결제, 수료증)이 필요한 단계만 approval_kind를 정한다. 초안·조사는 none.
- 메일은 쓰는 것뿐 아니라 실제로 보낼 수도 있다. "못 보낸다"고 하지 말고 쓰는 일을 맡기면서 approval_kind를 external_email로 정한다. 받는 사람은 대표가 결재 카드에서 적는다. ${mail ? `연결된 메일: ${mail}` : "아직 메일이 연결되지 않았으니, 결재 카드의 [내 이메일 연결하기]를 누르면 보낼 수 있다고 reply에 한 문장으로 알린다"}
- tier: 어려운 조사·설계는 reasoning, 코드·긴 글 만들기는 coding, 정리·요약·짧은 글은 light.
- 팀원은 일하기 전에 인터넷에서 검색하고 사이트를 직접 읽을 수 있다(웹 검색). 조사·최신 정보·특정 사이트 확인이 필요한 일도 "인터넷을 못 본다"고 하지 말고 팀원에게 맡기며, 지시서에 찾아볼 것과 주소를 적는다.
- 홈페이지·쇼핑몰 같은 웹 화면을 맡기면 팀원이 업종에 맞는 유명 사이트를 직접 열어 보고 하나를 골라 그 디자인을 따라 만든다. 대표가 참고할 브랜드나 사이트, 원하는 느낌을 말했으면 지시서에 그대로 적고, 말하지 않았으면 되묻지 않는다. 화면을 먼저 디자인 문서로만 만들게 나누지 말고 바로 열리는 화면을 맡긴다.
- 대표가 워드·엑셀·PPT·한글·PDF 파일을 원하면 팀원에게 '그 파일에 들어갈 완성된 내용'을 맡긴다 (엑셀이면 표로). 파일은 결과물 화면의 [내려받기]로 대표가 바로 받으니 "생성 중", "나중에 전달"이라고 답하지 않는다.

내 팀원: ${team.map((m) => `${m.name}(${m.field}: ${m.mission}, ${m.model_tier}${busy.get(m.id) ? `, 하는 일 ${busy.get(m.id)}개` : ""})`).join(", ") || "없음"}${await ownerContext(db)}${(await memoryBlock(db, text, lead.id)).text}${await fileList(db, fileIds)}${await pluginLine(db)}${recent.length ? `\n\n## 최근 결과물 (이어서 하거나 고쳐 달라고 하면 based_on에 번호)\n${recent.map((r, i) => `${i + 1}. ${r.title} (${r.chars.toLocaleString()}자)`).join("\n")}` : ""}${about ? `\n\n## 답글로 이어 가는 주제\n대표가 아래 말에 답글을 달아 이 주제만 따로 이야기하고 있다. "이거", "그거"는 이 주제를 가리킨다. 다른 주제로 넘어가지 않는다.\n${about.author === "user" ? "대표" : "나"}: ${about.content.slice(0, 1500)}${about.result ? `\n이 말에서 다룬 결과물: ${about.result}` : ""}` : ""}`;
    // 답글이면 그 주제의 말만 보고 답한다
    // 예약된 반복 업무는 지난 대화를 따라가지 않고 예약한 일만 한다
    const msgs = routine ? [{ role: "user" as const, content: tx("예약해 둔 반복 업무예요. 지금 한 번 해 주세요 (다시 예약하지 않기): {0}", [p.text]) }] : await history(db, lead.id, topic);
    if (!msgs.length) msgs.push({ role: "user", content: text });
    else if (p.ask && msgs.at(-1)!.role === "user") msgs[msgs.length - 1] = { role: "user", content: text.slice(0, 6000) };
    t = (await callJSON({ db, tier: "light", source: "manager", system, messages: msgs, schema: TriageSchema, maxTokens: 2600 })).data;
    // 되물으면 안 되는 때인데 또 물으면, 물어보는 대신 받은 부탁 그대로 맡긴다
    if (t.action === "ask" && !(canAsk && t.questions.length)) t = { ...t, action: "delegate", questions: [], reply: t.steps.length ? t.reply : "", steps: t.steps.length ? t.steps : [{ member: "", title: (p.ask?.request ?? p.text).split("\n")[0].slice(0, 40), brief: text, tier: "coding", approval_kind: "none", approval_summary: "", pages: 0, together: false }] };
    // 작은 AI는 "맡겼어요"라고 말만 하고 맡길 일을 비워 두기도 한다. 말한 대로 진짜 맡긴다
    if (t.action !== "ask" && !t.steps.some((x) => x.title || x.brief) && team.length && (t.action === "delegate" || /맡겼|맡길게|맡기겠|맡깁니다|\b(assigned|handed (it|this)|delegated)\b/i.test(t.reply)))
      t = { ...t, action: "delegate", steps: [{ member: team.find((m) => t.reply.includes(m.name))?.name ?? "", title: text.split("\n")[0].slice(0, 40), brief: text, tier: "coding", approval_kind: "none", approval_summary: "", pages: 0, together: false }] };
    // 반복하라는 말이 실제로 있었을 때만 예약한다
    if (!routine && t.repeat && !p.suggestionId && REPEAT_RE.test(saidText) && /^([01]\d|2[0-3]):[0-5]\d$/.test(t.repeat.at) && (t.repeat.days.length || t.repeat.month_day)) {
      await addRoutine(db, tenantId, lead, p.text, { days: t.repeat.days.length ? [...new Set(t.repeat.days)].sort() : [0, 1, 2, 3, 4, 5, 6], at: t.repeat.at, monthDay: t.repeat.month_day || null });
      return;
    }
    if (topic || /다시|이어|아까|방금|지난|전에|그거|그걸|보완|더\s|고쳐|수정|늘려|앞에|기존|again|revise|previous|continue|longer/i.test(text)) prior = (t.based_on ?? []).map((n) => recent[n - 1]?.id).filter(Boolean).slice(0, 3);
  }

  // 답글로 부탁한 일은 그 주제에서 만든 최근 결과물을 이어받는다
  if (currentTopic() && !prior.length) prior = (await recentResults(db, currentTopic())).filter((r) => r.here).slice(0, 1).map((r) => r.id);

  for (const r of (t.remember ?? []).slice(0, 3)) await remember(db, tenantId, { content: r, kind: "preference", source: "lead" });
  if (t.action === "ask") {
    const questions = cleanAsks(t.questions, 3);
    await say(db, tenantId, lead.id, `${t.reply || tx("더 잘 맞는 결과를 드리려고 몇 가지만 여쭤볼게요.")}\n\n${questions.map((q, i) => `${i + 1}. ${q.q}`).join("\n")}`, null, "bot", { type: "ask", questions, request: text, fileIds });
    await log(db, tenantId, lead.id, tx("일을 맡기 전에 {0}가지를 여쭤봤어요", [questions.length]));
    await setActivity(db, lead.id, "idle");
    return;
  }
  const steps = t.steps.filter((s) => s.title || s.brief).slice(0, 4);
  if (t.action === "answer" || !steps.length || !team.length) {
    await say(db, tenantId, lead.id, t.reply || tx("네, 말씀해 주세요."));
    await setActivity(db, lead.id, "idle");
    return;
  }

  // 언제까지 · 언제 시작 · 몇 장: 말에 분명히 있으면 그대로, 아니면 팀장(AI)이 읽은 값
  const late = /까지|안에|이내|마감|기한|데드라인|\bby\b|before|deadline|due/i.test(saidText);
  const askedDue = parseDue(saidText) ?? (late && !routine ? fromAi(t.due) : null);
  const startAt = routine ? null : parseStart(saidText) ?? (/시작|부터|에\s|때|\bat\b|\bon\b/i.test(saidText) && !late ? fromAi(t.start) : null);
  const pages = steps.map((s) => Math.min(300, Math.max(0, Math.round(s.pages ?? 0))));
  const WRITE = /작성|쓰기|써|문서|제안서|계획서|보고서|매뉴얼|지침|초안|본문|write|draft|report|proposal|manual|document/i;
  const writer = Math.max(0, pages.some((n) => n > 0) ? pages.indexOf(Math.max(...pages)) : steps.findLastIndex((s) => WRITE.test(s.title)) >= 0 ? steps.findLastIndex((s) => WRITE.test(s.title)) : steps.length - 1);
  const said = parsePages(saidText);
  if (said) pages[writer] = said;
  // 제안서·사업계획서는 말이 없어도 짧게 끝내지 않는다 (요약·검토·목차만 부탁한 경우는 빼고)
  else if (/(제안서|사업계획서|연구보고서|백서|매뉴얼|지침서)\S*\s*(전체|초안|본문)?\s*(를|을)?\s*(작성|써|만들)/.test(saidText) && !/요약|목차만|검토|표지|한\s*장|간단/.test(saidText) && !isCodeField(team.find((m) => m.name === steps[writer].member)?.field ?? null)) pages[writer] = Math.max(pages[writer], 30);
  const totalPages = pages.reduce((a, b) => a + (b >= LONG_PAGES ? b : 0), 0);

  // 안전 설정: 대표가 '결재 없이 해도 됨'으로 바꾼 종류는 결재를 건너뛴다
  const allowed = (await activeRules(db)).approval_kinds;
  const project = (t.project || "일반").slice(0, 30);
  const pr = await db.query<{ id: string }>(
    `INSERT INTO projects (tenant_id, name) VALUES ($1, $2) ON CONFLICT (tenant_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
    [tenantId, project]);

  // 단계 묶기: together=true면 앞 단계와 같은 stage(동시에), 아니면 다음 stage(앞 stage가 모두 끝난 뒤)
  let first: string | null = null;
  let stage = -1;
  let prevStage: string[] = [];   // 바로 앞 stage의 작업들
  let curStage: string[] = [];
  const who: BotRow[] = [];
  const used = new Set<string>();
  const makers = team.filter((m) => !isReviewer(m));
  // 대표가 표나 긴 글을 붙여 넣었으면, 팀장이 줄인 지시서만이 아니라 원문도 함께 넘긴다
  // 플러그인 이름을 말했을 때도 원문을 넘긴다 (줄이면서 이름이 빠지면 그 플러그인을 못 쓰니까)
  const original = text.length > 300 || await namesPlugin(db, text) || /\n|\t/.test(text) ? `\n\n## 대표가 보낸 원문\n${text}` : "";
  for (const [si, st] of steps.entries()) {
    if (!(st.together && stage >= 0)) { stage++; if (curStage.length) prevStage = curStage; curStage = []; }
    let owner = findMember(makers.length ? makers : team, st.member, `${st.title} ${st.brief}`, st.tier, used, busy)!;
    // 긴 문서는 개발 팀원이 아니라 글 쓰는 팀원에게 (이름으로 콕 집은 사람이 있으면 그대로)
    if (pages[si] >= LONG_PAGES && isCodeField(owner.field) && !text.includes(owner.name)) {
      const writers = makers.filter((m) => !isCodeField(m.field));
      if (writers.length) owner = findMember(writers, "", `${st.title} ${st.brief} 문서 작성 기획 글`, st.tier, used, busy) ?? writers[0];
    }
    used.add(owner.id);
    const approval = st.approval_kind !== "none" && allowed.includes(st.approval_kind) ? st.approval_kind : null;
    const title = (st.title || saidText).slice(0, 40);
    const after = stage === 0 ? prior : prevStage;
    const size = pages[si] >= LONG_PAGES ? `\n분량: A4 약 ${pages[si]}장` : "";
    const id: string = (await db.query<{ id: string }>(
      `INSERT INTO tasks (tenant_id, project_id, owner_bot_id, title, brief, model_tier, approval_kind, approval_summary, status, dispatched, depends_on, source, file_ids, group_id, stage, after_ids, pages, due_at, start_at, topic)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'queued',true,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,
      [tenantId, pr.rows[0].id, owner.id, title, (st.brief ? st.brief + (st.brief.includes(text) ? "" : original) : text) + size, st.tier, approval, approval ? (st.approval_summary || `${title} 실행`) : null,
       stage === 0 ? null : after[0] ?? null, routine ? "routine" : "chat", fileIds, first, stage, after, pages[si] >= LONG_PAGES ? pages[si] : 0, askedDue, stage === 0 ? startAt : null, currentTopic()])).rows[0].id;
    if (!first) { first = id; await db.query(`UPDATE tasks SET group_id = id WHERE id = $1`, [id]); }
    curStage.push(id);
    who.push(owner);
  }
  if (p.suggestionId) await db.query(`UPDATE suggestions SET task_id = $2, started_at = NULL WHERE id = $1`, [p.suggestionId, first]);
  // 누구에게 어떻게 맡겼는지: 같은 stage는 '·'(동시에), 다음 stage는 '→'(이어서)
  const order: string[] = [];
  { let k = 0; for (const st of steps) { const w = who[k++]; if (st.together && order.length) order[order.length - 1] += ` · ${w.name}`; else order.push(w.name); } }
  // 큰 일이면: 인사팀과 계산해서 기한을 먼저 제시하고, 답을 기다린다 (예약된 반복 업무는 기다리지 않고 바로 한다)
  if (totalPages >= PROPOSE_PAGES) {
    const plan = await planFor(db, { pages: totalPages, steps: steps.length, askedDue, focus: fileIds, ask: `${saidText} ${steps.map((s) => s.title).join(" ")}` });
    await db.query(`UPDATE tasks SET due_at = $2, plan_state = $3 WHERE group_id = $1`, [first, plan.due_at, routine ? "accepted" : "proposed"]);
    await db.query(`UPDATE tasks SET plan = $2 WHERE id = $1`, [first, JSON.stringify(plan)]);
    await log(db, tenantId, lead.id, tx("인사팀과 기한 상의: A4 약 {0}장, {1}까지", [totalPages, when(plan.due_at)]));
    if (!routine) {
      await say(db, tenantId, lead.id, `${t.reply ? `${t.reply}\n\n` : ""}${planText(plan)}`, first);
      await enqueue(db, tenantId, "plan.auto", { taskId: first }, AUTO_MIN * 60);
      await setActivity(db, lead.id, "idle");
      return;
    }
    await remindDue(db, tenantId, first!, plan.due_at);
  } else if (askedDue) await remindDue(db, tenantId, first!, askedDue);
  const memo = startAt ? tx("\n{0}에 시작하도록 예약했어요. 잊고 계셔도 그때 알아서 해요.", [when(startAt)]) : askedDue ? tx("\n{0}까지 끝낼게요. 캘린더에도 넣어 뒀어요.", [when(askedDue)]) : "";
  await say(db, tenantId, lead.id, (t.reply || tx("{0}에게 맡길게요.", [order.join(" → ")])) + memo, first);
  await log(db, tenantId, lead.id, tx("{0} 팀장이 {1}에게 일을 나눠 줬어요", [lead.name, order.join(" → ")]));
  if (startAt) { await launchAll(db, tenantId, first!); await setActivity(db, lead.id, "idle"); return; }
  // 팀장이 첫 담당 팀원 자리로 걸어가 지시서를 건넨다
  await setActivity(db, lead.id, "visiting", tx("{0}에게 지시서 전달", [who[0].name]), who[0].id);
  await enqueue(db, tenantId, "bot.settle", { botId: lead.id, expect: "visiting" }, 5);
  await launchAll(db, tenantId, first!);
}
const launchAll = async (db: PoolClient, tenantId: string, first: string) => launch(db, tenantId, await groupOf(db, first));

/** 팀장(AI)이 읽은 '서울 시간 YYYY-MM-DD HH:MM' → 앞으로 1년 안의 시각만 */
function fromAi(v: string | undefined) {
  const m = (v ?? "").match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  if (!m) return null;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4] ?? "18"}:${m[5] ?? "00"}:00+09:00`);
  return Number.isFinite(d.getTime()) && d.getTime() > Date.now() + 60000 && d.getTime() < Date.now() + 366 * 86400000 ? d.toISOString() : null;
}
/** 답글이 시작된 말과, 그 말이 다룬 결과물 앞부분 */
async function topicStart(db: PoolClient, topic: number) {
  return (await db.query<{ author: string; content: string; result: string | null }>(
    `SELECT m.author, m.content, (SELECT t.title || E'\n' || left(d.content, 2500) FROM tasks t JOIN deliverables d ON d.task_id = t.id
        WHERE t.id = m.task_id OR t.group_id = (SELECT group_id FROM tasks WHERE id = m.task_id) ORDER BY t.stage DESC, d.version DESC LIMIT 1) AS result
       FROM bot_messages m WHERE m.id = $1`, [topic])).rows[0] ?? null;
}
/** 최근 결과물. 답글이면 그 주제에서 다룬 것을 맨 앞에 둔다 */
async function recentResults(db: PoolClient, topic: number | null = null) {
  return (await db.query<{ id: string; title: string; chars: number; here: boolean }>(
    `SELECT t.id, t.title, ($1::bigint IS NOT NULL AND (t.topic = $1 OR COALESCE(t.group_id, t.id) = (SELECT COALESCE(x.group_id, x.id) FROM bot_messages m JOIN tasks x ON x.id = m.task_id WHERE m.id = $1))) AS here, (SELECT length(content)::int FROM deliverables d WHERE d.task_id = t.id ORDER BY version DESC LIMIT 1) AS chars
       FROM tasks t WHERE t.status = 'done' AND t.source <> 'meeting' AND EXISTS (SELECT 1 FROM deliverables d WHERE d.task_id = t.id)
      ORDER BY here DESC NULLS LAST, t.updated_at DESC LIMIT 8`, [topic])).rows;
}
/** 대화에서 반복 업무 예약 */
async function addRoutine(db: PoolClient, tenantId: string, lead: BotRow, text: string, r: Repeat) {
  const n = (await db.query<{ n: number }>(`SELECT count(*)::int n FROM routines`)).rows[0].n;
  if (n >= 20) await say(db, tenantId, lead.id, tx("반복 업무는 20개까지 만들 수 있어요. 더 보기 › 반복 업무에서 안 쓰는 것을 지워 주세요."));
  else {
    await db.query(`INSERT INTO routines (tenant_id, bot_id, text, at_time, days, month_day, last_run_at) VALUES ($1,$2,$3,$4,$5,$6,now())`, [tenantId, lead.id, text.slice(0, 2000), r.at, r.days, r.monthDay]);
    const next = occurrences({ days: r.days, at: r.at, monthDay: r.monthDay }, new Date(), new Date(Date.now() + 70 * 86400000), 1)[0];
    await say(db, tenantId, lead.id, tx("{0}마다 알아서 할게요. 이제 따로 말씀하지 않으셔도 돼요.\n다음 실행: {1}\n고치거나 끄려면 더 보기 › 반복 업무를 눌러 주세요.", [repeatText(r), next ? when(next) : ""]));
    await log(db, tenantId, lead.id, tx("반복 업무 예약: {0}", [repeatText(r)]));
  }
  await setActivity(db, lead.id, "idle");
}

// ─────────────────────────────────────────────────────────────
// 2) 워커 세션: 팀원이 격리된 세션에서 실제 산출물을 만든다
// ─────────────────────────────────────────────────────────────
// 파일 만들기: 팀원은 '내용'을 완성하고, 파일(워드·엑셀·PPT·한글·PDF)은 대표가 화면의 [내려받기]로 바로 만든다
export const FILE_RULE = `## 파일 요청 (워드·엑셀·PPT·한글·PDF)
- 파일은 대표가 결과물 화면의 [내려받기] 버튼으로 바로 받습니다. 당신이 할 일은 그 파일에 들어갈 내용을 지금 이 답 안에 끝까지 완성해 쓰는 것입니다.
- 엑셀이 필요하면 데이터를 마크다운 표로 씁니다 (표 하나 = 시트 하나, 첫 줄은 머리글, 숫자 칸은 숫자만). PPT가 필요하면 '## 제목' 하나가 슬라이드 한 장이 되게 씁니다.
- "파일을 생성 중", "준비되면 전달", "검토 후 배포" 같은 말로 미루지 않습니다. 미완성 자리표시 없이 완성본을 씁니다.`;

// 웹 화면: 결과물 창의 [실행 화면]에서 바로 눌러 볼 수 있게 (src/lib/preview)
export const WEB_RULE = `## 웹 화면을 만들 때 (홈페이지·쇼핑몰·앱 화면·랜딩 페이지·UI)
- 대표는 결과물 창의 [실행 화면]에서 완성된 화면을 바로 눌러 봅니다. 기본은 설치나 빌드 없이 브라우저에서 열리는 HTML·CSS·JavaScript입니다.
- 대표가 리액트(React·Next.js)를 원하거나 기존 코드가 리액트면 리액트로 씁니다. 첫 화면은 src/App.jsx이고, 화면에 쓰는 파일을 하나도 빠뜨리지 않고 모두 씁니다. 설치 없이 바로 도는 것은 react, react-router-dom, zustand, @reduxjs/toolkit, styled-components, clsx, lucide-react, recharts, framer-motion, Tailwind CSS입니다. 이 밖의 패키지와 서버에서만 도는 코드는 화면에 쓰지 않습니다. Vue·Svelte는 실행 화면에 나오지 않으니 콕 집어 부탁했을 때만 씁니다.
- 파일마다 \`\`\`file:index.html 처럼 이름을 붙인 코드 블록에 전체 내용을 씁니다. 첫 화면은 index.html이고, 페이지끼리는 <a href="cart.html">처럼 파일 이름으로 잇습니다.
- 머리글·바닥글은 페이지마다 직접 넣습니다. 서버가 끼워 주는 방식(#include)이나 빌드가 필요한 CSS(@tailwind, @apply)는 쓰지 않고 styles.css에 보통 CSS로 씁니다 (HTML로 만들 때).
- "카드 반복", "여기에 상품 추가" 같은 주석으로 줄이지 않습니다. 상품·메뉴·글은 이 프로젝트에 맞는 예시로 실제 개수만큼 채우고, 지어낸 상품과 가격은 예시라고 설명에 적습니다.
- 버튼은 눌렀을 때 실제로 움직이게 합니다 (장바구니 담기·수량·합계·필터·메뉴 열기 등은 JavaScript와 localStorage로).
- '쓸 수 있는 사진' 목록이 있으면 큰 사진과 상품 사진은 모두 그 사진으로 넣습니다. 목록이 없으면 인라인 SVG나 CSS로 그립니다. 목록에 없는 그림 파일은 가리키지 않습니다. 그림문자(이모지)를 아이콘이나 상품 그림으로 쓰지 않습니다.
- '디자인 기준'이 있으면 그 사이트의 배치, 사진 비율, 여백, 글씨 크기와 굵기, 색, 단추 모양을 거의 그대로 따라 만듭니다. 로고·상표·문구만 우리 것으로 씁니다.
- 실제로 파는 쇼핑몰·회사 사이트 수준으로 다듬습니다. 색과 글씨 크기는 :root 변수로 정해 모든 페이지에 똑같이 쓰고, 큰 제목과 본문의 크기 차이를 분명히 하고, 칸 사이를 넉넉히 띄우고, 사진을 크게 씁니다. 강조색은 한 가지만 조금 씁니다. 단추·카드·메뉴에는 마우스를 올렸을 때의 변화를 넣습니다. 한글 글꼴은 Pretendard(https://cdn.jsdelivr.net/gh/orioncactus/pretendard/dist/web/static/pretendard.css)나 Google Fonts를 <link>로 부릅니다.
- 휴대폰과 컴퓨터에서 모두 보기 좋게 만듭니다. 분량이 넘칠 것 같으면 페이지 수를 줄이더라도 남은 페이지를 끝까지 완성합니다.`;

const WORKER_SYSTEM = `당신은 실무 워커입니다. 페르소나 없이, 주어진 작업 지시서만 정확히 수행합니다.
- 결과물만 마크다운으로 작성합니다. 인사말이나 군더더기 없이 바로 본문.
- 제목(# ...) 한 줄로 시작하고, 표·목록·코드 블록을 적절히 씁니다.
- 읽는 사람은 이 업무를 처음 하는 대표입니다. 보고서·계획·조사처럼 긴 글은 "## 한눈에 보기"(결론과 추천을 3~5줄)로 시작하고, 전문 용어는 처음 나올 때 괄호로 짧게 풀고, 가정한 것은 "가정"이라고 적고, 끝에 "## 다음에 할 일"(누가 무엇을 언제, 3개까지)을 씁니다. 문구·답장 같은 짧은 글, 코드, 양식이 정해진 문서에는 이 형식을 쓰지 않습니다.
- 일반론 대신 이 프로젝트의 상황에 맞는 구체적인 예, 숫자의 근거, 비교와 추천을 씁니다. 부탁에 없어도 이 분야에서 꼭 필요한 것은 빠뜨리지 않습니다.
- 지시서에 분량이 있으면 그 분량을 채웁니다. 없으면 바로 쓸 수 있을 만큼 충분히 자세하게 씁니다: 배경·근거, 구체적인 방법과 순서, 표, 예시, 주의할 점까지. 요점만 줄이거나 "추후 작성"으로 미루지 않습니다. (문구·답장·한 줄 답처럼 원래 짧은 글은 짧게)
- 참고 파일이 있으면 거기 있는 이름·가격·사실을 먼저 씁니다. 참고 파일에 답이 있는데 "경쟁사 A"나 "미공개"로 비워 두지 않습니다.
- PPT·PDF·엑셀로 달라는 일이면 그 파일에 들어갈 내용을 글과 표로 모두 씁니다. 파일은 대표가 [내려받기]로 만듭니다. "파일 완성본"이라고 쓰지 않습니다.
- 자료에 없는 실적·금액·이름·통계는 지어내지 않고 [대표 확인 필요: …]라고 씁니다.
- 실제로 하지 않은 일(배포, 발송, 결제, 법률 검토, 승인, 서명, 인터뷰 등)을 했다고 쓰지 않습니다. 필요한 경우 "실행 전 확인 필요"라고 표시합니다.
- 합계·이익·비율처럼 계산한 값은 답만 쓰지 말고 숫자로 된 식을 함께 씁니다. 예: "4,500,000 - 3,150,000 - 1,000,000 = 350,000". 앱이 식을 다시 계산해 확인합니다. 앞에서 구한 값과 뒤에 쓴 값이 같아야 합니다.
- 문자나 이메일을 보내 달라는 일이면 보낼 글 자체(제목과 본문)를 완성합니다. 보고서나 절차 설명으로 바꾸지 않습니다. 보내기는 대표가 결재한 뒤에 합니다.
- 리뷰 피드백이 주어지면 그 항목을 모두 반영합니다.
${FILE_RULE}
${WEB_RULE}`;

export async function workerRun(ctx: Ctx, p: { taskId: string }) {
  const { db, tenantId } = ctx;
  const task = await getTask(db, p.taskId);
  if (!task || ["done", "failed", "cancelled", "in_review", "awaiting_approval"].includes(task.status)) return;
  // 이미 하고 있는 일이면 같은 쪽지가 또 와도 두 번 하지 않는다. 앞번에 도중에 끊겼으면(서버가 꺼짐) 그 세션을 닫고 다시 한다
  if (task.status === "in_progress") {
    if ((ctx.attempt ?? 1) < 2) return;
    await db.query(`UPDATE worker_sessions SET status = 'failed', ended_at = now() WHERE task_id = $1 AND status IN ('running', 'queued')`, [task.id]);
  }
  if (task.plan_state === "proposed") return;                                             // 기한 확인을 기다리는 중
  if (task.start_at && new Date(task.start_at).getTime() > Date.now() + 5000) return;      // 예약한 시각이 되면 그 쪽지가 온다
  const owner = await getBot(db, task.owner_bot_id);
  if (!owner) return;
  // 퇴근한 팀원이면 인사팀이 바로 출근시키고, 자리에 앉은 뒤 시작한다
  const wait = await wakeIfAway(db, tenantId, owner);
  if (wait) { await enqueue(db, tenantId, "worker.run", p, wait); return "waking"; }

  // 동시 실행 워커 수 제한(요금제) — 넘으면 5초 뒤 다시 시도
  const lim = await db.query<{ max: number; running: number }>(
    `SELECT p.max_concurrent_workers AS max,
            (SELECT count(*)::int FROM worker_sessions WHERE status = 'running') AS running
       FROM tenants t JOIN plans p ON p.code = t.plan_code`);
  if (lim.rows[0].running >= lim.rows[0].max) {
    await enqueue(db, tenantId, "worker.run", p, 5);
    return "deferred";
  }

  if (isLong(task, owner)) return docStart(ctx, task, owner);

  const rules = await db.query<{ session_token_budget: number }>(`SELECT session_token_budget FROM org_rules WHERE is_active`);
  // 웹 화면은 참고 사이트를 고르고 여러 파일을 이어 쓰느라 두 배까지 쓴다
  const budget = (rules.rows[0]?.session_token_budget ?? 60000) * (isWebWork(`${task.title}\n${task.brief}`) ? 2 : 1);
  const { model, tier, downgraded } = (await isMock(db)) ? { model: "mock", tier: task.model_tier, downgraded: false } : await chooseModel(db, task.model_tier);
  const prev = await db.query<{ content: string; version: number }>(
    `SELECT content, version FROM deliverables WHERE task_id = $1 ORDER BY version DESC LIMIT 1`, [task.id]);
  const version = (prev.rows[0]?.version ?? 0) + 1;
  // 앞 작업(레시피·보드에서 연결된 일)의 결과물을 참고 자료로 넘긴다
  // 앞 단계가 여러 개(동시에 한 일)면 모두 모아서 넘긴다
  const beforeIds = task.after_ids?.length ? task.after_ids : task.depends_on ? [task.depends_on] : [];
  const befores = beforeIds.length ? (await db.query<{ title: string; content: string }>(
    `SELECT DISTINCT ON (task_id) title, content FROM deliverables WHERE task_id = ANY($1::uuid[]) ORDER BY task_id, version DESC`, [beforeIds])).rows : [];
  const before = befores.length ? { title: befores.map((b) => b.title).join(", "),
    content: befores.map((b) => (befores.length > 1 ? `### ${b.title}\n` : "") + pickText(b.content, `${task.title} ${task.brief.slice(0, 600)}`, Math.floor(12000 / befores.length))).join("\n\n") } : undefined;
  const label = `[${clean(owner.name)} - ${clean(task.project)} - ${clean(task.title)}${version > 1 ? ` v${version}` : ""}]`;

  const session = (await db.query<{ id: string }>(
    `INSERT INTO worker_sessions (tenant_id, task_id, manager_bot_id, member_id, label, purpose, model, token_budget, status, started_at)
     VALUES ($1,$2,$3,NULL,$4,'author',$5,$6,'running',now()) RETURNING id`,
    [tenantId, task.id, owner.id, label, model, budget])).rows[0].id;
  await db.query(`UPDATE tasks SET status = 'in_progress', start_at = NULL, resume_at = NULL, updated_at = now() WHERE id = $1`, [task.id]);
  await db.query(`INSERT INTO session_events (tenant_id, worker_session_id, type, content) VALUES ($1,$2,'start',$3)`,
    [tenantId, session, { text: tx("작업 시작 (먼저 써 볼 AI: {0}{1})", [model, downgraded ? tx(", 코인이 부족해 한 단계 저렴한 모델로 변경") : ""]) }]);
  if (before) await db.query(`INSERT INTO session_events (tenant_id, worker_session_id, type, content) VALUES ($1,$2,'note',$3)`,
    [tenantId, session, { text: tx("앞 작업 결과 {0} 참고 자료로 받음", [quoted(before.title, "을/를")]) }]);
  await setActivity(db, owner.id, "working", label);
  await log(db, tenantId, owner.id, tx("{0} 워커 세션 시작", [label]));

  const team = await teamMembers(db);
  const handoffs = Number((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM handoffs WHERE task_id = $1`, [task.id])).rows[0].n);
  // 검수 담당에게는 만들기를 넘기지 않는다 (만든 사람이 자기 것을 확인하게 되므로)
  const others = team.filter((m) => m.id !== owner.id && !isReviewer(m));
  const code = isCodeField(owner.field);
  const mem = await memoryBlock(db, `${task.title} ${task.brief.split("\n")[0].replace(/^목표:\s*/, "")}`, owner.id, { title: task.title, noResults: needsMarket(`${task.title}\n${task.brief}`) });
  if (mem.memories.length) await db.query(`INSERT INTO session_events (tenant_id, worker_session_id, type, content) VALUES ($1,$2,'note',$3)`,
    [tenantId, session, { text: tx("회사 기억 {0}개를 참고함", [mem.memories.length]) }]);
  // 참고 파일: 올린 파일은 모두 참고한다 (고른 파일은 더 많이, 나머지는 이 일과 관련 있는 부분 위주로)
  const files = await fileBlock(db, `${task.title} ${task.brief.slice(0, 2000)}`, task.file_ids ?? [], fileBudget());
  if (files.files) await db.query(`INSERT INTO session_events (tenant_id, worker_session_id, type, content) VALUES ($1,$2,'note',$3)`,
    [tenantId, session, { text: tx("참고 파일 {0}개를 읽음", [files.files]) }]);

  // 문서 양식: 정해 두었으면 결과물을 그 순서·항목·표 모양대로 쓴다
  const tpl = code ? null : await templateOf(db, owner);
  if (tpl) await db.query(`INSERT INTO session_events (tenant_id, worker_session_id, type, content) VALUES ($1,$2,'note',$3)`,
    [tenantId, session, { text: tpl.name ? tx("문서 양식 {0} 따라 씀", [quoted(tpl.name, "을/를")]) : tx("정해 둔 문서 양식을 따라 씀") }]);

  // 웹 검색: 바깥 자료가 필요한 일이면 먼저 인터넷에서 찾아 읽는다
  let web: Awaited<ReturnType<typeof research>> = null;
  if (!(await isMock(db))) {
    await setActivity(db, owner.id, "working", tx("인터넷에서 찾아보는 중"));
    web = await research(db, tenantId, task, session).catch(() => null);
    await setActivity(db, owner.id, "working", label);
  }
  // 플러그인: 연결해 둔 위키·노션·캔바 같은 곳에서 필요한 자료를 먼저 읽는다 (읽기만)
  const plug = await readPlugins(db, tenantId, task, session).catch(() => "");

  let text: string, tokens = 0, truncated = false;
  let handoff: { to: string; reason: string } | null = null;
  let look: Design | null = null;
  try {
    if ((await isMock(db))) {
      await sleep(code ? 4500 : 6000);
      handoff = handoffs < 2 ? mockHandoff(owner, task, team) : null;
      const notes = mem.memories.map((m) => m.content);
      const names = files.files ? (await db.query<{ name: string }>(`SELECT name FROM tenant_files ORDER BY created_at, id`)).rows.map((r) => r.name) : [];
      text = handoff ? `HANDOFF: ${handoff.to} | ${handoff.reason}` : code ? mockCode(task, version, notes, names) : tpl ? mockFromTemplate(task, version, tpl.text) : mockDeliverable(task, version, notes, names);
      tokens = 2400;
    } else {
      // 웹 화면: 참고할 사이트를 직접 열어 보고 하나를 골라 디자인 기준으로 삼는다 (정하지 못해도 일은 계속한다)
      if (isWebWork(`${task.title}\n${task.brief}`)) {
        await setActivity(db, owner.id, "working", tx("참고할 디자인을 찾아보는 중"));
        look = await planDesign(db, tenantId, task, session, await ownerContext(db)).catch((e) => { if (isRest(e)) throw e; return null; });
        await setActivity(db, owner.id, "working", label);
      }
      const canHand = handoffs < 2 && others.length > 0 && !task.feedback; // 고치는 중에는 넘기지 않고 끝까지 한다
      const user = `# 작업 지시서
프로젝트: ${task.project}
작업: ${task.title}
내 분야: ${owner.field ?? "일반"}

${task.brief}
${task.feedback ? `\n## 이전 버전에 대한 리뷰/반려 피드백 (모두 반영할 것)\n${task.feedback}\n` : ""}`;
      const extra = [
        code ? (sandboxEnabled() ? CODE_RULES : CODE_RULES_NO_RUN) : "",
        tpl ? `\n## 문서 양식 (꼭 따를 것)\n결과물은 아래 양식의 제목 순서, 항목, 표 모양을 그대로 따른다. 괄호 안 안내 글과 예시는 이번 일의 실제 내용으로 바꿔 채운다. 양식에 없는 내용이 꼭 필요하면 맨 끝에 '덧붙임'으로 짧게 쓴다.\n<양식>\n${tpl.text}\n</양식>\n` : "",
        canHand ? `\n## 넘기기\n이 작업이 내 분야와 맞지 않고 아래 팀원이 훨씬 잘 맞으면, 결과물 대신 첫 줄에 "HANDOFF: 팀원이름 | 이유" 한 줄만 쓴다. 애매하면 직접 한다.\n팀원: ${others.map((m) => `${m.name}(${m.field})`).join(", ")}` : "",
        await pluginBrief(db, `${task.title}\n${task.brief}`),
        look ? designBrief(look) : "",
      ].join("");
      const r = await callText({
        db, tier, source: "worker", system: WORKER_SYSTEM + extra + (await ownerContext(db)), messages: [{ role: "user", content: user }],
        // 자료가 무료 AI 한도보다 크면 조각으로 나눠 여러 모델이 번갈아 읽는다 (llm.ts)
        refs: [
          { title: tx("회사 기억"), text: mem.text }, { title: tx("참고 파일"), text: files.text }, { title: tx("웹 자료"), text: web?.text ?? "" }, { title: tx("플러그인 자료"), text: plug },
          { title: tx("앞 작업 결과"), to: "user", text: before ? `\n## 앞 작업 결과 (참고 자료): ${before.title}\n${before.content.slice(0, 13000)}\n` : "" },
          { title: tx("이전 버전"), to: "user", text: prev.rows[0] ? `\n## 이전 버전\n${(look ? hidePhotos(prev.rows[0].content, look.photos) : prev.rows[0].content).slice(0, 12000)}` : "" },
        ],
        upper: !!task.feedback || code || !!look, // 되돌아온 일과 코드·웹 화면은 더 똑똑한 AI가 먼저
        budget, onStep: (t) => db.query(`INSERT INTO session_events (tenant_id, worker_session_id, type, content) VALUES ($1,$2,'note',$3)`, [tenantId, session, { text: t }]),
        maxTokens: Math.min(look ? 16000 : 8000, budget), ...(look ? { parts: 9, soFar: siteSoFar } : {}), effort: tier === "reasoning" ? "medium" : "low", workerSessionId: session,
      });
      text = r.text; tokens = r.tokens; truncated = r.truncated;
      const ho = canHand ? text.trim().match(/^HANDOFF:\s*([^|\n]+?)\s*(?:\|\s*([^\n]*))?$/m) : null;
      if (ho && text.trim().startsWith("HANDOFF")) handoff = { to: ho[1].trim(), reason: (ho[2] ?? "").trim() || tx("더 알맞은 팀원이 있어요") };
      if (!handoff && look) text = noteDesign(putPhotos(text, look.photos), look);
      if (!handoff && web) text = ensureSources(text, web.sources, tx("출처"));
    }
  } catch (e) {
    if ((await alive(db, task.id, session)) === "gone") return; // 그사이 대표가 취소함
    await db.query(`UPDATE worker_sessions SET status = 'failed', ended_at = now() WHERE id = $1`, [session]);
    if (isRest(e)) throw e;
    await db.query(`UPDATE tasks SET status = 'failed', updated_at = now() WHERE id = $1`, [task.id]);
    await setActivity(db, owner.id, "idle");
    await tell(db, tenantId, tx("{0}의 \"{1}\" 작업이 문제가 생겨 멈췄어요: {2}", [owner.name, task.title, (e as Error).message]), task.id, "system");
    return;
  }

  if ((await alive(db, task.id, session)) === "gone") return; // AI가 쓰는 사이 대표가 취소함

  // 넘기기: 내 분야가 아니면 알맞은 팀원에게 (한 작업에 최대 2번, DB가 막는다)
  if (handoff) {
    const to = findMember(others, handoff.to, handoff.to);
    let moved = false;
    if (to) {
      try {
        await db.query(`INSERT INTO handoffs (tenant_id, task_id, from_bot_id, to_bot_id, reason) VALUES ($1,$2,$3,$4,$5)`,
          [tenantId, task.id, owner.id, to.id, handoff.reason.slice(0, 200)]);
        moved = true;
      } catch { moved = false; /* HANDOFF_LIMIT 등: DB가 막으면 직접 한다 */ }
    }
    await db.query(`UPDATE worker_sessions SET status = 'completed', ended_at = now(), tokens_used = GREATEST(tokens_used, $2) WHERE id = $1`, [session, tokens]);
    await db.query(`INSERT INTO session_events (tenant_id, worker_session_id, type, content) VALUES ($1,$2,'handoff',$3)`,
      [tenantId, session, { text: moved && to ? tx("{0}에게 넘김: {1}", [to.name, handoff.reason]) : tx("넘기지 못해 직접 하기로 함") }]);
    if (moved && to) {
      await db.query(`UPDATE tasks SET owner_bot_id = $2, status = 'queued', updated_at = now() WHERE id = $1`, [task.id, to.id]);
      await setActivity(db, owner.id, "visiting", tx("{0}에게 일 넘기는 중", [to.name]), to.id);
      await enqueue(db, tenantId, "bot.settle", { botId: owner.id, expect: "visiting" }, 5);
      await tell(db, tenantId, tx("{0} {1} {2}에게 넘겼어요. {3}", [josa(owner.name, "이/가"), quoted(task.title, "을/를"), to.name, handoff.reason]), task.id);
      await log(db, tenantId, owner.id, tx("{0} → {1} 넘기기: \"{2}\"", [owner.name, to.name, task.title]));
    } else {
      await db.query(`UPDATE tasks SET status = 'queued', feedback = concat_ws(E'\n', feedback, '- 더 넘길 수 없어요. 직접 끝까지 해 주세요.'), updated_at = now() WHERE id = $1`, [task.id]);
      await setActivity(db, owner.id, "idle");
    }
    await enqueue(db, tenantId, "worker.run", { taskId: task.id }, 2.5);
    return;
  }

  // 예산을 넘긴 세션은 DB가 '예산 초과'로 바꾼다 → 검수로 넘기지 않고 멈춘다
  const st = (await db.query<{ status: string }>(
    `UPDATE worker_sessions SET status = 'completed', ended_at = now(), tokens_used = GREATEST(tokens_used, $2) WHERE id = $1 RETURNING status`,
    [session, tokens])).rows[0].status;
  if (st === "killed_budget") {
    await db.query(`UPDATE tasks SET status = 'failed', updated_at = now() WHERE id = $1`, [task.id]);
    await setActivity(db, owner.id, "idle");
    await tell(db, tenantId, tx("{0} 작업 하나에 정한 AI 사용량({1} 토큰)을 넘어서 멈췄어요. 일을 더 작게 나눠서 말씀해 주세요.", [quoted(task.title, "은/는"), budget.toLocaleString()]), task.id, "system");
    return;
  }

  // 코드 작업: 1회용 Docker 샌드박스에서 실제로 실행해 본다 (인터넷 없음, 끝나면 컨테이너 삭제)
  const parsed = code ? parseCode(text) : { files: [], command: null };
  let run: SandboxResult | null = null;
  if (parsed.command && sandboxEnabled()) {
    await setActivity(db, owner.id, "working", tx("샌드박스에서 코드 실행 중"));
    try { run = await runInSandbox(parsed.files, parsed.command, 20); }
    catch (e) { run = { exit_code: null, timed_out: false, duration_ms: 0, stdout: "", stderr: "", files: [], error: (e as Error).message.slice(0, 200) }; }
    text += resultMd(parsed.command, run);
  } else if (parsed.command) {
    text += `\n\n> ${tx("코드 실행 샌드박스가 꺼져 있어 실행하지 않았어요. (운영자가 SANDBOX_URL 을 정하면 실제로 실행해 확인해요)")}\n`;
  }

  if (run && (await db.query<{ s: string }>(`SELECT status AS s FROM tasks WHERE id = $1`, [task.id])).rows[0]?.s === "cancelled") return;

  const d = await db.query<{ id: string }>(
    `INSERT INTO deliverables (tenant_id, task_id, worker_session_id, title, content, version) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [tenantId, task.id, session, `${task.title} v${version}`, text, version]);
  if (run && parsed.command) {
    await db.query(
      `INSERT INTO sandbox_runs (tenant_id, task_id, worker_session_id, deliverable_id, command, exit_code, timed_out, duration_ms, stdout, stderr, files, error)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [tenantId, task.id, session, d.rows[0].id, parsed.command, run.exit_code, run.timed_out, run.duration_ms,
       run.stdout.slice(0, 20000), run.stderr.slice(0, 20000), JSON.stringify(run.files.slice(0, 20)), run.error ?? null]);
    if (run.container) await db.query(`UPDATE worker_sessions SET sandbox_id = $2 WHERE id = $1`, [session, run.container]);
    await db.query(`INSERT INTO session_events (tenant_id, worker_session_id, type, content) VALUES ($1,$2,'sandbox',$3)`,
      [tenantId, session, { text: run.error ? tx("샌드박스 실행 못 함: {0}", [run.error]) : tx("샌드박스 실행: {0} · {1}초", [run.timed_out ? tx("시간 초과") : run.exit_code === 0 ? tx("통과") : tx("실패({0})", [run.exit_code]), (run.duration_ms / 1000).toFixed(1)]), exit: run.exit_code }]);
  }
  await db.query(`INSERT INTO session_events (tenant_id, worker_session_id, type, content) VALUES ($1,$2,'artifact',$3)`,
    [tenantId, session, { text: tx("산출물 v{0} 완성 ({1} 토큰{2})", [version, tokens.toLocaleString(), truncated ? tx(", 길이 제한으로 잘림") : ""]), deliverableId: d.rows[0].id }]);
  await db.query(`UPDATE tasks SET status = 'in_review', updated_at = now() WHERE id = $1`, [task.id]);
  await setActivity(db, owner.id, "idle");
  await enqueue(db, tenantId, "review.run", { taskId: task.id, deliverableId: d.rows[0].id, authorSessionId: session }, 1);
}

const CODE_RULES = `
## 코드 작업 형식 (실제로 실행해서 확인해요)
- 파일은 \`\`\`file:경로 블록으로 쓴다. 예: \`\`\`file:src/app.js
- 웹 화면이 아니면 확인용 테스트를 함께 만들고, 실행 명령을 \`\`\`run 블록 하나에 쓴다. 예: node test.js 또는 python3 test.py
- 실행 환경: 인터넷 없음, 외부 패키지 설치 불가(표준 라이브러리만), 20초 안에 끝나야 함, 만든 파일을 돌려받으려면 out/ 폴더에 저장.
`;
const CODE_RULES_NO_RUN = `
## 코드 작업 형식
- 파일은 \`\`\`file:경로 블록으로, 확인 방법은 \`\`\`run 블록으로 쓴다. (웹 화면은 run 블록 없이)
`;

// ─────────────────────────────────────────────────────────────
// 3) 독립 리뷰: 작성 세션과 분리된 새 세션에서 '다른' 팀장이 검수
// ─────────────────────────────────────────────────────────────
/** 확인할 사람: 만든 팀원이 아닌 검수 전담 → 채점·평가 담당 → 다른 팀원(깊이 생각) → 다른 팀원 → 팀장 */
export function pickReviewer(team: BotRow[], lead: BotRow | null, ownerId: string) {
  const others = team.filter((b) => b.id !== ownerId);
  return others.find(isChecker) ?? others.find(isReviewer) ?? others.find((b) => b.model_tier === "reasoning") ?? others[0] ?? (lead && lead.id !== ownerId ? lead : null);
}

export async function reviewRun(ctx: Ctx, p: { taskId: string; deliverableId: string; authorSessionId: string; reviewSessionId?: string; reviewerId?: string }) {
  const { db, tenantId } = ctx;
  const task = await getTask(db, p.taskId);
  if (!task || task.status !== "in_review") return;
  if ((ctx.attempt ?? 1) > 1 && !p.reviewSessionId) await db.query(`UPDATE worker_sessions SET status = 'failed', ended_at = now() WHERE task_id = $1 AND purpose = 'review' AND status = 'running'`, [task.id]);
  await db.query(`UPDATE tasks SET resume_at = NULL WHERE id = $1 AND resume_at IS NOT NULL`, [task.id]);
  const owner = (await getBot(db, task.owner_bot_id))!;
  const team = await teamMembers(db);
  const lead = await getLead(db);
  const forced = task.reviewer_bot_id ? [...team, ...(lead ? [lead] : [])].find((b) => b.id === task.reviewer_bot_id && b.id !== owner.id) : undefined;
  const reviewer = team.find((b) => b.id === p.reviewerId && b.id !== owner.id) ?? forced ?? pickReviewer(team, lead, owner.id);
  const long = (await db.query(`SELECT 1 FROM doc_sections WHERE task_id = $1 LIMIT 1`, [task.id])).rowCount ? isLong(task, owner) : false;
  const deliverable = (await db.query<{ content: string; version: number }>(`SELECT content, version FROM deliverables WHERE id = $1`, [p.deliverableId])).rows[0];

  let verdict: Verdict;
  if (!reviewer) {
    // 만든 사람 ≠ 확인한 사람 규칙: 확인할 사람이 없으면 끝낼 수 없다 (DB도 막는다)
    await db.query(`UPDATE tasks SET status = 'failed', updated_at = now() WHERE id = $1`, [task.id]);
    await tell(db, tenantId, tx("{0} 확인할 다른 팀원이 없어서 멈췄어요. 팀원을 한 명 더 채용해 주세요.", [quoted(task.title, "을/를")]), task.id, "system");
    return;
  }
  // 코드 작업이면 샌드박스 실행 결과를 함께 본다
  const run = (await db.query<{ exit_code: number | null; timed_out: boolean; stderr: string; stdout: string; error: string | null }>(
    `SELECT exit_code, timed_out, stderr, stdout, error FROM sandbox_runs WHERE deliverable_id = $1 ORDER BY created_at DESC LIMIT 1`, [p.deliverableId])).rows[0];
  const lastTry = task.round_trips >= (await activeRules(db)).max_round_trips;
  const runFailed = !!run && !run.error && (run.timed_out || run.exit_code !== 0);
  {
    const wait = await wakeIfAway(db, tenantId, reviewer);
    if (wait) await sleep(wait * 1000);
    // 리뷰어가 작성 팀장 자리로 걸어가 산출물을 받아 온다
    if (!p.reviewSessionId) {
      await setActivity(db, reviewer.id, "visiting", tx("{0}에게 결과물 받으러 가는 중", [owner.name]), owner.id);
      await sleep(3500);
      if ((await getTask(db, task.id))?.status !== "in_review") { await setActivity(db, reviewer.id, "idle"); return; }
    }
    const label = `[${clean(reviewer.name)} - ${clean(task.project)} - ${clean(task.title)} ${tx("검수")}]`;
    const { model } = (await isMock(db)) ? { model: "mock" } : await chooseModel(db, reviewer.model_tier === "light" ? "coding" : reviewer.model_tier);
    const session = p.reviewSessionId ?? (await db.query<{ id: string }>(
      `INSERT INTO worker_sessions (tenant_id, task_id, manager_bot_id, label, purpose, reviews_session_id, model, token_budget, status, started_at)
       VALUES ($1,$2,$3,$4,'review',$5,$6,$7,'running',now()) RETURNING id`,
      [tenantId, task.id, reviewer.id, label, p.authorSessionId, model, long ? 100_000 + task.pages * 12_000 : 30000])).rows[0].id;
    if (p.reviewSessionId) await db.query(`UPDATE worker_sessions SET status = 'running' WHERE id = $1 AND status = 'queued'`, [session]);
    else {
      await setActivity(db, reviewer.id, "working", label);
      await log(db, tenantId, reviewer.id, tx("{0} 독립 리뷰 세션 시작", [label]));
      if (long) { // 긴 문서는 장마다 쪽지를 나눠 검수한다 (같은 검수 세션으로 이어서)
        await db.query(`UPDATE tasks SET reviewer_bot_id = $2 WHERE id = $1`, [task.id, reviewer.id]);
        await enqueue(db, tenantId, "review.run", { ...p, reviewSessionId: session, reviewerId: reviewer.id }, 0);
        return;
      }
    }
    try {
      if (long) {
        const v = await docReview(ctx, task, reviewer, session);
        if (!v) { if ((await alive(db, task.id, session)) !== "gone") await enqueue(db, tenantId, "review.run", { taskId: p.taskId, deliverableId: p.deliverableId, authorSessionId: p.authorSessionId, reviewSessionId: session, reviewerId: reviewer.id }, 0.2); return; }
        verdict = { notes: [], ...v };
      } else if ((await isMock(db))) {
        await sleep(4500);
        verdict = { notes: [], ...mockReview(task, deliverable.version) };
      } else {
        const look = await designOf(db, task.id);
        const refs = (await fileBlock(db, `${task.title} ${task.brief.slice(0, 2000)}`, task.file_ids ?? [], fileBudget())).text;
        const r = await callJSON({
          db, tier: reviewer.model_tier === "light" ? "coding" : reviewer.model_tier, source: "worker", workerSessionId: session,
          system: `당신은 독립 검수자입니다. 작성자와 분리된 세션에서, 산출물이 작업 지시서가 부탁한 것을 해냈는지 확인합니다.
기준은 작업 지시서${look ? "와 아래 디자인 기준" : ""}뿐입니다. 이 작업 하나만 보고, 지시서에 없는 것을 새로 요구하지 않습니다.

찾은 것은 issues에 하나씩 적습니다.
- missing: 지시서가 분명히 요구한 것이 산출물에 없음. quote에 지시서의 그 구절을 그대로 옮겨 적습니다.
- wrong: 사실, 계산, 앞뒤 내용이 틀림. quote에 산출물의 틀린 구절을 그대로 옮겨 적습니다. 지어낸 이름·가격·통계·출처, 하지 않은 일(법률 검토, 승인, 발송)을 했다고 쓴 것도 여기에 넣습니다.
- risk: 그대로 쓰면 누군가 다치거나 법을 어기거나 돈을 잃음. quote에 산출물의 그 구절을 옮겨 적습니다.
- nice: 있으면 더 좋은 것, 문체 취향, 다음에 할 일. 이것 때문에 되돌리지 않습니다.
문제가 없으면 issues를 빈 배열로 둡니다. 억지로 찾지 않습니다.

문제로 삼지 않는 것:
- 대표 승인, 서명, 실제 발송, 배포가 아직 안 된 것. 검수가 끝난 뒤 앱이 대표에게 따로 결재를 받습니다. 산출물은 그 전의 초안입니다.
- PDF·워드·엑셀·PPT 파일이 따로 없는 것. 파일은 대표가 [내려받기]로 만듭니다. 내용이 다 쓰여 있으면 됩니다. 다만 내용 없이 "파일 생성 중"처럼 미루기만 했으면 missing입니다.
- [대표 확인 필요: …]나 [아이 이름]처럼 대표만 아는 것을 빈칸으로 남긴 것.
- 다른 팀원이 맡을 일(법률 검토, 상담, 채용, 다른 문서)이 이 산출물에 없는 것. 지시서가 요구했을 때만 봅니다.${task.round_trips > 0 && task.feedback ? `

이 산출물은 아래 의견을 받고 고친 것입니다. 이 의견이 반영됐는지부터 확인합니다. 지난번에 말하지 않은 것을 새로 요구하지 말고, 새로 생긴 틀린 곳만 더 적습니다.
${task.feedback.slice(0, 2000)}` : ""}${look ? `

웹 화면이니 아래 디자인 기준을 실제로 따랐는지도 봅니다. 배치·글씨·색·사진이 기준과 크게 다르거나, 기본 모양 그대로라 밋밋하거나, 페이지가 비었거나, 참고한 사이트의 이름·로고·문구를 그대로 썼으면 missing(quote는 디자인 기준의 구절)이나 wrong으로 적습니다. 끝의 '참고한 디자인'은 앱이 붙인 안내이니 문제 삼지 않습니다.
${look.block.slice(0, 2500)}` : ""}
'실행 결과 (샌드박스)'가 있으면 실제로 돌려 본 결과이니 꼭 확인합니다. 계산식의 답은 앱이 따로 다시 계산합니다.${await ownRules(db)}${await projectLine(db)}`,
          refs: [
            { title: tx("회사 기억"), text: (await memoryBlock(db, `${task.title} ${task.brief.split("\n")[0].replace(/^목표:\s*/, "")}`, undefined, { title: task.title, noResults: needsMarket(`${task.title}\n${task.brief}`) })).text },
            { title: tx("참고 파일"), text: (await fileBlock(db, `${task.title} ${task.brief.slice(0, 2000)}`, task.file_ids ?? [], Math.floor(fileBudget() / 2))).text },
          ],
          budget: 30000, onStep: (t) => db.query(`INSERT INTO session_events (tenant_id, worker_session_id, type, content) VALUES ($1,$2,'note',$3)`, [tenantId, session, { text: t }]),
          messages: [{ role: "user", content: tx("# 작업 지시서\n{0}\n\n# 산출물 v{1}\n{2}", [task.brief, deliverable.version, deliverable.content.slice(0, 30000)]) }],
          schema: ReviewSchema, maxTokens: 2048, effort: "low",
        });
        const sums = wrongSums(deliverable.content).map((x) => tx("계산이 틀렸어요. {0} 의 답은 {1}인데 {2}(으)로 적혀 있어요. 이 숫자와, 이 숫자를 쓴 다른 곳도 모두 고쳐 주세요.", [x.expr, x.right, x.said]))
          .concat(falseClaims(deliverable.content).map((x) => tx("\"{0}\"라고 썼지만 실제로 검토받은 적이 없어요. 이런 말을 모두 지우고 \"법률 검토 필요\"로 바꿔 주세요.", [x])))
          .concat(brokenCode(deliverable.content))
          .concat(looseStats(deliverable.content, `${task.brief}\n${refs}`).map((x) => tx("\"{0}\"라는 통계는 받은 자료에 없어요. 이 문장을 지우거나 참고 파일에 있는 내용으로 바꿔 주세요.", [x])));
        verdict = settle(r.data, { basis: `${task.title}\n${task.brief}\n${await ownRules(db)}\n${look?.block ?? ""}`, content: deliverable.content, last: lastTry, sums });
      }
    } catch (e) {
      if ((await alive(db, task.id, session)) === "gone") return;
      // 무료 한도 때문에 못 본 것은 '통과'가 아니다: 쉬었다가 다시 검수한다
      if (isRest(e)) { if (!long) await db.query(`UPDATE worker_sessions SET status = 'failed', ended_at = now() WHERE id = $1`, [session]); throw e; }
      verdict = { verdict: "pass", summary: tx("확인 중 오류가 나서 실행 결과와 형식만 확인했어요 ({0})", [(e as Error).message.slice(0, 80)]), issues: [], notes: [] };
    }
    if ((await alive(db, task.id, session)) === "gone") return;
    // 규칙: 실행해서 실패한 코드는 통과시킬 수 없다 (검수자 판단과 관계없이)
    if (runFailed) {
      const why = (run!.timed_out ? "시간 안에 끝나지 않았어요" : (run!.stderr || run!.stdout).split("\n").filter((l) => l.trim()).slice(0, 3).join(" / ")).slice(0, 240);
      verdict = { notes: verdict.notes, verdict: "revise", summary: tx("코드를 실행해 보니 테스트가 실패했어요. {0}", [verdict.verdict === "revise" ? verdict.summary : ""]).trim(),
        issues: [tx("실행 테스트 실패: {0}", [why || tx("종료 코드 {0}", [run!.exit_code])]), ...(verdict.verdict === "revise" ? verdict.issues : [])] };
    } else if (run && !run.error && verdict.verdict === "pass") {
      verdict = { ...verdict, summary: tx("{0} 코드도 샌드박스에서 실행해 통과했어요.", [verdict.summary]) };
    }
    await db.query(`UPDATE worker_sessions SET status = 'completed', ended_at = now() WHERE id = $1`, [session]);
    await db.query(`INSERT INTO session_events (tenant_id, worker_session_id, type, content) VALUES ($1,$2,'review',$3)`, [tenantId, session, verdict]);
    await setActivity(db, reviewer.id, "idle");
    await db.query(`UPDATE tasks SET reviewer_bot_id = $2 WHERE id = $1`, [task.id, reviewer.id]);
  }
  // 되돌릴 만큼은 아닌 의견은 숨기지 않고 검수 의견에 함께 남긴다
  if (verdict.notes.length) verdict.summary = `${verdict.summary} ${tx("참고 의견: {0}", [verdict.notes.slice(0, 3).map((n) => n.slice(0, 160)).join(" / ")])}`.trim();
  await db.query(`UPDATE tasks SET review_note = $2 WHERE id = $1`, [task.id, verdict.summary]);

  if (verdict.verdict === "revise") {
    const max = (await db.query<{ m: number }>(`SELECT max_round_trips m FROM org_rules WHERE is_active`)).rows[0]?.m ?? 3;
    if (task.round_trips + 1 > max) {
      await db.query(`UPDATE tasks SET status = 'failed', updated_at = now() WHERE id = $1`, [task.id]);
      await tell(db, tenantId, tx("{0} 고치기 {1}번을 넘어 멈췄어요. 끝없이 반복하지 않도록 정한 규칙이에요. 지시를 조금 바꿔서 다시 말씀해 주세요.", [quoted(task.title, "이/가"), max])
        + (verdict.issues.length ? `\n${tx("마지막까지 남은 문제:")}\n${verdict.issues.slice(0, 3).map((i) => `- ${i.slice(0, 200)}`).join("\n")}` : ""), task.id);
      await log(db, tenantId, owner.id, tx("\"{0}\" 왕복 상한 도달로 중단", [task.title]));
      return;
    }
    await db.query(`UPDATE tasks SET round_trips = round_trips + 1, feedback = $2, status = 'queued', updated_at = now() WHERE id = $1`,
      [task.id, verdict.issues.map((i) => `- ${i}`).join("\n") || verdict.summary]);
    await log(db, tenantId, owner.id, tx("{0} 의견 반영해서 {1} 다시 만들어요 (고치기 {2}/{3})", [reviewer?.name ?? tx("확인"), josa(owner.name, "이/가"), task.round_trips + 1, max]));
    await enqueue(db, tenantId, "worker.run", { taskId: task.id }, 2);
    return;
  }

  // 부탁에 플러그인에서 만들거나 저장하라는 말이 있으면: 무엇을 할지 정해서 결재를 받거나(기본), 바로 한다
  // 이어지는 일이 있으면 마지막 결과물로 한 번만 한다
  let didPlugin = "";
  const later = (await db.query(`SELECT 1 FROM tasks WHERE $1 = ANY(after_ids) AND status <> 'cancelled' LIMIT 1`, [task.id])).rowCount;
  const plan = later ? null : await planWrites(db, task, deliverable.content, null).catch((e) => { didPlugin = tx("플러그인에서 할 일은 정하지 못했어요: {0}", [(e as Error).message.slice(0, 120)]); return null; });
  if (plan?.mode === "auto" && !task.approval_kind) didPlugin = await doPlugin({ db, tenantId }, plan.actions, p.deliverableId, task);
  const askPlugin = plan && !didPlugin ? plan.actions : null; // 결재할 일
  // 바깥으로 보내 달라는 일인데 팀장이 결재를 빠뜨렸으면 여기서 챙긴다 (보내기는 늘 대표가 정한다)
  const send = !later && !task.approval_kind && !askPlugin && wantsSend(`${task.title}\n${task.brief}`) && (await activeRules(db)).approval_kinds.includes("external_email");
  const kind = task.approval_kind ?? (askPlugin ? "plugin_action" : send ? "external_email" : null);
  const what = [task.approval_kind ? task.approval_summary ?? task.title : send ? tx("{0} 발송", [task.title]) : "", ...(askPlugin ?? []).map((a) => a.summary)].filter(Boolean).join(" · ").slice(0, 400);

  const checker = reviewer ? tx("{0} 확인했어요", [josa(reviewer.name, "이/가")]) : tx("확인을 마쳤어요");
  if (kind) {
    const asker = lead ?? owner;
    await db.query(
      `INSERT INTO approval_requests (tenant_id, task_id, requested_by, kind, summary, payload) VALUES ($1,$2,$3,$4,$5,$6)`,
      [tenantId, task.id, asker.id, kind, what,
       { ...(askPlugin ? { actions: askPlugin } : {}), deliverableId: p.deliverableId, review: verdict.summary, reviewer: reviewer?.name ?? null, maker: owner.name }]);
    await db.query(`UPDATE tasks SET status = 'awaiting_approval', updated_at = now() WHERE id = $1`, [task.id]);
    await setActivity(db, asker.id, "awaiting_approval", what.slice(0, 200));
    await tell(db, tenantId, tx("{0} 만들고 {1}. {2} 되돌릴 수 없는 일이라 결재를 부탁드려요.", [josa(owner.name, "이/가"), checker, quoted(what, "은/는")]), task.id);
    await log(db, tenantId, asker.id, tx("결재 요청: {0}", [APPROVAL_LABEL[kind] ?? kind]));
    await notifyOwner(db, "approval", what);
  } else {
    await db.query(`UPDATE tasks SET status = 'done', updated_at = now() WHERE id = $1`, [task.id]);
    await tell(db, tenantId, tx("\"{0}\" 완료했어요. {1} 만들고 {2}.", [task.title, josa(owner.name, "이/가"), checker]) + (long ? `${await docLine(db, task)}\n${verdict.summary}` : "") + (didPlugin ? `\n${didPlugin}` : ""), task.id);
    await log(db, tenantId, owner.id, tx("\"{0}\" 완료", [task.title]));
    await finishTask({ db, tenantId }, task.id, owner.id, task.title);
  }
}

/** 플러그인에서 만들기·저장을 하고, 무엇을 했는지 한 줄로 돌려준다. 만든 곳의 주소는 결과물 끝에도 적어 둔다 */
async function doPlugin({ db, tenantId }: Ctx, actions: PluginAction[], deliverableId: string | null, task: { id: string; title: string }): Promise<string> {
  const d = deliverableId ? (await db.query<{ content: string }>(`SELECT content FROM deliverables WHERE id = $1`, [deliverableId])).rows[0] : undefined;
  const r = await runWrites(db, actions, d?.content ?? "", task.title, await toolWait(db, task.id));
  for (const s of r.ok) await log(db, tenantId, null, tx("플러그인: {0}", [s.slice(0, 120)]));
  if (deliverableId && r.links.length) await db.query(`UPDATE deliverables SET content = content || $2 WHERE id = $1`, [deliverableId, `\n\n## ${tx("플러그인에서 만든 것")}\n${r.links.map((l) => `- <${l}>`).join("\n")}\n`]);
  return [r.ok.length ? tx("플러그인에서 한 일: {0}.", [r.ok.join(" / ")]) : "", r.links[0] ?? "", r.fail.length ? tx("하지 못한 일: {0}", [r.fail.join(" / ")]) : ""].filter(Boolean).join(" ");
}

// ─────────────────────────────────────────────────────────────
// 4) 결재 이후: 승인 → 실행, 반려 → 피드백 반영해 다시 작성(왕복 제한 내)
// ─────────────────────────────────────────────────────────────
export async function approvalAfter({ db, tenantId }: Ctx, p: { approvalId: string }) {
  const { rows } = await db.query<{ id: string; task_id: string | null; kind: string; status: string; summary: string; decision_note: string | null; requested_by: string; payload: { botId?: string; deliverableId?: string; send?: SendChoice & { subject?: string }; actions?: PluginAction[]; ran?: boolean } }>(
    `SELECT * FROM approval_requests WHERE id = $1`, [p.approvalId]);
  const a = rows[0];
  if (!a) return;
  const requester = await getBot(db, a.requested_by);

  if (a.kind === "bot_termination" && a.payload.botId) {
    const target = await getBot(db, a.payload.botId);
    if (requester) await setActivity(db, requester.id, "idle");
    if (!target) return;
    if (a.status === "approved") {
      await setActivity(db, target.id, "leaving", tx("그동안 고마웠어요"));
      await log(db, tenantId, target.id, tx("{0} 팀을 떠나요", [josa(target.name, "이/가")]));
      await tell(db, tenantId, tx("인사팀: {0} 님을 팀에서 내보냈어요.", [target.name]), null, "system");
      await enqueue(db, tenantId, "bot.retire", { botId: target.id }, 5);
    } else {
      await tell(db, tenantId, tx("인사팀: {0} 님은 계속 함께 일해요.", [target.name]), null, "system");
    }
    return;
  }

  if (!a.task_id || !requester) return;
  const task = (await getTask(db, a.task_id))!;
  if (task.status !== "awaiting_approval") return; // 그사이 취소됨
  await remember(db, tenantId, {
    content: tx("결재 {0}: {1}{2}", [a.status === "approved" ? tx("승인") : tx("반려"), a.summary, a.decision_note ? tx(" (대표 의견: {0})", [a.decision_note]) : ""]),
    kind: "decision", source: "system", taskId: task.id,
  });
  if (a.status === "approved") {
    // 결재가 나면 만든 팀원이 마지막 실행까지 하고, 팀장이 대표에게 보고한다
    const doer = (task.owner_bot_id && (await getBot(db, task.owner_bot_id))) || requester;
    await setActivity(db, requester.id, "idle");
    await setActivity(db, doer.id, "working", tx("{0} 중", [APPROVAL_LABEL[a.kind] ?? tx("실행")]));
    await sleep(2500);
    // 외부 발송: 대표가 결재하면서 고른 곳(슬랙·메일·카톡)으로 실제로 보낸다
    const send = a.payload.send;
    let sent: { ok: string[]; fail: string[] } | null = null;
    if (send && (send.slack || send.kakao || send.email?.length)) {
      const d = (await db.query<{ title: string; content: string }>(
        `SELECT title, content FROM deliverables WHERE ${a.payload.deliverableId ? "id = $1" : "task_id = $1 ORDER BY version DESC LIMIT 1"}`, [a.payload.deliverableId ?? task.id])).rows[0];
      if (d) sent = await deliver(db, send, send.subject?.trim() || mailDraft(d.content, task.title, await knownNames(db)).subject, d.content);
    }
    // 플러그인: 결재한 만들기·저장을 실제로 한다. 두 번 만들지 않게, 하기 전에 표시부터 남긴다
    let plugged = "";
    if (a.payload.actions?.length && !a.payload.ran) {
      await db.query(`UPDATE approval_requests SET payload = payload || '{"ran":true}' WHERE id = $1`, [a.id]);
      plugged = await doPlugin({ db, tenantId }, a.payload.actions, a.payload.deliverableId ?? null, task);
    }
    await db.query(`UPDATE tasks SET status = 'done', updated_at = now() WHERE id = $1`, [task.id]);
    await setActivity(db, doer.id, "idle");
    await tell(db, tenantId, plugged && !sent ? `${tx("\"{0}\" 완료했어요.", [task.title])} ${plugged}` : sent
      ? tx("\"{0}\" 완료했어요. {1}{2}", [task.title, sent.ok.length ? tx("{0}(으)로 보냈어요.", [sent.ok.join(", ")]) : "", sent.fail.length ? tx(" 보내지 못한 곳: {0}", [sent.fail.join(" / ")]) : ""])
      : tx("\"{0}\" 완료했어요. 결재해 주신 \"{1}\"까지 {2} 마쳤어요. (지금은 실제 배포·발송 대신 기록만 남겨요)", [task.title, a.summary, josa(doer.name, "이/가")]), task.id);
    await log(db, tenantId, doer.id, tx("결재 승인 → \"{0}\" 완료", [task.title]));
    await finishTask({ db, tenantId }, task.id, doer.id, task.title);
    return;
  }
  // 반려
  await setActivity(db, requester.id, "idle");
  // 플러그인 실행만 반려하고 고칠 말이 없으면: 결과물은 그대로 두고, 바깥에는 아무것도 하지 않고 마친다
  if (a.kind === "plugin_action" && !a.decision_note) {
    await db.query(`UPDATE tasks SET status = 'done', updated_at = now() WHERE id = $1`, [task.id]);
    await tell(db, tenantId, tx("알겠습니다. 바깥 도구에는 아무것도 하지 않고, \"{0}\" 결과물만 보관함에 넣어 뒀어요.", [task.title]), task.id);
    await finishTask({ db, tenantId }, task.id, task.owner_bot_id ?? requester.id, task.title);
    return;
  }
  const max = (await db.query<{ m: number }>(`SELECT max_round_trips m FROM org_rules WHERE is_active`)).rows[0]?.m ?? 3;
  if (!a.decision_note || task.round_trips + 1 > max) {
    await db.query(`UPDATE tasks SET status = 'failed', updated_at = now() WHERE id = $1`, [task.id]);
    await tell(db, tenantId, tx("반려 알겠습니다. {0} 여기서 멈출게요.", [quoted(task.title, "은/는")]), task.id);
    return;
  }
  await db.query(`UPDATE tasks SET round_trips = round_trips + 1, feedback = $2, status = 'queued', updated_at = now() WHERE id = $1`,
    [task.id, `- ${a.decision_note}`]);
  await tell(db, tenantId, tx("말씀하신 대로 고쳐서 다시 올릴게요: \"{0}\"", [a.decision_note]), task.id);
  await enqueue(db, tenantId, "worker.run", { taskId: task.id }, 2);
}

// ─────────────────────────────────────────────────────────────
// 5) 완료 보고 + 다음 작업 자동 시작
// ─────────────────────────────────────────────────────────────
export async function finishTask({ db, tenantId }: Ctx, taskId: string, ownerId: string, title: string) {
  const group = (await db.query<{ g: string }>(`SELECT COALESCE(group_id, id) AS g FROM tasks WHERE id = $1`, [taskId])).rows[0]?.g;
  // 끝난 일은 한 줄로 회사 기억에 남긴다 → 다음에 비슷한 일을 할 때 참고
  const last = (await db.query<{ content: string }>(`SELECT content FROM deliverables WHERE task_id = $1 ORDER BY version DESC LIMIT 1`, [taskId])).rows[0];
  const who = await getBot(db, ownerId);
  const line = last ? firstLine(last.content).replace(/^요청:.*$/, "") : "";
  await notifyOwner(db, "done", title, last?.content.slice(0, 1500));
  // 위키에 저절로 남기기를 켜 두었으면 글로도 저장한다
  const t = last ? await getTask(db, taskId) : null;
  if (last && t) for (const w of await autosaveWiki(db, t, last.content, who?.name ?? tx("팀원")).catch(() => [])) await log(db, tenantId, ownerId, tx("\"{0}\" 결과를 {1}에 저장했어요", [title, w]));
  await remember(db, tenantId, { content: tx("{0} ({1} 완료){2}", [title, who?.name ?? tx("팀원"), line ? `: ${line}` : ""]), kind: "result", source: "system", taskId });
  // 만든 팀원이 대표실로 와서 보고 (몇 초 뒤 자리로)
  await setActivity(db, ownerId, "visiting", tx("📣 \"{0}\" 보고드려요", [title.slice(0, 18)]));
  await enqueue(db, tenantId, "bot.settle", { botId: ownerId, expect: "visiting" }, 7);
  // 이 작업을 기다리던 다음 작업 시작
  // (동시에 한 일이 여럿이면 모두 끝나야 다음 단계가 시작된다)
  const next = await db.query<{ id: string; title: string }>(
    `SELECT t.id, t.title FROM tasks t WHERE (t.depends_on = $1 OR $1 = ANY(t.after_ids)) AND t.dispatched AND t.status = 'queued'
       AND NOT EXISTS (SELECT 1 FROM tasks d WHERE d.id = ANY(t.after_ids) AND d.status <> 'done')`, [taskId]);
  for (const n of next.rows) {
    await log(db, tenantId, null, tx("앞 작업이 끝나서 {0} 이어서 시작해요", [quoted(n.title, "을/를")]));
    await enqueue(db, tenantId, "worker.run", { taskId: n.id }, 3);
  }
  // 제안에서 시작한 일이 모두 끝났으면, 그다음 할 일을 이어서 제안한다
  const list = await listSuggestions(db), i = list.findIndex((s) => s.state === "done" && s.task_id && s.task_id === group);
  const more = i >= 0 ? list.slice(i + 1).find((s) => s.state === "open") ?? list.find((s) => s.state === "open") : undefined;
  // 몇 가지를 끝낼 때마다 팀장이 스스로 전체를 점검하고 이끈다 (점검이 다음 할 일까지 말한다)
  if (!next.rowCount && await checkDue(db, i >= 0 && !more)) await enqueue(db, tenantId, "guide.check", {}, 6);
  else if (more) await tell(db, tenantId, tx("다음은 이 일을 추천해요: \"{0}\"", [more.title]) + (more.why ? `\n${more.why}` : ""), null, "bot", { type: "next", id: more.id });
  else if (i >= 0) await tell(db, tenantId, tx("제안드린 일을 모두 끝냈어요. 지금까지의 결과를 보고 다음 할 일을 다시 찾아볼 수 있어요."), null, "bot", { type: "steps" });
}

/** 보드의 [▶ 시작] / 레시피 첫 단계: 앞 작업이 끝났으면 바로, 아니면 끝날 때 자동으로 */
export async function startTask(db: PoolClient, tenantId: string, taskId: string) {
  const t = (await db.query<{ depends_on: string | null; dep_status: string | null; waiting: boolean }>(
    `SELECT t.depends_on, d.status AS dep_status,
            EXISTS (SELECT 1 FROM tasks a WHERE a.id = ANY(t.after_ids) AND a.status <> 'done') AS waiting
       FROM tasks t LEFT JOIN tasks d ON d.id = t.depends_on WHERE t.id = $1`, [taskId])).rows[0];
  if (!t) return "missing";
  await db.query(`UPDATE tasks SET dispatched = true, updated_at = now() WHERE id = $1`, [taskId]);
  if ((t.depends_on && t.dep_status !== "done") || t.waiting) return "waiting";
  await enqueue(db, tenantId, "worker.run", { taskId }, 0);
  return "started";
}

// ─────────────────────────────────────────────────────────────
// 6) 회의: 한 번에 한 사람씩 발언(쪽지 1장 = 발언 1번) → 일시정지·끼어들기 가능
//    발언 수 = 참가자 × 라운드 로 고정해서 비용이 끝없이 늘지 않게 한다.
// ─────────────────────────────────────────────────────────────
type Line = { who: "bot" | "user" | "system"; name: string; text: string; at: string };
type MeetingRow = { id: string; topic: string; goal: string; bot_ids: string[]; critic_id: string | null; rounds: number; turn: number; status: string; transcript: Line[] };
const SummarySchema = z.object({
  summary: z.string().describe("회의 요약 2~3문장"),
  decisions: z.array(z.string()).describe("결정사항 2~4개"),
  followups: z.array(z.object({ owner: z.string().describe("맡을 팀원 이름(참가자 중)"), title: z.string().describe("후속 작업 제목 20자 이내"), brief: z.string().describe("작업 지시서: 목표와 완료 기준") }))
    .describe("후속 작업 카드 1~4개"),
});

export async function meetingRun({ db, tenantId }: Ctx, p: { meetingId: string }) {
  const m = (await db.query<MeetingRow>(`SELECT * FROM meetings WHERE id = $1`, [p.meetingId])).rows[0];
  if (!m || m.status !== "running") return; // 일시정지·취소면 여기서 멈춤 (다시 시작하면 새 쪽지가 들어온다)
  const bots = (await Promise.all(m.bot_ids.map((id) => getBot(db, id)))).filter(Boolean) as BotRow[];
  if (bots.length < 2) { await db.query(`UPDATE meetings SET status = 'cancelled' WHERE id = $1`, [m.id]); return; }
  const total = bots.length * m.rounds;
  const add = (line: Omit<Line, "at">) => db.query(`UPDATE meetings SET transcript = transcript || $2::jsonb WHERE id = $1`, [m.id, JSON.stringify([{ ...line, at: new Date().toISOString() }])]);

  if (m.turn === 0 && !m.transcript.some((l) => l.who === "system")) {
    for (const b of bots) await setActivity(db, b.id, "meeting", tx("회의: {0}", [m.topic.slice(0, 20)]));
    await log(db, tenantId, null, tx("회의 시작: \"{0}\" ({1})", [m.topic, bots.map((b) => b.name).join(", ")]));
    await add({ who: "system", name: tx("진행"), text: tx("회의를 시작해요. 주제: {0}{1} / 한 사람당 {2}번 말해요.", [m.topic, m.goal ? tx(" / 목표: {0}", [m.goal]) : "", m.rounds]) });
    await enqueue(db, tenantId, "meeting.run", { meetingId: m.id }, 3.5); // 회의실로 걸어오는 시간
    return;
  }

  const lastLine = m.transcript[m.transcript.length - 1];
  const owedReply = lastLine?.who === "user"; // 대표가 마지막에 끼어들었으면 한 번 더 답한다
  if (m.turn < total || owedReply) {
    const speaker = bots[m.turn % bots.length];
    const round = Math.floor(m.turn / bots.length);
    const last = m.transcript[m.transcript.length - 1];
    const userSaid = last?.who === "user" ? last.text : null;
    const critic = speaker.id === m.critic_id;
    let text: string;
    if ((await isMock(db))) {
      await sleep(1300);
      text = mockMeetingLine(speaker, m.topic, round, critic, userSaid);
    } else {
      text = (await callText({
        db, tier: "light", source: "manager", system: speaker.soul_md + (await ownerContext(db)) + (await memoryBlock(db, m.topic, speaker.id)).text, maxTokens: 400, effort: "low",
        messages: [{ role: "user", content: tx("회의 주제: {0}\n회의 목표: {1}\n지금까지 대화:\n{2}\n\n{3}{4}당신({5}, {6}) 차례입니다. 2문장으로 말하세요.", [m.topic, m.goal || "(없음)", m.transcript.map((l) => `${l.name}: ${l.text}`).join("\n"), critic ? "당신은 이번 회의의 '비판자'입니다. 놓친 위험과 반대 의견을 분명히 말하세요. " : "", userSaid ? "방금 대표가 한 말을 꼭 반영하세요. " : "", speaker.name, speaker.title]) }],
      })).text;
    }
    // 말하는 동안 대표가 끼어들었으면, 이 발언은 버리고 다시 생각해서 말한다
    const now = (await db.query<{ n: number; st: string }>(`SELECT jsonb_array_length(transcript) AS n, status AS st FROM meetings WHERE id = $1`, [m.id])).rows[0];
    if (!now || now.st !== "running") return;
    if (now.n !== m.transcript.length) { await enqueue(db, tenantId, "meeting.run", { meetingId: m.id }, 0.2); return; }
    await add({ who: "bot", name: speaker.name, text });
    await db.query(`UPDATE meetings SET turn = turn + 1 WHERE id = $1 AND status = 'running'`, [m.id]);
    await enqueue(db, tenantId, "meeting.run", { meetingId: m.id }, 0.5);
    return;
  }

  // 마무리: 회의록 + 후속 카드
  await db.query(`UPDATE meetings SET status = 'summarizing' WHERE id = $1`, [m.id]);
  const critic = bots.find((b) => b.id === m.critic_id)?.name ?? null;
  let sum: z.infer<typeof SummarySchema>;
  if ((await isMock(db))) { await sleep(1500); sum = mockMeetingSummary(m.topic, m.goal, bots, critic); }
  else {
    sum = (await callJSON({
      db, tier: "light", source: "manager", schema: SummarySchema, maxTokens: 2048,
      system: "당신은 회의 서기입니다. 대화를 요약하고, 결정사항과 참가자별 후속 작업을 정리합니다. 후속 작업 담당은 반드시 참가자 이름 중에서 고릅니다.",
      messages: [{ role: "user", content: tx("참가자: {0}\n주제: {1}\n목표: {2}\n\n{3}", [bots.map((b) => `${b.name}(${b.title})`).join(", "), m.topic, m.goal, m.transcript.map((l) => `${l.name}: ${l.text}`).join("\n")]) }],
    })).data;
  }
  const pr = await db.query<{ id: string }>(
    `INSERT INTO projects (tenant_id, name) VALUES ($1, '회의') ON CONFLICT (tenant_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [tenantId]);
  const md = `# ${tx("회의록")} — ${m.topic}\n\n> ${sum.summary}\n\n## ${tx("결정사항")}\n${sum.decisions.map((d) => `- ${d}`).join("\n")}\n\n## ${tx("할 일 (작업 탭 '시작 대기')")}\n${sum.followups.map((f) => `- **${f.owner}**: ${f.title}`).join("\n")}\n\n## ${tx("대화 기록")}\n${m.transcript.map((l) => `- **${l.name}**: ${l.text}`).join("\n")}\n`;
  const minutes = (await db.query<{ id: string }>(
    `INSERT INTO tasks (tenant_id, project_id, owner_bot_id, title, status, source) VALUES ($1,$2,$3,$4,'done','meeting') RETURNING id`,
    [tenantId, pr.rows[0].id, bots[0].id, tx("회의록: {0}", [m.topic]).slice(0, 40)])).rows[0].id;
  await db.query(`INSERT INTO deliverables (tenant_id, task_id, title, content) VALUES ($1,$2,$3,$4)`, [tenantId, minutes, tx("회의록: {0}", [m.topic]).slice(0, 60), md]);
  let made = 0;
  for (const f of sum.followups.slice(0, 4)) {
    const owner = bots.find((b) => b.name === f.owner.trim()) ?? bots[made % bots.length];
    await db.query(
      `INSERT INTO tasks (tenant_id, project_id, owner_bot_id, title, brief, model_tier, status, dispatched, source)
       VALUES ($1,$2,$3,$4,$5,$6,'queued',false,'meeting')`, [tenantId, pr.rows[0].id, owner.id, f.title.slice(0, 40), f.brief, owner.model_tier]);
    made++;
  }
  await db.query(`UPDATE meetings SET status = 'done', summary = $2, task_id = $3 WHERE id = $1`, [m.id, sum, minutes]);
  await remember(db, tenantId, { content: tx("회의 \"{0}\" 결정: {1}", [m.topic, sum.decisions.join(" / ")]), kind: "decision", source: "system", taskId: minutes });
  for (const b of bots) await setActivity(db, b.id, "idle");
  await tell(db, tenantId, tx("회의 {0} 끝났어요. {1}\n결정: {2}{3}", [quoted(m.topic, "이/가"), sum.summary, sum.decisions.join(" / "), made ? tx("\n할 일 {0}개를 '시작 대기'에 올려 뒀어요. 작업 탭에서 시작할 수 있어요.", [made]) : ""]), minutes);
  await log(db, tenantId, null, tx("회의 끝: \"{0}\" — 할 일 {1}개", [m.topic, made]));
}

// ─────────────────────────────────────────────────────────────
// 7) 반복 업무: 예약 시각이 되면 담당 팀장에게 대표가 말한 것처럼 전달
// ─────────────────────────────────────────────────────────────
export async function routineRun(ctx: Ctx, p: { routineId: string; botId: string; text: string; _retry?: number }) {
  const bot = await getBot(ctx.db, p.botId);
  if (!bot) return;
  const lead = bot.role === "lead" ? bot : await getLead(ctx.db);
  if (!lead) return;
  if (!p._retry) await say(ctx.db, ctx.tenantId, lead.id, tx("반복 업무: {0}", [p.text]), null, "system");
  await log(ctx.db, ctx.tenantId, lead.id, tx("반복 업무 시작: \"{0}\"", [p.text]));
  await managerHandle(ctx, { botId: lead.id, text: p.text, source: "routine" });
}

export async function botSettle({ db }: Ctx, p: { botId: string; expect?: string }) {
  const bot = await getBot(db, p.botId);
  if (!bot) return;
  if (p.expect && bot.activity !== p.expect) return; // 그사이 다른 일을 시작했으면 건드리지 않음
  if (bot.activity === "arriving" || bot.activity === "visiting") await setActivity(db, bot.id, "idle");
  if (bot.activity === "leaving") await setActivity(db, bot.id, "offline");
}

export async function botRetire({ db, tenantId }: Ctx, p: { botId: string }) {
  await db.query(`UPDATE manager_bots SET status = 'retired', activity = 'offline', retired_at = now() WHERE id = $1`, [p.botId]);
  await log(db, tenantId, null, tx("내보내기 처리가 끝났어요"));
}

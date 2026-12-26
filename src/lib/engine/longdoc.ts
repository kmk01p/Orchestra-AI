import { needsMarket } from "../web-text";
import { tx } from "@/lib/i18n";
import { josa } from "@/lib/ko";
import type { PoolClient } from "pg";
import { z } from "zod";
import { callJSON, callText, chooseModel, freeInfo, isMock } from "../llm";
import { fileBlock, fileBudget, templateOf } from "../files";
import { chunks } from "../file-text";
import { memoryBlock } from "../memory";
import { textScore } from "../memory-text";
import { headTokens } from "../ai/limits";
import { ASK_RE, assemble, bareTitle, cleanSection, type Sec } from "../longdoc-text";
import { HttpError } from "../http";
import { LONG_PAGES, nextMidnight, PAGE_CHARS, SECTION_CHARS } from "../schedule";
import { isCodeField } from "../sandbox";
import { alive, clean, note, ownerContext, type Chapter, type Ctx, type DocMeta, type TaskRow, getTask } from "./common";
import { hrReport, wakeIfAway } from "./hr";
import { getBot, log, setActivity, sleep, tell, type BotRow } from "./office";
import { enqueue } from "./queue";
import { research } from "./research";

/**
 * 긴 문서 쓰기 (수십~수백 쪽)
 * 무료 AI는 한 번에 2~3쪽까지만 쓸 수 있다. 그래서 책을 쓰듯이:
 *   목차(장) → 장마다 절 나누기 → 절을 하나씩 쓰고 저장 → 합치기 → 장마다 검수 → 걸린 절만 다시 쓰기
 * 절 하나 = 쪽지 하나라서, 한도에 걸리거나 컴퓨터를 꺼도 다음에 그 자리부터 이어 쓴다.
 */
export const isLong = (task: TaskRow, owner: BotRow) => task.pages >= LONG_PAGES && !isCodeField(owner.field);

type SecRow = Sec & { id: string; brief: string; target_chars: number; status: string; feedback: string | null };
const sections = async (db: PoolClient, taskId: string) =>
  (await db.query<SecRow>(`SELECT id, idx, chapter, title, brief, target_chars, content, status, feedback FROM doc_sections WHERE task_id = $1 ORDER BY idx`, [taskId])).rows;
const saveDoc = (db: PoolClient, taskId: string, doc: DocMeta) => db.query(`UPDATE tasks SET doc = $2, updated_at = now() WHERE id = $1`, [taskId, JSON.stringify(doc)]);

const OutlineSchema = z.object({
  title: z.string().describe("문서 제목"),
  facts: z.array(z.string()).describe("문서 전체에서 똑같이 써야 하는 핵심 사실 5~20개: 사업명, 발주처, 기간, 금액, 장소, 규모, 숫자, 이름, 꼭 지킬 요구사항. 자료에 있는 것만, 자료 그대로"),
  chapters: z.array(z.object({
    title: z.string().describe("장 제목"),
    points: z.string().describe("이 장에서 다룰 내용과 꼭 반영할 요구사항·평가항목 (2~4문장)"),
    pages: z.number().describe("이 장의 쪽수"),
  })).min(1).max(30).describe("장 목록 (순서대로)"),
});

const WRITE_SYSTEM = `당신은 긴 문서를 여러 절로 나눠 쓰는 전문 작성자입니다. 지금은 문서 전체가 아니라 맡은 절 하나만 씁니다.
- 맡은 절의 본문만 마크다운으로 씁니다. 인사말, "다음과 같습니다" 같은 군더더기, 절 제목 되풀이, 절 끝의 요약 되풀이는 쓰지 않습니다.
- 정해진 분량을 꼭 채웁니다. 분량은 같은 말을 늘려서가 아니라 구체적인 내용으로 채웁니다: 배경과 근거, 방법과 절차, 담당과 일정, 산출물, 수치, 위험과 대책, 예시. 비교·일정·역할·항목 정리는 표로 씁니다.
- 실제로 제출하거나 쓸 수 있는 완성된 문장으로 씁니다. "추후 작성", "생략", "등등"으로 미루지 않습니다.
- 참고 자료의 요구사항, 양식의 항목, 평가기준을 빠뜨리지 않고 반영합니다. 숫자·이름·날짜는 자료와 '핵심 사실' 그대로 씁니다.
- 자료에 없는 회사 실적, 인력 이름, 금액, 인증, 통계는 지어내지 않습니다. 그 자리에 [대표 확인 필요: 무엇이 필요한지]라고 씁니다.
- 다른 절에서 다룰 내용은 여기서 자세히 쓰지 않습니다. 앞 절에서 쓴 내용을 되풀이하지 않습니다.
- 안쪽 소제목은 #### 로 씁니다.`;

/** 긴 자료에서 지금 절과 관련 있는 부분만 (순서는 원래대로) */
export function pickText(text: string, query: string, budget: number) {
  if (text.length <= budget) return text;
  const cs = chunks(text, 1200).map((c, i) => ({ c, i, s: textScore(query, c) })).sort((a, b) => b.s - a.s);
  const take: typeof cs = []; let left = budget;
  for (const x of cs) { if (left < 300) break; take.push({ ...x, c: x.c.slice(0, left) }); left -= x.c.length; }
  return take.sort((a, b) => a.i - b.i).map((x) => x.c).join("\n…\n");
}

/** 긴 문서 시작 (또는 고칠 절만 다시 쓰기 시작): 세션 하나를 열고 첫 쪽지를 넣는다 */
export async function docStart({ db, tenantId }: Ctx, task: TaskRow, owner: BotRow) {
  const version = Number((await db.query<{ v: number }>(`SELECT COALESCE(max(version), 0)::int + 1 AS v FROM deliverables WHERE task_id = $1`, [task.id])).rows[0].v);
  const label = `[${clean(owner.name)} - ${clean(task.project)} - ${clean(task.title)}${version > 1 ? ` v${version}` : ""}]`;
  const { model } = (await isMock(db)) ? { model: "mock" } : await chooseModel(db, task.model_tier === "light" ? "coding" : task.model_tier);
  // 쪽수에 맞춘 사용량 상한 (끝없이 쓰지 않게 막는 값. 무료 AI라 비용은 0원)
  const base = (await db.query<{ b: number }>(`SELECT session_token_budget AS b FROM org_rules WHERE is_active`)).rows[0]?.b ?? 60000;
  const budget = base + Math.ceil((task.pages * PAGE_CHARS) / SECTION_CHARS) * 80_000 + 200_000;
  const session = (await db.query<{ id: string }>(
    `INSERT INTO worker_sessions (tenant_id, task_id, manager_bot_id, member_id, label, purpose, model, token_budget, status, started_at)
     VALUES ($1,$2,$3,NULL,$4,'author',$5,$6,'running',now()) RETURNING id`, [tenantId, task.id, owner.id, label, model, budget])).rows[0].id;
  await db.query(`UPDATE tasks SET status = 'in_progress', resume_at = NULL, updated_at = now() WHERE id = $1`, [task.id]);
  await note(db, tenantId, session, tx("긴 문서 시작: 약 {0}장. 목차를 짜고 절마다 나눠서 써요 ({1})", [task.pages, model]), "start");
  await setActivity(db, owner.id, "working", label);
  await log(db, tenantId, owner.id, tx("{0} 워커 세션 시작", [label]));
  const secs = await sections(db, task.id);
  if (task.feedback && secs.length && !secs.some((s) => ["todo", "revise"].includes(s.status))) await saveDoc(db, task.id, { ...(task.doc ?? {}), fix: task.feedback });
  await enqueue(db, tenantId, "doc.step", { taskId: task.id, sessionId: session }, 0.2);
}

/** 한 걸음: 조사 → 목차 → 장 나누기 → 절 하나 쓰기 → … → 합치기 */
export async function docStep(ctx: Ctx, p: { taskId: string; sessionId: string }) {
  const { db, tenantId } = ctx;
  const task = await getTask(db, p.taskId);
  if (!task || (await alive(db, p.taskId, p.sessionId)) === "gone") return;
  const owner = (await getBot(db, task.owner_bot_id))!;
  const wait = await wakeIfAway(db, tenantId, owner);
  if (wait) { await enqueue(db, tenantId, "doc.step", p, wait); return; }
  const mock = await isMock(db);
  const again = (sec = 0.2) => enqueue(db, tenantId, "doc.step", { taskId: p.taskId, sessionId: p.sessionId }, sec);
  const say = (t: string) => note(db, tenantId, p.sessionId, t);
  await db.query(`UPDATE worker_sessions SET status = 'running' WHERE id = $1 AND status = 'queued'`, [p.sessionId]);
  if (task.status === "queued") await db.query(`UPDATE tasks SET status = 'in_progress' WHERE id = $1`, [task.id]);
  await db.query(`UPDATE tasks SET resume_at = NULL WHERE id = $1 AND resume_at IS NOT NULL`, [task.id]);

  const doc: DocMeta = task.doc ?? {};
  const secs = await sections(db, task.id);
  const left = secs.filter((s) => s.status === "todo" || s.status === "revise");
  const act = (t: string) => setActivity(db, owner.id, "working", `${clean(task.title)} · ${t}`);
  const tier = task.model_tier === "light" ? "coding" as const : task.model_tier;
  const opt = { db, tier, source: "worker" as const, workerSessionId: p.sessionId, freeOnly: true, onStep: say };
  // 오늘 쓸 몫(한도의 80%)을 다 썼으면 내일 이어서: 좋은 모델로 쓰고, 대표의 다른 일에 쓸 몫도 남긴다. 기한이 코앞이면 계속한다
  if (!mock) {
    const hr = await hrReport(db);
    if (hr.saver && !(task.due_at && new Date(task.due_at).getTime() < nextMidnight().getTime() + 6 * 3600000)) throw new HttpError(429, tx("오늘 쓸 무료 사용량을 다 썼어요"));
  }
  const { small } = await freeInfo(db);
  const room = small ? 4500 : Math.min(fileBudget(), 18_000);

  // 대표 의견이 왔으면: 어느 절을 고칠지 먼저 고른다
  if (doc.fix && secs.length) {
    let ids: number[] = [];
    if (!mock) {
      const r = await callJSON({ ...opt, tier: "light", schema: z.object({ sections: z.array(z.string()).describe("고쳐야 하는 절 번호 (목록에 있는 번호 그대로)") }), maxTokens: 900,
        system: "문서의 절 목록과 고쳐 달라는 의견을 보고, 다시 써야 하는 절 번호만 고릅니다. 문서 전체에 해당하는 의견이면 모든 절을 고릅니다.",
        messages: [{ role: "user", content: `# 의견\n${doc.fix}\n\n# 절 목록\n${secs.map((s) => `${s.idx}: ${s.title}`).join("\n")}` }] });
      ids = r.data.sections.map((x) => Number(x.match(/\d+/)?.[0])).filter((n) => secs.some((s) => s.idx === n));
    }
    if (!ids.length) ids = [...secs].sort((a, b) => textScore(doc.fix!, `${b.title} ${b.content.slice(0, 1500)}`) - textScore(doc.fix!, `${a.title} ${a.content.slice(0, 1500)}`)).slice(0, mock ? 1 : 3).map((s) => s.idx);
    await db.query(`UPDATE doc_sections SET status = 'revise', feedback = $3 WHERE task_id = $1 AND idx = ANY($2::int[])`, [task.id, ids, doc.fix]);
    await saveDoc(db, task.id, { ...doc, fix: null });
    await say(tx("의견에 맞춰 절 {0}개를 다시 써요", [ids.length]));
    return again();
  }

  // 1) 자료 찾기 + 회사 기억 (한 번만 하고 저장)
  if (!doc.researched) {
    await act(tx("자료 찾는 중"));
    const web = mock ? null : await research(db, tenantId, task, p.sessionId).catch(() => null);
    const mem = await memoryBlock(db, `${task.title} ${task.brief.split("\n")[0]}`, owner.id, { title: task.title, noResults: needsMarket(`${task.title}\n${task.brief}`) });
    await saveDoc(db, task.id, { ...doc, researched: true, web: web?.text ?? "", sources: (web?.sources ?? []).map((s) => ({ title: s.title, url: s.url })), memory: mem.text });
    return again();
  }
  const tpl = await templateOf(db, owner);
  const beforeIds = task.after_ids?.length ? task.after_ids : task.depends_on ? [task.depends_on] : [];
  const before = beforeIds.length ? (await db.query<{ title: string; content: string }>(
    `SELECT DISTINCT ON (task_id) title, content FROM deliverables WHERE task_id = ANY($1::uuid[]) ORDER BY task_id, version DESC`, [beforeIds])).rows.map((b) => `### ${b.title}\n${b.content}`).join("\n\n") : "";
  const refs = async (query: string, budget: number) => [
    { title: tx("참고 파일"), text: (await fileBlock(db, query, task.file_ids ?? [], budget)).text },
    { title: tx("앞 작업 결과"), text: before ? `\n\n## 앞 작업 결과 (참고 자료)\n${pickText(before, query, Math.floor(budget / 3))}` : "" },
    { title: tx("웹 자료"), text: doc.web ? `\n\n${pickText(doc.web, query, Math.floor(budget / 4))}` : "" },
    { title: tx("회사 기억"), text: doc.memory ?? "" },
  ];

  // 2) 목차 (장)
  if (!doc.chapters?.length) {
    await act(tx("목차 짜는 중"));
    const want = Math.min(20, Math.max(3, Math.round(Math.sqrt(task.pages) * 0.95)));
    let out: z.infer<typeof OutlineSchema>;
    if (mock) { await sleep(800); out = mockOutline(task, tpl?.text ?? "", want); }
    else {
      const q = `${task.title} ${task.brief.slice(0, 1500)} 목차 작성요령 작성방법 양식 서식 구성 평가항목 배점 요구사항 제안요청 사업개요 과업범위`;
      out = (await callJSON({ ...opt, schema: OutlineSchema, maxTokens: 4000, effort: "medium",
        system: `당신은 긴 문서의 목차를 짜는 편집장입니다. 전체 약 ${task.pages}장(A4)짜리 문서의 장을 나눕니다.
- 참고 자료나 양식에 목차·작성요령·평가항목이 있으면 그 순서와 이름을 그대로 따르고, 하나도 빠뜨리지 않습니다.
- 없으면 이 문서를 읽는 사람이 기대하는 순서로 장을 ${want}개 안팎으로 짭니다. 내용이 겹치지 않게 나눕니다.
- 중요한 장(평가 배점이 높거나 핵심인 장)에 쪽수를 더 줍니다. 쪽수 합은 약 ${task.pages}.
- 자료에 없는 사실은 지어내지 않습니다.${tpl ? `\n\n## 문서 양식 (이 제목 순서를 따를 것)\n${headTokens(tpl.text, small ? 900 : 4000)}` : ""}${await ownerContext(db)}`,
        refs: await refs(q, room), lite: await refs(q, 4000),
        messages: [{ role: "user", content: `# 작업 지시서\n작업: ${task.title}\n\n${task.brief}` }] })).data;
    }
    if ((await alive(db, task.id, p.sessionId)) === "gone") return;
    const total = task.pages * PAGE_CHARS, sum = out.chapters.reduce((n, c) => n + Math.max(0.5, c.pages || 1), 0);
    const chapters: Chapter[] = out.chapters.map((c) => ({ title: c.title.slice(0, 120), points: c.points.slice(0, 1200), chars: Math.round((total * Math.max(0.5, c.pages || 1)) / sum), split: false }));
    await saveDoc(db, task.id, { ...doc, title: (out.title || task.title).slice(0, 120), facts: out.facts.slice(0, 24).map((f) => f.slice(0, 240)), chapters });
    await say(tx("목차 완성: {0}개 장 · {1}", [chapters.length, chapters.map((c) => bareTitle(c.title)).join(" / ").slice(0, 300)]));
    return again();
  }

  // 3) 장마다 절 나누기
  const ci = doc.chapters.findIndex((c) => !c.split);
  if (ci >= 0) {
    const c = doc.chapters[ci];
    const n = Math.min(14, Math.max(1, Math.round(c.chars / SECTION_CHARS)));
    let list: { title: string; brief: string }[] = [{ title: c.title, brief: c.points }];
    if (n > 1) {
      await act(tx("{0}장 절 나누는 중", [ci + 1]));
      if (mock) { await sleep(120); list = Array.from({ length: n }, (_, k) => ({ title: `${bareTitle(c.title)} ${k + 1}`, brief: c.points })); }
      else {
        const q = `${c.title} ${c.points}`;
        list = (await callJSON({ ...opt, maxTokens: 2600,
          schema: z.object({ sections: z.array(z.object({ title: z.string().describe("절 제목"), brief: z.string().describe("이 절에 쓸 내용 2~3문장: 다룰 항목, 넣을 표, 반영할 요구사항") })).min(Math.max(2, n - 1)).max(n + 2) }),
          system: `당신은 긴 문서의 편집장입니다. 문서의 한 장을 절 ${n}개로 나눕니다.
- 절마다 A4 2~3장을 채울 만큼 구체적이고, 서로 겹치지 않게 나눕니다. 다른 장에서 다룰 내용은 넣지 않습니다.
- 자료에 이 장의 세부 항목·요구사항·평가기준이 있으면 그것을 절로 삼고 빠뜨리지 않습니다.`,
          refs: await refs(q, Math.min(room, 12_000)), lite: await refs(q, 3500),
          messages: [{ role: "user", content: `# 문서\n${doc.title}\n\n# 전체 장\n${doc.chapters.map((x, i) => `${i + 1}. ${x.title}`).join("\n")}\n\n# 나눌 장\n${ci + 1}. ${c.title}\n${c.points}\n\n# 작업 지시서\n${headTokens(task.brief, 900)}` }] })).data.sections;
      }
    }
    if ((await alive(db, task.id, p.sessionId)) === "gone") return;
    const each = Math.min(5200, Math.max(900, Math.round(c.chars / list.length)));
    for (const [k, s] of list.entries()) await db.query(
      `INSERT INTO doc_sections (tenant_id, task_id, idx, chapter, title, brief, target_chars) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (task_id, idx) DO NOTHING`,
      [tenantId, task.id, (ci + 1) * 100 + k + 1, ci, s.title.slice(0, 160), s.brief.slice(0, 1500), each]);
    doc.chapters[ci] = { ...c, split: true };
    await saveDoc(db, task.id, doc);
    if (ci === doc.chapters.length - 1) {
      const all = (await sections(db, task.id)).length;
      await log(db, tenantId, owner.id, tx("\"{0}\" 목차 완성: {1}개 장, {2}개 절. 이제 하나씩 써요", [task.title, doc.chapters.length, all]));
    }
    return again();
  }

  // 4) 절 하나 쓰기
  if (left.length) {
    const s = left[0], k = secs.indexOf(s), c = doc.chapters[s.chapter];
    const rest = secs.length - left.length;
    await act(tx("{0}/{1} 쓰는 중", [rest + 1, secs.length]));
    let text: string;
    if (mock) { await sleep(150); text = mockSection(doc, s); }
    else {
      const prev = k > 0 ? secs[k - 1] : null;
      const q = `${c.title} ${s.title} ${s.brief}`;
      const toc = doc.chapters.map((x, i) => `${i + 1}. ${x.title}${i === s.chapter ? `\n${secs.filter((y) => y.chapter === i).map((y) => `   - ${y.title}${y.idx === s.idx ? "  ← 지금 쓸 절" : ""}`).join("\n")}` : ""}`).join("\n");
      const user = `# 문서\n${doc.title}\n\n# 전체 목차\n${toc}\n\n# 핵심 사실 (문서 전체에서 똑같이)\n${(doc.facts ?? []).map((f) => `- ${f}`).join("\n") || "- (없음)"}

# 전체 작업 지시서
${headTokens(task.brief, small ? 500 : 1500)}
${prev?.content ? `\n# 바로 앞 절(${prev.title})의 끝부분 (이어지게 쓰되 되풀이하지 말 것)\n…${prev.content.slice(-500)}\n` : ""}${s.status === "revise" && s.content ? `\n# 이 절의 이전 글\n${s.content.slice(0, small ? 2500 : 6000)}\n\n# 고쳐야 할 점 (모두 반영해서 절 전체를 다시 쓸 것)\n${s.feedback ?? ""}\n` : ""}
# 지금 쓸 절
장: ${c.title}
절: ${s.title}
다룰 내용: ${s.brief}
분량: 공백 포함 약 ${s.target_chars.toLocaleString()}자 (적어도 ${Math.round(s.target_chars * 0.85).toLocaleString()}자)`;
      const sys = WRITE_SYSTEM + (tpl ? `\n\n## 문서 양식 (이 절에 해당하는 항목·표 모양이 있으면 그대로 따를 것)\n${pickText(tpl.text, q, small ? 900 : 3500)}` : "") + (await ownerContext(db));
      const call = { ...opt, system: sys, refs: await refs(q, room), lite: await refs(q, 3500), maxTokens: 5000, effort: "medium" as const };
      const r = await callText({ ...call, messages: [{ role: "user", content: user }] });
      text = cleanSection(r.text, [s.title, c.title]);
      // 분량이 모자라면 몇 번 더 보태 쓴다 (되풀이가 아니라 빠진 내용을)
      for (let more = 0; more < 3 && text.length < s.target_chars * 0.8; more++) {
        if ((await alive(db, task.id, p.sessionId)) !== "ok") break;
        const a = await callText({ ...call, messages: [{ role: "user", content: `${user}\n\n# 지금까지 쓴 이 절의 글\n${text.slice(small ? -1800 : -6000)}\n\n위 글은 ${text.length.toLocaleString()}자라 아직 모자랍니다. 위 글 바로 뒤에 이어 붙일 내용만 약 ${(s.target_chars - text.length).toLocaleString()}자 더 쓰세요. 이미 쓴 내용은 되풀이하지 말고, 빠진 세부 방법·절차·표·수치 근거·예시·위험과 대책을 보탭니다.` }] });
        const add = cleanSection(a.text, [s.title, c.title]);
        if (add.length < 200 || text.includes(add.slice(0, 120))) break;
        text = `${text}\n\n${add}`;
      }
    }
    const st = await alive(db, task.id, p.sessionId);
    if (st === "gone") return;
    if (st === "budget") return overBudget(ctx, task, owner);
    await db.query(`UPDATE doc_sections SET content = $2, status = 'written', feedback = NULL, updated_at = now() WHERE id = $1`, [s.id, text]);
    await db.query(`UPDATE tasks SET updated_at = now() WHERE id = $1`, [task.id]);
    await say(tx("{0}/{1} 씀: {2} ({3}자)", [rest + 1, secs.length, bareTitle(s.title), text.length.toLocaleString()]));
    return again();
  }

  // 5) 합치기
  const made = assemble(doc.title ?? task.title, doc.chapters, secs, doc.sources ?? []);
  const version = Number((await db.query<{ v: number }>(`SELECT COALESCE(max(version), 0)::int + 1 AS v FROM deliverables WHERE task_id = $1`, [task.id])).rows[0].v);
  const d = (await db.query<{ id: string }>(
    `INSERT INTO deliverables (tenant_id, task_id, worker_session_id, title, content, version) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [tenantId, task.id, p.sessionId, `${task.title} v${version}`, made.text, version])).rows[0].id;
  const end = (await db.query<{ status: string }>(`UPDATE worker_sessions SET status = 'completed', ended_at = now() WHERE id = $1 RETURNING status`, [p.sessionId])).rows[0].status;
  if (end === "killed_budget") return overBudget(ctx, task, owner);
  await note(db, tenantId, p.sessionId, tx("문서 v{0} 완성: 절 {1}개, {2}자 (약 {3}장)", [version, secs.length, made.text.length.toLocaleString(), pagesOf(made.text)]), "artifact");
  await db.query(`UPDATE tasks SET status = 'in_review', updated_at = now() WHERE id = $1`, [task.id]);
  await setActivity(db, owner.id, "idle");
  await enqueue(db, tenantId, "review.run", { taskId: task.id, deliverableId: d, authorSessionId: p.sessionId }, 1);
}

export const pagesOf = (text: string) => Math.max(1, Math.round(text.length / PAGE_CHARS));

async function overBudget({ db, tenantId }: Ctx, task: TaskRow, owner: BotRow) {
  await db.query(`UPDATE tasks SET status = 'failed', updated_at = now() WHERE id = $1`, [task.id]);
  await setActivity(db, owner.id, "idle");
  await tell(db, tenantId, tx("\"{0}\" 문서가 정해 둔 AI 사용량을 넘어서 멈췄어요. 쓴 데까지는 저장돼 있어요. 작업 탭에서 [다시 하기]를 누르면 이어서 써요.", [task.title]), task.id, "system");
}

// ───────── 검수: 장마다 나눠서 ─────────
const DocReview = z.object({
  problems: z.array(z.object({ section: z.string().describe("문제가 있는 절 번호 (주어진 번호 그대로)"), issue: z.string().describe("무엇을 어떻게 고쳐야 하는지 한두 문장") })).describe("꼭 고쳐야 하는 것만. 없으면 빈 배열"),
  summary: z.string().describe("이 부분 검수 결과 한 문장"),
});

/** 검수할 부분이 남았으면 한 묶음만 보고 null (이어서 다음 쪽지), 다 봤으면 최종 판정 */
export async function docReview({ db, tenantId }: Ctx, task: TaskRow, reviewer: BotRow, session: string): Promise<{ verdict: "pass" | "revise"; summary: string; issues: string[] } | null> {
  const secs = await sections(db, task.id);
  const todo = secs.filter((s) => s.status === "written");
  if (todo.length) {
    const { small } = await freeInfo(db);
    const max = small ? 5000 : 20_000;
    const batch: SecRow[] = []; let n = 0;
    for (const s of todo) { if (batch.length && (n + s.content.length > max || s.chapter - batch[0].chapter > 2)) break; batch.push(s); n += s.content.length; }
    await setActivity(db, reviewer.id, "working", `${clean(task.title)} · ${tx("검수 {0}/{1}", [secs.length - todo.length + batch.length, secs.length])}`);
    let bad: { section: string; issue: string }[] = [];
    if (await isMock(db)) await sleep(250);
    else {
      const q = batch.map((s) => `${s.title} ${s.brief}`).join(" ").slice(0, 2000);
      const files = async (b: number) => [{ title: tx("참고 파일"), text: (await fileBlock(db, q, task.file_ids ?? [], b)).text }];
      const r = await callJSON({
        db, tier: reviewer.model_tier === "light" ? "coding" : reviewer.model_tier, source: "worker", workerSessionId: session, freeOnly: true, maxTokens: 1800, effort: "low", schema: DocReview,
        system: `당신은 독립 검수자입니다. 긴 문서의 일부 절을 확인합니다. 작성자와 다른 사람입니다.
꼭 고쳐야 하는 것만 적습니다: 지시서·자료의 요구사항을 빠뜨림, 자료와 다른 숫자·이름·날짜, 지어낸 실적이나 인력, 앞뒤가 안 맞음, 내용 없이 미루거나 같은 말만 되풀이함.
문체 취향은 적지 않습니다. [대표 확인 필요: …] 표시는 일부러 비워 둔 곳이니 문제로 보지 않습니다. 다른 절에서 다룰 내용이 없다고 지적하지 않습니다.${await ownerContext(db)}`,
        refs: await files(small ? 2500 : 9000), lite: await files(1500),
        messages: [{ role: "user", content: `# 작업 지시서\n${headTokens(task.brief, small ? 400 : 1200)}\n\n# 핵심 사실\n${(task.doc?.facts ?? []).map((f) => `- ${f}`).join("\n")}\n\n${batch.map((s) => `# 절 ${s.idx}: ${s.title}\n(다룰 내용: ${s.brief.slice(0, 300)})\n${s.content}`).join("\n\n")}` }],
      });
      bad = r.data.problems;
    }
    if ((await alive(db, task.id, session)) === "gone") return null;
    for (const s of batch) {
      const mine = bad.filter((b) => Number(b.section.match(/\d+/)?.[0]) === s.idx).map((b) => `- ${b.issue}`);
      await db.query(`UPDATE doc_sections SET status = $2, feedback = $3 WHERE id = $1`, [s.id, mine.length ? "revise" : "ok", mine.join("\n") || null]);
    }
    await note(db, tenantId, session, tx("검수 {0}/{1}: 고칠 곳 {2}개", [secs.length - todo.length + batch.length, secs.length, batch.filter((s) => bad.some((b) => Number(b.section.match(/\d+/)?.[0]) === s.idx)).length]));
    if (todo.length > batch.length) return null;
  }
  const flagged = (await sections(db, task.id)).filter((s) => s.status === "revise");
  const asks = secs.reduce((a, s) => a + [...s.content.matchAll(ASK_RE)].length, 0);
  const tail = asks ? tx(" 대표님이 채워 주실 곳이 {0}군데 있어요 (문서 맨 뒤에 모아 뒀어요).", [asks]) : "";
  if (!flagged.length) return { verdict: "pass", summary: tx("절 {0}개를 모두 확인했어요.", [secs.length]) + tail, issues: [] };
  // 한 번 고친 뒤에도 남은 의견은 멈추지 않고 대표에게 그대로 알린다 (200장을 통째로 실패로 만들지 않는다)
  if (task.round_trips >= 1) {
    await db.query(`UPDATE doc_sections SET status = 'ok' WHERE task_id = $1 AND status = 'revise'`, [task.id]);
    return { verdict: "pass", summary: tx("고친 뒤에도 절 {0}개에 의견이 남았어요: {1}", [flagged.length, flagged.slice(0, 3).map((s) => `${bareTitle(s.title)} (${(s.feedback ?? "").replace(/^- /, "").slice(0, 60)})`).join(", ")]) + tail, issues: [] };
  }
  return { verdict: "revise", summary: tx("절 {0}개를 고쳐야 해요.", [flagged.length]), issues: flagged.slice(0, 12).map((s) => `${bareTitle(s.title)}: ${(s.feedback ?? "").replace(/^- /, "").slice(0, 160)}`) };
}

/** 완료 보고에 붙일 한 줄 */
export async function docLine(db: PoolClient, task: TaskRow) {
  const d = (await db.query<{ content: string }>(`SELECT content FROM deliverables WHERE task_id = $1 ORDER BY version DESC LIMIT 1`, [task.id])).rows[0];
  const n = (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM doc_sections WHERE task_id = $1`, [task.id])).rows[0].n;
  return d && n ? tx(" 모두 {0}자, A4로 약 {1}장이에요.", [d.content.length.toLocaleString(), pagesOf(d.content)]) : "";
}

// ───────── 체험 모드 ─────────
function mockOutline(task: TaskRow, tpl: string, want: number): z.infer<typeof OutlineSchema> {
  const heads = tpl.split("\n").filter((l) => /^#{1,2}\s/.test(l)).map((l) => l.replace(/^#+\s*/, "")).slice(1, 16);
  const names = heads.length > 2 ? heads : [tx("개요"), tx("현황과 문제"), tx("목표와 범위"), tx("추진 방법"), tx("세부 실행 계획"), tx("일정"), tx("조직과 역할"), tx("예산"), tx("위험 관리"), tx("기대 효과"), tx("품질 관리"), tx("운영과 유지"), tx("부록")].slice(0, want);
  return { title: task.title, facts: [], chapters: names.map((n) => ({ title: n, points: tx("{0} 자세히 써요", [josa(n, "을/를")]), pages: Math.max(1, task.pages / names.length) })) };
}
function mockSection(doc: DocMeta, s: SecRow) {
  const line = tx("체험 모드 예시 문장이에요. AI를 연결하면 {0} 내용을 참고 파일에 맞춰 실제로 써요.", [`"${bareTitle(s.title)}"`]);
  const fix = s.feedback ? `\n\n${tx("반영한 의견: {0}", [s.feedback])}` : "";
  const rows = `| ${tx("항목")} | ${tx("내용")} |\n|---|---|\n| ${tx("문서")} | ${doc.title ?? ""} |\n| ${tx("절")} | ${s.title} |`;
  const n = Math.max(2, Math.floor(s.target_chars / (line.length + 14)));
  return `${rows}${fix}\n\n${Array.from({ length: n }, (_, i) => `(${s.idx}-${i + 1}) ${line}`).join(" ")}`;
}

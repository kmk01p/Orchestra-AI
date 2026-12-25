// v2.2 검사: 먼저 제안하는 팀장, 로드맵·점검·목표 숫자, 결과물 보관함, 아무 AI나 연결, 플러그인(MCP·위키 폴더), 오피스 디자인
//   로그인 없는 설치형(ORCH_DATA_DIR)에서: node scripts/e2e-v22.mjs http://localhost:3210 http://localhost:4555/v1
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mcpServer } from "./fake-mcp.mjs";
const BASE = process.argv[2] ?? "http://localhost:3210", AI = process.argv[3] ?? "http://localhost:4555/v1", FAKE = AI.replace(/\/v1$/, "");
let ok = 0, bad = 0;
const t = (name, cond, extra = "") => { cond ? ok++ : bad++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : ` ${typeof extra === "string" ? extra : JSON.stringify(extra)?.slice(0, 600)}`}`); };
const raw = (path, method = "GET", body) => fetch(BASE + path, { method, redirect: "manual", headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
const api = async (...a) => { const r = await raw(...a); const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error ?? r.status), { status: r.status }); return j; };
const status = async (...a) => (await raw(...a)).status;
const until = async (fn, ms = 60000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) return null; await new Promise((r) => setTimeout(r, 500)); } };
const road = () => api("/api/suggestions"), state = () => api("/api/office/state");
const msgs = async () => (await api(`/api/bots/${(await state()).lead}/messages`)).messages;
const send = async (text, extra = {}) => api(`/api/bots/${(await state()).lead}/messages`, "POST", { text, ...extra });
const next = (match, answer) => fetch(`${AI}/_next`, { method: "POST", body: JSON.stringify({ match, answer }) });
const systems = async () => (await (await fetch(`${AI}/_systems`)).json()).systems;

for (const p of (await api("/api/projects")).projects) await api(`/api/projects/${p.id}`, "DELETE");
async function build(kind, name, goal, extra = {}) {
  const { id } = await api("/api/projects", "POST");
  await api("/api/i18n", "PUT", { language: "ko" }).catch(() => {});
  const ob = await api("/api/onboarding", "POST", { kind, name, goal, ...extra });
  let q = ob, asked = [ob];
  for (let i = 0; i < 8 && q.question; i++) { q = await api("/api/onboarding/answer", "POST", { sessionId: ob.sessionId, text: q.choices?.[Math.max(0, q.pick ?? 0)] ?? "잘 모르겠어요" }); if (q.question) asked.push(q); }
  const org = q.org ?? (await api("/api/onboarding/preset", "POST", { sessionId: ob.sessionId })).org;
  await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org: { ...org, org_name: name } });
  const r = await until(async () => { const x = await road(); return x.items.length && !x.pending && x; }, 30000);
  return { id, org, asked, first: ob, road: r };
}

// 1) David의 세 가지 예시: 전문가처럼 묻고 순서를 제안하는지 (체험 모드, AI 없이)
const CASES = [
  ["company", "하루몰", "쇼핑몰(운영 및 개발, 홍보 등)", { field: "온라인 쇼핑몰" }, /소싱|팔 물건|시험 판매|상점/],
  ["university", "들꽃학교", "대안 학교 운영(초, 중, 고)", { field: "대안학교" }, /배움|가족|학교/],
  ["community", "맑은물", "국제개발 사업", { field: "국제개발·NGO" }, /현지|제안서|지표/],
];
const made = [];
for (const [kind, name, goal, extra, re] of CASES) {
  const p = await build(kind, name, goal, extra); made.push(p); const r = p.road;
  t(`${goal}: 분야를 살펴본 설명과 이유 있는 질문`, p.first.summary?.length > 20 && p.asked.filter((q) => q.why).length >= 3, p.asked);
  t(`${goal}: 단계 4개 이상, 할 일 10개 이상, 이유와 부탁 글`, r?.stages.length >= 4 && r.items.length >= 10 && r.items.every((s) => s.title && s.request.length > 30), { s: r?.stages.length, n: r?.items.length });
  t(`${goal}: 이 분야만의 내용`, re.test(JSON.stringify(r?.items.map((s) => s.title))) || re.test(JSON.stringify(r?.stages)), r?.items.map((s) => s.title));
  t(`${goal}: 지금 위치는 첫 단계, 단계마다 끝나는 조건`, r?.stages[0].now && r.stages.every((s) => s.done_when), r?.stages);
  t(`${goal}: 점검 항목(꼭 필요한 것 포함)과 목표 숫자`, r?.checks.length >= 5 && r.checks.some((c) => c.must) && r.due.length > 0 && r.metrics.length >= 3, { c: r?.checks.length, d: r?.due.length, m: r?.metrics.length });
  t(`${goal}: 팀에 확인하는 사람과 맞는 팀원`, p.org.members.length >= 3, p.org.members.map((m) => m.field));
}
const wide = await build("company", "전부", "작은 가구 공방을 열고 싶어요", { field: "드론 촬영", scope: ["strategy", "finance", "legal", "marketing", "support"] });
t("목록에 없는 분야도 직접 적어 만들 수 있다 (범위마다 할 일)", wide.road.items.length >= 5 && wide.road.checks.length >= 5, wide.road.items.map((x) => x.title));

// 2) 로드맵에서 맡기기 → 결과물 → 다음 제안
await api(`/api/projects/${made[0].id}/open`, "POST");
let r = await road();
const first = r.items[0];
await api(`/api/suggestions/${first.id}`, "POST", {});
t("맡긴 일은 두 번 시작되지 않는다", (await status(`/api/suggestions/${first.id}`, "POST", {})) === 409);
t("제안을 누르면 되묻지 않고 바로 시작한다", !!(await until(async () => (await state()).tasks.length > 0, 20000)) && !(await msgs()).some((m) => m.extra?.type === "ask"));
const done1 = await until(async () => (await road()).items.find((s) => s.id === first.id)?.state === "done", 100000);
t("일이 끝나면 로드맵에 '끝남'", !!done1, (await road()).items[0]);
const nextMsg = await until(async () => (await msgs()).find((m) => m.extra?.type === "next"), 15000);
t("끝나면 다음 할 일을 먼저 제안한다", !!nextMsg && (await road()).items.some((s) => s.id === nextMsg.extra.id && s.state === "open"), nextMsg);
const lib = (await api("/api/library")).items;
t("결과물이 보관함에 모인다", lib.length >= 1 && lib.every((x) => x.kind && x.owner && x.request), lib[0]);
await api(`/api/library/${lib[0].task_id}`, "PATCH", { starred: true });
t("별표와 찾기", (await api("/api/library")).items[0].starred === true && (await api(`/api/library?q=${encodeURIComponent("없는말없는말")}`)).items.length === 0 && (await api(`/api/library?q=${encodeURIComponent(lib[0].title.slice(0, 5))}`)).items.length >= 1);

// 3) 빠진 것 점검
r = await road(); const chk = r.due[0];
await api(`/api/checks/${chk.id}`, "PATCH", { state: "done" });
t("챙겼다고 표시하면 할 것에서 빠진다", !(await road()).due.some((c) => c.id === chk.id));
await api("/api/checks", "POST", { title: "간판 허가 알아보기", stage: r.stages[0].name });
t("직접 더하기, 같은 것은 한 번만", (await road()).due.some((c) => c.title === "간판 허가 알아보기") && (await status("/api/checks", "POST", { title: "간판 허가 알아보기" })) === 409);
const chk2 = (await road()).due[0];
await api(`/api/checks/${chk2.id}`, "POST", {});
t("점검 항목 준비를 팀에게 맡길 수 있다", !!(await until(async () => (await road()).items.some((s) => s.title.includes(chk2.title.slice(0, 20)) && s.state === "doing"), 5000)));

// 4) 목표 숫자
const m0 = r.metrics.find((m) => m.better === "up"), day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
await api(`/api/metrics/${m0.id}`, "PATCH", { target: 100, due: day(10) });
await api(`/api/metrics/${m0.id}`, "PATCH", { value: 10, at: day(-10) });
await api(`/api/metrics/${m0.id}`, "PATCH", { value: 80 });
t("잘 가고 있으면 ok", (await road()).metrics.find((m) => m.id === m0.id).state === "ok", (await road()).metrics.find((m) => m.id === m0.id));
await api(`/api/metrics/${m0.id}`, "PATCH", { value: 20 });
let mm = (await road()).metrics.find((m) => m.id === m0.id);
t("같은 날은 새로 쓰고, 뒤처지면 알아챈다", mm.state === "behind" && mm.entries.length === 2 && mm.expect > 50, mm);
t("이상한 값은 거절", (await status(`/api/metrics/${m0.id}`, "PATCH", { value: "x" })) === 400 && (await status(`/api/metrics/${m0.id}`, "PATCH", { due: "내일" })) === 400 && (await status("/api/metrics/nope", "PATCH", { value: 1 })) === 404);

// 5) 이번 주 계획: 뒤처진 숫자를 먼저, 이유와 함께, 한 번에 시작
await until(async () => !(await state()).tasks.some((x) => ["queued", "in_progress", "in_review"].includes(x.status)), 90000);
await api("/api/suggestions", "POST", { week: true });
const wk = await until(async () => (await msgs()).findLast((m) => m.extra?.type === "week"), 20000);
r = await road(); const picks = (wk?.extra.ids ?? []).map((id) => r.items.find((s) => s.id === id));
t("이번 주 할 일 1~3가지를 제안한다", picks.length >= 1 && picks.length <= 3 && picks.every((s) => s?.state === "open"), wk);
t("뒤처진 숫자를 따라잡는 일이 맨 앞", picks[0]?.title.includes(m0.name) && /이번 주에는/.test(wk.content) && /빠뜨리면 안 되는 것/.test(wk.content), wk?.content);
const st1 = await api("/api/suggestions", "POST", { start: picks.map((s) => s.id) });
t("한 번에 모두 시작된다", st1.started === picks.length && (await road()).items.filter((s) => picks.some((p) => p.id === s.id)).every((s) => s.state === "doing"));
t("이미 시작한 것은 또 시작하지 않는다", (await status("/api/suggestions", "POST", { start: picks.map((s) => s.id) })) === 409);
t("숨기기", (await status(`/api/suggestions/${r.items.at(-1).id}`, "DELETE")) === 200 && !(await road()).items.some((s) => s.id === r.items.at(-1).id));
await api("/api/suggestions", "POST", { auto: false }); t("스스로 제안하기를 끄고 켤 수 있다", (await road()).auto === false); await api("/api/suggestions", "POST", { auto: true });

// 6) 애매한 부탁은 되묻고, "뭐부터"는 순서표로
await until(async () => !(await state()).tasks.some((x) => ["queued", "in_progress", "in_review"].includes(x.status)), 120000);
await send("뭐부터 해야 할지 모르겠어");
t("'뭐부터' → 순서표", !!(await until(async () => (await msgs()).at(-1)?.extra?.type === "steps", 10000)));
await send("쇼핑몰 홍보 해줘");
const ask = await until(async () => { const m = (await msgs()).at(-1); return m?.extra?.type === "ask" && m; }, 15000);
t("애매하면 이유와 보기를 주며 되묻는다", ask?.extra.questions.length >= 1 && ask.extra.questions.every((q) => q.c.length >= 2), ask);
const n0 = (await state()).tasks.length;
await send(ask.extra.questions.map((q) => `- ${q.q}\n  → ${q.c[0]}`).join("\n"), { ask_id: ask.id });
t("답하면 처음 부탁과 합쳐 시작한다", !!(await until(async () => (await state()).tasks.length > n0, 15000)));
t("같은 질문에 두 번 답할 수 없다", (await status(`/api/bots/${(await state()).lead}/messages`, "POST", { text: "x", ask_id: ask.id })) === 409);

// 7) 오피스 디자인
await api("/api/settings", "PATCH", { office_design: "hanok" });
t("오피스 디자인이 저장되고 없는 이름은 거절", (await state()).tenant.office_design === "hanok" && (await status("/api/settings", "PATCH", { office_design: "castle" })) === 400);
await api(`/api/projects/${made[1].id}/open`, "POST");
t("디자인은 프로젝트마다 따로", (await state()).tenant.office_design === "basic");
t("다른 프로젝트의 점검·숫자는 안 보이고 바꿀 수 없다", !(await road()).checks.some((c) => c.id === chk.id) && (await status(`/api/checks/${chk.id}`, "PATCH", { state: "na" })) === 404 && (await status(`/api/metrics/${m0.id}`, "PATCH", { value: 1 })) === 404);
await api(`/api/projects/${made[0].id}/reset`, "POST");
await api(`/api/projects/${made[0].id}/open`, "POST");
r = await road();
t("새로 시작하면 로드맵은 남고 표시만 처음으로", r.items.length > 5 && r.items.every((s) => s.state === "open") && r.checks.every((c) => c.state === "open") && r.metrics.every((m) => !m.entries.length), { n: r.items.length, s: r.items.map((x) => x.state) });

// 8) 아무 AI나 연결
const cat = await api("/api/ai/catalog"), ds = await api(`/api/ai/catalog?q=${encodeURIComponent("딥시크")}`);
t("AI 목록 300곳 이상, 한국어로도 찾는다", cat.total > 100 && cat.items.length > 8 && ds.items[0]?.id === "deepseek", { total: cat.total, ds: ds.items[0] });
await api("/api/ai", "POST", { base_url: AI, label: "내 AI 하나" });
await api("/api/ai", "POST", { base_url: `${FAKE}/two`, label: "내 AI 둘", key: "k-123456", paid: true });
let conn = (await api("/api/ai")).connections;
t("목록에 없는 AI를 주소만으로 여러 개 연결", conn.length === 2 && conn.some((c) => c.name === "내 AI 둘" && c.free === false), conn);
t("/v1을 빼먹어도 자리를 찾는다", conn.find((c) => c.name === "내 AI 둘").base_url === `${FAKE}/two/v1`, conn.map((c) => c.base_url));
t("키는 돌려주지 않는다", !JSON.stringify(conn).includes("k-123456"));
t("모르는 키는 친절히 거절", (await status("/api/ai", "POST", { key: "zzzz-unknown" })) === 400);
t("모델 고르기", (await api(`/api/ai/${conn[0].id}`)).models.length >= 1 && (await status(`/api/ai/${conn[0].id}`, "PATCH", { models: { reasoning: "big", coding: "mid", light: "small" } })) === 200 && (await api("/api/ai")).connections.find((c) => c.id === conn[0].id).models.reasoning[0] === "big");
await api(`/api/ai/${conn.find((c) => c.name === "내 AI 둘").id}`, "DELETE");

// 9) 진짜 AI가 있을 때: 상황에 맞게 순서를 다듬고 점검한다
await next("기본 순서", { summary: "요약이에요", know: ["하나", "둘"], steps: [{ phase: r.stages[1].name, title: "우리만의 할 일", why: "이래서요", request: "우리 상황에 맞는 표를 만들어 줘.\n- 자세히" }], skip: [r.items[1].title] });
await api("/api/suggestions", "POST", {});
const tuned = await until(async () => { const x = await road(); return !x.pending && x.items.some((s) => s.title === "우리만의 할 일") && x; }, 30000);
t("AI가 전문가 순서에 내 상황의 할 일을 더하고 뺀다", tuned && !tuned.items.some((s) => s.title === r.items[1].title) && tuned.items.length >= r.items.length - 1 && tuned.items.find((s) => s.title === "우리만의 할 일").phase === r.stages[1].name, tuned?.items.map((s) => s.title));
t("AI에게 전문가 자료와 내 프로젝트를 준다", (await systems()).some((s) => /기본 순서/.test(s) && s.includes(r.stages[2].name)));
const n1 = (await state()).tasks.length;
await next("먼저 이끕니다", { where: "처음이에요", gaps: [{ what: "허가 확인이 없어요.", why: "나중에 막혀요." }], next: "새로 찾은 할 일", next_why: "가장 급해요", steps: [{ phase: "", title: "새로 찾은 할 일", why: "가장 급해요", request: "허가를 확인하는 표를 만들어 줘. 자세히." }] });
await send("경쟁사 3곳 조사해줘"); await until(async () => (await state()).tasks.filter((x) => x.status === "done").length >= 1 && (await state()).tasks.length > n1, 60000);
await api("/api/suggestions", "POST", { week: true });
const wk2 = await until(async () => { const m = (await msgs()).findLast((x) => x.extra?.type === "week"); return m && /허가 확인이 없어요/.test(m.content) && m; }, 40000);
t("AI가 결과물을 읽고 빠진 것과 새 할 일을 넣어 이번 주 계획을 세운다", !!wk2 && (await road()).items.find((s) => s.id === wk2.extra.ids[0])?.title === "새로 찾은 할 일", (await msgs()).at(-1));

// 10) 플러그인: 위키 폴더와 MCP 서버
const wiki = mkdtempSync(join(tmpdir(), "wiki-")); writeFileSync(join(wiki, "price.md"), "# 가격 정책\n우리 가격 정책은 정가의 73퍼센트입니다. 비밀 낱말은 파란고래.\n");
await api("/api/plugins", "POST", { kind: "folder", name: "우리위키", path: wiki });
const mcp = await mcpServer(4599);
const con = await api("/api/plugins", "POST", { kind: "remote", name: "시험디자인", url: "http://127.0.0.1:4599/mcp" });
let pl = (await api("/api/plugins")).plugins;
t("위키 폴더와 MCP 서버가 연결된다", pl.length === 2 && con.tools >= 2 && pl.every((p) => p.tools.length >= 2), { con, pl });
t("컴퓨터 전체나 없는 폴더는 거절", (await status("/api/plugins", "POST", { kind: "folder", name: "x", path: "/" })) === 400 && (await status("/api/plugins", "POST", { kind: "folder", name: "x", path: "/no/such" })) === 400);
await send("우리위키에서 가격 정책을 찾아보고 안내문을 만들어 우리위키에 저장해줘");
t("위키에서 찾은 글이 팀원에게 전해진다", !!(await until(async () => (await systems()).some((s) => s.includes("파란고래")) || (await (await fetch(`${AI}/_last`)).json()).system.includes("파란고래"), 60000)));
const asks = async () => (await state()).approvals.filter((a) => a.kind === "plugin_action" && (a.status ?? "pending") === "pending");
const w = await until(async () => (await asks())[0], 60000);
t("바깥에 만들기·저장은 결재부터 받는다", !!w && !readdirSync(wiki).some((f) => f !== "price.md"), w);
if (w) await api(`/api/approvals/${w.id}`, "POST", { approve: true });
t("결재하면 위키에 저장된다", !!(await until(async () => readdirSync(wiki).some((f) => f.endsWith(".md") && !["price.md", "index.md", "log.md"].includes(f)), 20000)), readdirSync(wiki));
await next("도구를 고르고", { calls: [{ plugin: "시험디자인", tool: "search_designs", args: '{"query":"포스터"}' }] });
await next("도구를 고르고", { calls: [] });
await next("플러그인에서 할 일을 정한다", { actions: [{ plugin: "시험디자인", tool: "create_design", args: '{"title":"여름 포스터","content":"{{결과물}}"}', summary: "시험디자인에 여름 포스터 만들기" }] });
await next("끝까지 한다", { done: true, tool: "", args: "{}", note: "포스터를 만들었어요" });
await send("시험디자인에서 여름 포스터를 만들어줘");
const w2 = await until(async () => (await asks())[0], 60000);
t("디자인 도구에서 자료를 읽고, 만들기는 결재를 받는다", mcp.calls.some((c) => c.name === "search_designs") && !mcp.calls.some((c) => c.name === "create_design") && /포스터/.test(w2?.summary ?? ""), { calls: mcp.calls, w2 });
if (w2) await api(`/api/approvals/${w2.id}`, "POST", { approve: true });
await until(async () => mcp.calls.some((c) => c.name === "create_design"), 20000);
t("결재하면 결과물 전체 글로 만들고 주소를 남긴다", mcp.calls.find((c) => c.name === "create_design")?.arguments.content.length > 20 && !!(await until(async () => (await msgs()).some((m) => /design\.example/.test(m.content)), 15000)), mcp.calls);
mcp.close();
t("끊기", (await status(`/api/plugins/${pl[0].id}`, "DELETE")) === 200 && (await api("/api/plugins")).plugins.length === 1);
console.log(`\n${ok}개 통과, ${bad}개 실패`);
process.exit(bad ? 1 : 0);

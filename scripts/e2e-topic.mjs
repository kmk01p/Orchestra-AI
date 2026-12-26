// 답글로 이어 가는 주제 검사: 답글 저장, 그 주제의 말만 AI에게 주기, 결과물 이어받기, 보고가 주제로 돌아오기, 질문 카드
//   node scripts/fake-ai.mjs 4555 · 앱은 새 자료 폴더와 ORCH_DEFAULT_LANG=ko ALLOW_PRIVATE_AI_URLS=1 로 켠다
const BASE = process.argv[2] ?? "http://localhost:3240", AI = process.argv[3] ?? "http://localhost:4555/v1";
let ok = 0, bad = 0;
const t = (name, cond, extra = "") => { cond ? ok++ : bad++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : ` ${extra}`}`); };
const raw = (path, method = "GET", body) => fetch(BASE + path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
const api = async (...a) => { const r = await raw(...a), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${a[0]} ${r.status} ${JSON.stringify(j)}`); return j; };
const until = async (fn, ms = 90000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) return null; await new Promise((r) => setTimeout(r, 500)); } };
const next = (x) => fetch(`${AI}/_next`, { method: "POST", body: JSON.stringify(x) });
const systems = async () => (await (await fetch(`${AI}/_systems`)).json()).systems;
const state = () => api("/api/office/state");

await api("/api/projects", "POST");
const ob = await api("/api/onboarding", "POST", { kind: "university", name: "답글 학교", goal: "온라인 코딩 학교" });
const { org } = await api("/api/onboarding/preset", "POST", { sessionId: ob.sessionId });
await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org });
await until(async () => (await state()).bots.every((b) => b.activity !== "arriving"), 30000);
await api("/api/ai", "POST", { provider: "custom", base_url: AI, key: "", model: "fake-small" });
const lead = (await state()).bots.find((b) => b.role === "lead"), path = `/api/bots/${lead.id}/messages`;
const all = async () => (await api(path)).messages;
const triage = (x) => ({ action: "answer", reply: "", project: "일반", due: "", start: "", repeat: null, steps: [], questions: [], based_on: [], remember: [], ...x });
const step = (title) => ({ member: "", title, brief: title, tier: "light", approval_kind: "none", approval_summary: "", pages: 0, together: false });
const send = async (text, more = {}) => { const top = Math.max(0, ...(await all()).map((m) => m.id)); await api(path, "POST", { text, ...more }); return { top, mine: (await all()).find((m) => m.id > top && m.author === "user") }; };
const answer = (top, re) => until(async () => (await all()).find((m) => m.id > top && m.author === "bot" && re.test(m.content)));
const M = "내 팀원:";

await next({ match: M, answer: triage({ reply: "사과는 빨강이에요" }) });
const a = await send("사과 색깔 알려줘"), apple = await answer(a.top, /사과는 빨강/);
await next({ match: M, answer: triage({ reply: "바다는 파랑이에요" }) });
const s = await send("바다 색깔 알려줘"), sea = await answer(s.top, /바다는 파랑/);
t("큰 대화의 말에는 주제가 없다", apple?.topic === null && sea?.topic === null, JSON.stringify([apple, sea]));

await next({ match: M, answer: triage({ reply: "더 진한 빨강이요" }) });
const r1 = await send("그거 더 진하게는?", { reply_to: apple.id }), b1 = await answer(r1.top, /더 진한/);
t("답글과 팀장의 답이 같은 주제에 남는다", r1.mine?.topic === apple.id && b1?.topic === apple.id, JSON.stringify([r1.mine, b1]));
const sys = (await systems()).findLast((x) => x.includes("답글로 이어 가는 주제"));
t("AI에게 어느 말에 단 답글인지 알려 준다", !!sys?.split("## 답글로 이어 가는 주제")[1].includes("사과는 빨강"), String(sys).slice(-300));
await next({ match: M, answer: triage({ reply: "네 계속해요" }) });
const r2 = await send("좋아 보여, 이유는?", { reply_to: b1.id }), b2 = await answer(r2.top, /네 계속/);
t("답글에 단 답글도 같은 주제로 이어진다", r2.mine?.topic === apple.id && b2?.topic === apple.id);

await next({ match: M, answer: triage({ action: "delegate", reply: "사과 글 맡길게요", steps: [step("사과 소개 글")] }) });
const r3 = await send("이걸로 소개 글 써줘", { reply_to: apple.id }), b3 = await answer(r3.top, /맡길게요/);
const done = await until(async () => { const x = (await state()).tasks.find((y) => y.id === b3.task_id); return x?.status === "done" && x; });
const rep = await until(async () => (await all()).find((m) => m.id > b3.id && m.author === "bot" && m.task_id));
t("답글로 맡긴 일이 끝나면 보고도 그 주제로 온다", !!done && rep?.topic === apple.id, JSON.stringify(rep));
await next({ match: M, answer: triage({ action: "delegate", reply: "이어서 맡길게요", steps: [step("짧은 글")] }) });
const r4 = await send("짧게 만들어줘", { reply_to: rep.id }), b4 = await answer(r4.top, /이어서 맡길/);
const got = await until(async () => (await (await fetch(`${AI}/_users`)).json()).users.find((u) => u.includes("짧은 글") && u.includes("사과 소개 글")), 30000);
t("이어서 부탁하면 그 주제의 결과물을 팀원이 이어받는다", /가짜 AI 결과물/.test(got ?? ""), String(got).slice(0, 500));

const q = { q: "누구에게 보여 주나요?", options: ["학생", "부모"] };
await next({ match: M, answer: triage({ action: "ask", reply: "여쭤볼게요", questions: [q] }) });
const r5 = await send("발표 자료 만들어 볼까", { reply_to: sea.id }), b5 = await answer(r5.top, /여쭤볼게요/);
t("주제 안에서 되물은 질문도 그 주제에 남는다", b5?.topic === sea.id && b5?.extra?.type === "ask", JSON.stringify(b5));
await next({ match: M, answer: triage({ reply: "사과 얘기 답" }) });
const r6 = await send("사과는 어때?", { reply_to: apple.id }); await answer(r6.top, /사과 얘기/);
await next({ match: M, answer: triage({ reply: "발표 답" }) });
const r7 = await send("학생이요", { reply_to: sea.id, ask_id: b5.id }), b7 = await answer(r7.top, /발표 답/);
t("다른 주제로 답글을 써도 질문은 그대로 답할 수 있다", r7.mine?.topic === sea.id && b7?.topic === sea.id);
t("같은 질문에 두 번 답하면 막는다", (await raw(path, "POST", { text: "부모요", ask_id: b5.id })).status >= 400);
t("없는 말에는 답글을 달 수 없다", (await raw(path, "POST", { text: "?", reply_to: 99999999 })).status === 404);
await next({ match: M, answer: triage({ reply: "큰 대화 답" }) });
const r8 = await send("새 이야기"), b8 = await answer(r8.top, /큰 대화 답/);
t("답글이 아니면 그대로 큰 대화에 남는다", r8.mine?.topic === null && b8?.topic === null);
console.log(`답글 검사: ${ok}개 통과, ${bad}개 실패`);
process.exit(bad ? 1 : 0);

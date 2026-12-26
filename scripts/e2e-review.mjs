// 검수 규칙 검사 (v2.3.1): 지시서에 없는 요구로 되돌리지 않기, 계산 다시 하기, 멈춘 이유 알리기, 보내기는 결재받기, 위키백과로 시장 조사하지 않기
//   node scripts/fake-ai.mjs 4555 · 앱은 새 자료 폴더(ORCH_DATA_DIR)와 ORCH_DEFAULT_LANG=ko ALLOW_PRIVATE_AI_URLS=1 로 켠다
//   node scripts/e2e-review.mjs http://localhost:3240 http://localhost:4555/v1
const BASE = process.argv[2] ?? "http://localhost:3240", AI = process.argv[3] ?? "http://localhost:4555/v1";
let ok = 0, bad = 0;
const t = (name, cond, extra = "") => { cond ? ok++ : bad++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : ` ${extra}`}`); };
const api = async (path, method = "GET", body) => { const r = await fetch(BASE + path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${path} ${r.status} ${j.error}`); return j; };
const until = async (fn, ms = 90000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) return null; await new Promise((r) => setTimeout(r, 700)); } };
const next = (x) => fetch(`${AI}/_next`, { method: "POST", body: JSON.stringify(x) });
const state = () => api("/api/office/state");

await api("/api/projects", "POST");
const ob = await api("/api/onboarding", "POST", { kind: "university", name: "검수 학교", goal: "온라인 코딩 학교" });
const { org } = await api("/api/onboarding/preset", "POST", { sessionId: ob.sessionId });
await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org });
await until(async () => (await state()).bots.every((b) => b.activity !== "arriving"), 30000);
await api("/api/ai", "POST", { provider: "custom", base_url: AI, key: "", model: "fake-small" });
const maker = (await state()).bots.find((b) => b.role === "member" && !/채점|검수|평가/.test(b.field)).id;
const add = async (title, brief) => (await api("/api/tasks", "POST", { title, brief, ownerId: maker, start: true })).id;
const end = (id, want) => until(async () => { const x = (await state()).tasks.find((y) => y.id === id); return x && want.includes(x.status) && x; });
const step = async (id) => (await api(`/api/tasks/${id}`)).steps.find((s) => s.id === id);
const review = (title, issues, summary = "검수했어요") => next({ match: "독립 검수자", answer: { summary, issues } });

// 1) 지시서에 없는 것을 요구하면 되돌리지 않고 의견으로 남긴다
await review("맵", [{ kind: "missing", quote: "법적 동의서 최종 서명 여부", fix: "동의서 서명 상태를 넣어 주세요" }]);
let id = await add("커리큘럼 맵", "4주간 주제와 목표를 표로 정리");
let x = await end(id, ["done", "failed"]);
let s = await step(id);
t("지시서에 없는 요구로는 되돌리지 않는다", x?.status === "done" && s.round_trips === 0, JSON.stringify(s));
t("그 의견은 숨기지 않고 남긴다", /참고 의견: .*동의서/.test(s.review_note), s.review_note);

// 2) 지시서가 요구한 것이 빠지면 한 번 고치고 끝난다
await review("표", [{ kind: "missing", quote: "주제와 목표를 표로", fix: "표를 넣어 주세요" }]);
id = await add("주제 표", "4주간 주제와 목표를 표로 정리");
x = await end(id, ["done", "failed"]); s = await step(id);
t("지시서가 요구한 것이 빠지면 고치게 한다", x?.status === "done" && s.round_trips === 1, JSON.stringify(s));

// 3) 계산이 틀리면 검수자가 통과시켜도 고치고, 끝까지 틀리면 이유를 말하고 멈춘다
for (let i = 0; i < 4; i++) { await next({ match: "실무 워커", text: "# 수강료\n순이익: 4,500,000 - 3,150,000 - 1,350,000 = 2,000,000" }); await review("돈", []); }
id = await add("수강료 계산", "수강료 모델을 계산");
x = await end(id, ["done", "failed"]); s = await step(id);
t("틀린 계산은 통과하지 못한다 (고치기 3번 뒤 멈춤)", x?.status === "failed" && s.round_trips === 3, JSON.stringify(s));
const lead = (await state()).bots.find((b) => b.role === "lead").id;
const said = (await api(`/api/bots/${lead}/messages`)).messages.map((m) => m.content).join("\n");
t("멈출 때 무엇이 틀렸고 맞는 답이 무엇인지 알려 준다", /마지막까지 남은 문제:[\s\S]*답은 0인데 2,000,000/.test(said), said.slice(-400));

// 4) 다시 하기로 살아난다
await next({ match: "실무 워커", text: "# 수강료\n순이익: 4,500,000 - 3,150,000 - 1,350,000 = 0" });
await api(`/api/tasks/${id}`, "PATCH", { action: "retry" });
x = await end(id, ["done"]);
t("[다시 하기]를 누르면 바른 계산으로 끝난다", x?.status === "done");

// 5) 바깥으로 보내는 일은 초안이 통과한 뒤 결재를 받는다
id = await add("환영 이메일", "회원에게 커리큘럼을 설명하는 이메일을 보내");
x = await end(id, ["awaiting_approval", "done", "failed"]);
const ap = (await state()).approvals?.find((a) => a.task_id === id) ?? (await api("/api/approvals")).approvals?.find((a) => a.task_id === id);
t("이메일을 보내는 일은 대표 결재를 기다린다", x?.status === "awaiting_approval", x?.status);
t("결재 종류는 외부 발송", ap?.kind === "external_email", JSON.stringify(ap));

// 6) 위키백과뿐이면 가격·후기를 찾는 척하지 않는다
id = await add("코스 비교", "비슷한 코스의 가격과 후기를 조사");
await end(id, ["done", "failed"]);
const { history } = await api(`/api/tasks/${id}`), { systems } = await (await fetch(`${AI}/_systems`)).json();
t("위키백과로는 찾을 수 없다고 알린다", history.some((h) => /위키백과뿐/.test(h.text)) && !history.some((h) => /사이트 읽음/.test(h.text)), JSON.stringify(history.map((h) => h.text)));
t("팀원에게 지어내지 말라고 한다", systems.some((y) => /링크, 확인한 날짜를 지어내지 않는다/.test(y)));
console.log(`\n${ok} 통과, ${bad} 실패`);
process.exit(bad ? 1 : 0);

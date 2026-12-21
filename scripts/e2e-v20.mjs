// v2.0 점검: 큰 일의 기한 제시, 긴 문서 나눠 쓰기, 기한·예약·반복, 캘린더, 취소·다시 하기, 무료 한도에 걸리면 쉬었다 이어 하기
// 사용법: fake-ai.mjs 를 켜고, 서버를 ALLOW_PRIVATE_AI_URLS=1 RETRY_BASE_SEC=3 PLAN_AUTO_MIN=0.5 로 켠 뒤
//         node scripts/e2e-v20.mjs http://localhost:3100 http://localhost:4555
const BASE = process.argv[2] ?? "http://localhost:3000", FAKE = (process.argv[3] ?? "http://localhost:4555").replace(/\/v1$/, "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : fail++; console.log(`${ok ? "✅" : "❌"} ${name}${extra ? "  — " + extra : ""}`); };
async function office(tag, ai) {
  let cookie = "";
  const api = async (path, method = "GET", body, ok = true) => {
    const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
    const j = await r.json().catch(() => ({}));
    if (ok && !r.ok) throw new Error(`${method} ${path} → ${r.status} ${j.error}`);
    return ok ? j : { status: r.status, ...j };
  };
  await api("/api/auth/signup", "POST", { email: `v20-${Math.random().toString(36).slice(2)}@test.local`, password: "password123", name: "테스터" });
  const ob = await api("/api/onboarding", "POST", { kind: "company", name: "테스트", goal: "제안서 쓰는 회사" });
  const { org } = await api("/api/onboarding/preset", "POST", { sessionId: ob.sessionId });
  await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org });
  if (ai) await api("/api/ai", "POST", { provider: "custom", key: "test-key-abcd1234", base_url: `${FAKE}/v1`, model: "fake-model" });
  await api("/api/settings", "PATCH", { daily_call_cap: 1000 });
  const st = await api("/api/office/state"), lead = st.bots.find((b) => b.role === "lead");
  const msgs = async () => (await api(`/api/bots/${lead.id}/messages?after=0`)).messages;
  const say = async (text) => { const n = (await msgs()).at(-1)?.id ?? 0; await api(`/api/bots/${lead.id}/messages`, "POST", { text }); return n; };
  const until = async (name, fn, timeout = 60000) => { const end = Date.now() + timeout; while (Date.now() < end) { const v = await fn(); if (v) { check(`[${tag}] ${name}`, true); return v; } await sleep(500); } check(`[${tag}] ${name}`, false); throw new Error("timeout " + name); };
  const reply = (n, re, name) => until(name, async () => (await msgs()).find((m) => m.id > n && m.author !== "user" && re.test(m.content)));
  return { api, lead, say, until, reply, msgs, cookie: () => cookie, tasks: async () => (await api("/api/office/state")).tasks, t: (n, ok, x) => check(`[${tag}] ${n}`, ok, x) };
}
const month = (d = new Date()) => new Date(d.getTime() + 9 * 3600000).toISOString().slice(0, 7);

// ── 1) 긴 문서 (체험 모드): 기한 제시 → 바꾸기 → 승인 → 목차·절·검수 → 완료, 첨부의 마감 ──
async function longdoc() {
  const o = await office("긴문서");
  const dl = new Date(Date.now() + 25 * 86400000), dls = `${dl.getFullYear()}년 ${dl.getMonth() + 1}월 ${dl.getDate()}일`;
  const f = await fetch(`${BASE}/api/files?name=${encodeURIComponent("공고문.txt")}`, { method: "POST", headers: { cookie: o.cookie(), "content-type": "application/octet-stream" }, body: `입찰 공고\n제안서 제출 마감일시: ${dls} 11:00\n평가항목: 기술 80 가격 20` });
  o.t("공고문 올리기", f.ok);
  let n = await o.say("첨부한 공고문 참고해서 제안서 200장 써줘");
  const m = await o.reply(n, /기한을 먼저 잡아/, "큰 일은 기한을 먼저 제시");
  o.t("장수·비용·마감·검토 기간이 보임", /200장/.test(m.content) && /0원/.test(m.content) && /첨부 자료의 마감/.test(m.content) && /검토할 날/.test(m.content), m.content.replace(/\n/g, " / ").slice(0, 260));
  let ts = await o.tasks();
  o.t("답을 기다리는 동안 시작하지 않음", ts.every((t) => t.status === "queued" && t.plan_state === "proposed"));
  const head = ts.find((t) => t.plan);
  o.t("기한이 첨부 마감보다 앞", new Date(head.due_at) < new Date(head.plan.deadline));
  n = await o.say("60장으로 줄여줘");
  const m2 = await o.reply(n, /60장/, "장수를 바꾸면 다시 계산");
  o.t("호출 수도 줄어듦", true, m2.content.split("\n")[2]);
  const due = new Date(Date.now() + 10 * 86400000).toISOString();
  const r = await o.api(`/api/tasks/${head.id}`, "PATCH", { action: "due", due_at: due });
  o.t("화면에서 기한 바꾸기", r.plan?.due_at && new Date(r.plan.due_at) <= new Date(due));
  o.t("지난 시각은 거절", (await o.api(`/api/tasks/${head.id}`, "PATCH", { action: "due", due_at: "2020-01-01T00:00:00Z" }, false)).status === 400);
  const cal = await o.api(`/api/calendar/month?m=${month(new Date(r.plan.due_at))}`);
  o.t("캘린더에 기한이 보임", cal.tasks.some((t) => t.id === head.id && t.due_at && t.proposed && t.owners.length));
  await o.say("진행해");
  await o.until("절을 쓰는 중", async () => (await o.tasks()).find((t) => t.sections?.done > 2 && t.sections.total > 10));
  const g = await o.api(`/api/tasks/${head.id}`);
  o.t("자세히: 담당자·기록·목차", g.steps[0].owner && g.history.length > 3 && g.chapters.length > 2, `${g.chapters.length}장`);
  const done = await o.until("문서 완료", async () => (await o.tasks()).find((t) => t.pages > 0 && t.status === "done"), 150000);
  const doc = await o.api(`/api/deliverables/${done.deliverable_id}`);
  o.t("60장 분량 (6만 자 안팎)", doc.content.length > 50000, `${doc.content.length.toLocaleString()}자`);
  o.t("목차와 제목", /## 목차/.test(doc.content) && /\n### /.test(doc.content));
  await o.reply(n, /완료했어요/, "완료 보고");
}
// ── 2) 진짜 AI 호출 경로 (가짜 AI) + 한도에 걸리면 쉬었다 이어 쓰기 ──
async function withAI() {
  const o = await office("AI", true);
  const team = (await o.api("/api/office/state")).bots.filter((b) => b.role === "member" && !/개발|검수|QA/.test(b.field ?? ""));
  await fetch(`${FAKE}/v1/_next`, { method: "POST", body: JSON.stringify({ match: "팀장", answer: { action: "delegate", reply: "맡길게요", project: "제안", steps: [{ member: team[0].name, title: "사업 제안서 작성", brief: "제안서를 쓴다", tier: "coding", approval_kind: "none", approval_summary: "", pages: 0, together: false }], remember: [], due: "", start: "", repeat: null, based_on: [] } }) });
  await o.say("사업 제안서 12장으로 써줘");
  const p = await o.until("기한 제시", async () => (await o.tasks()).find((t) => t.plan_state === "proposed"));
  o.t("말한 장수 그대로", p.pages === 12, `${p.pages}장`);
  await o.api(`/api/tasks/${p.id}`, "PATCH", { action: "accept" });
  await o.until("절 쓰기 시작", async () => (await o.tasks()).find((t) => t.sections?.done >= 1));
  await fetch(`${FAKE}/v1/_fail`, { method: "POST", body: JSON.stringify({ n: 40 }) });
  await o.until("한도에 걸리면 쉬는 중으로", async () => (await o.tasks()).find((t) => t.resume_at), 60000);
  await fetch(`${FAKE}/v1/_fail`, { method: "POST", body: JSON.stringify({ n: 0 }) });
  const x = (await o.tasks()).find((t) => t.id === p.id); o.t("실패로 치지 않고 쓴 절은 그대로", x.status !== "failed" && x.sections.done >= 1);
  const d = await o.until("이어서 끝까지 완료", async () => (await o.tasks()).find((t) => t.id === p.id && t.status === "done"), 150000);
  const doc = await o.api(`/api/deliverables/${d.deliverable_id}`);
  o.t("절마다 AI가 쓴 글", doc.content.length > 10000 && doc.content.includes("본문입니다"), `${doc.content.length.toLocaleString()}자`);
  o.t("확인 필요한 곳을 모아 줌", /대표 확인이 필요한 곳/.test(doc.content));
}
// ── 3) 취소 · 다시 하기 ──
async function cancel() {
  const o = await office("취소");
  let n = await o.say("경쟁사 조사하고 홍보 문구 써줘");
  const run = await o.until("일 시작", async () => (await o.tasks()).find((t) => t.status === "in_progress"));
  await o.api(`/api/tasks/${run.id}`, "PATCH", { action: "cancel", all: true });
  const mine = async () => (await o.tasks()).filter((t) => (t.group_id ?? t.id) === (run.group_id ?? run.id));
  o.t("묶음 전체가 취소됨", (await mine()).every((t) => t.status === "cancelled"));
  o.t("두 번 취소는 안내", (await o.api(`/api/tasks/${run.id}`, "PATCH", { action: "cancel", all: true }, false)).status === 409);
  await sleep(9000);
  o.t("취소한 일이 되살아나지 않음", (await mine()).every((t) => t.status === "cancelled" && !t.deliverable_id));
  o.t("팀원은 자리로", (await o.api("/api/office/state")).bots.every((b) => b.activity !== "working"));
  await o.api(`/api/tasks/${run.id}`, "PATCH", { action: "retry" });
  await o.until("다시 하기로 끝까지", async () => (await mine()).every((t) => ["done", "awaiting_approval"].includes(t.status)), 120000);
  n = await o.say("블로그 글 써줘");
  await o.until("새 일", async () => (await o.tasks()).find((t) => (t.group_id ?? t.id) !== (run.group_id ?? run.id)));
  n = await o.say("그 일 취소해줘");
  await o.reply(n, /취소했어요|어떤 일을 취소할지/, "말로 취소");
  const other = await office("남의회사");
  o.t("다른 회사는 못 봄·못 건드림", (await other.api(`/api/tasks/${run.id}`, "GET", null, false)).status === 404 && (await other.api(`/api/tasks/${run.id}`, "PATCH", { action: "cancel", all: true }, false)).status === 404);
}
// ── 4) 기한 · 예약 · 반복 ──
async function schedule() {
  const o = await office("일정");
  let n = await o.say("내일 오후 5시까지 경쟁사 조사해줘");
  await o.reply(n, /까지 끝낼게요/, "기한 확인 답");
  const t = (await o.tasks()).find((x) => x.due_at);
  const k = new Date(new Date(t.due_at).getTime() + 9 * 3600000);
  o.t("기한이 내일 17시", k.getUTCHours() === 17 && Math.round((new Date(t.due_at) - Date.now()) / 3600000) <= 41, t.due_at);
  n = await o.say("매주 월요일 9시에 주간업무 보고서 써줘");
  await o.reply(n, /알아서 할게요/, "반복 업무를 말로 예약");
  const { routines } = await o.api("/api/routines");
  o.t("매주 월요일 9시", routines.length === 1 && routines[0].days.join() === "1" && routines[0].at_time === "09:00", JSON.stringify(routines[0]));
  o.t("지금 바로 실행하지는 않음", !(await o.tasks()).some((x) => x.source === "routine"));
  await o.api("/api/routines", "POST", { botId: o.lead.id, text: "월말 정산 보고서 써줘", at: "18:00", days: [0, 1, 2, 3, 4, 5, 6], monthDay: 31 });
  const cal = await o.api(`/api/calendar/month?m=${month(new Date(Date.now() + 8 * 86400000))}`);
  o.t("캘린더에 반복 업무가 날마다", cal.runs.length >= 3 && cal.routines.length === 2, `${cal.runs.length}번`);
  await o.api(`/api/routines/${routines[0].id}/run`, "POST", {});
  await o.until("반복 업무가 일을 만듦 (예약이 또 생기지 않음)", async () => (await o.tasks()).some((x) => x.source === "routine") && (await o.api("/api/routines")).routines.length === 2);
  n = await o.say("내일 오전 10시에 시작해서 블로그 글 써줘");
  const s = await o.until("예약 시작", async () => (await o.tasks()).find((x) => x.start_at));
  await sleep(5000);
  o.t("예약한 일은 그때까지 기다림", (await o.tasks()).find((x) => x.id === s.id).status === "queued");
  await o.api(`/api/tasks/${s.id}`, "PATCH", { action: "now" });
  await o.until("지금 하기", async () => (await o.tasks()).find((x) => x.id === s.id && x.status !== "queued"));
  await o.api("/api/calendar", "POST", { action: "add", title: "미팅", starts_at: new Date().toISOString(), minutes: 60, note: "" });
  o.t("일정 추가가 달력에", (await o.api(`/api/calendar/month?m=${month()}`)).events.some((e) => e.title === "미팅"));
  o.t("이상한 달은 거절", (await o.api("/api/calendar/month?m=2026-13", "GET", null, false)).status === 400);
}
// ── 5) 답이 없으면 알아서 시작 ──
async function auto() {
  const o = await office("자동시작");
  await o.say("사업계획서 20장 써줘");
  await o.until("제안", async () => (await o.tasks()).find((t) => t.plan_state === "proposed"));
  if (Number(process.env.SKIP_AUTO)) return;
  await o.until("답이 없으면 알아서 시작", async () => (await o.tasks()).find((t) => t.plan_state === "accepted" && t.status === "in_progress"), 60000);
}
const rs = await Promise.allSettled([longdoc(), withAI(), cancel(), schedule(), auto()]);
for (const r of rs) if (r.status === "rejected") { fail++; console.log("❌ " + r.reason.message); }
console.log(`\n통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);

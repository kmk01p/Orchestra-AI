// 무료 AI 연결 점검: 가짜 OpenAI 호환 AI(http://localhost:4555/v1)를 '직접 입력'으로 연결하고 진짜 경로로 일을 시킨다.
// 사용법: node scripts/fake-ai.mjs 를 켜고, 서버를 ALLOW_PRIVATE_AI_URLS=1 로 켠 뒤  node scripts/e2e-ai.mjs http://localhost:3100
const BASE = process.argv[2] ?? "http://localhost:3000";
const FAKE = process.argv[3] ?? "http://localhost:4555/v1";
let cookie = "";
async function api(path, method = "GET", body, ok = true) {
  const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
  const j = await r.json().catch(() => ({}));
  if (ok && !r.ok) throw new Error(`${method} ${path} → ${r.status} ${j.error}`);
  return ok ? j : { status: r.status, ...j };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : fail++; console.log(`${ok ? "✅" : "❌"} ${name}${extra ? "  — " + extra : ""}`); };
async function until(name, fn, timeout = 90000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const v = await fn(); if (v) { check(name, true); return v; } await sleep(1000); }
  check(name, false); throw new Error("timeout: " + name);
}

await api("/api/auth/signup", "POST", { email: `ai-${Date.now()}@test.local`, password: "password123", name: "테스터" });
const ob = await api("/api/onboarding", "POST", { kind: "company", name: "무료AI 컴퍼니", goal: "작은 카페" });
check("연결 전에는 체험 모드", ob.mock === true);
let r = ob;
for (let i = 0; i < 6 && !r.org; i++) r = await api("/api/onboarding/answer", "POST", { sessionId: ob.sessionId, text: r.choices?.[0] ?? "좋아요" });
await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org: r.org });

// 잘못된 키 모양은 친절히 거절
const bad = await api("/api/ai", "POST", { provider: "gemini", key: "sk-wrong-key-1234567890" }, false);
check("다른 회사 키를 넣으면 거절", bad.status === 400, bad.error);
// 직접 입력으로 가짜 AI 연결
const c = await api("/api/ai", "POST", { provider: "custom", key: "test-key-abcd1234", base_url: FAKE, model: "fake-model" });
check("직접 입력 AI 연결", c.ok && c.models.light[0] === "fake-model");
const list = await api("/api/ai");
check("키는 끝 4자리만 보임", list.connections[0].key_hint === "••••1234" && !JSON.stringify(list).includes("test-key-abcd"));
let st = await api("/api/office/state");
check("연결 후 체험 모드 꺼짐", st.mock === false && st.stats.ai === 1);
const before = st.wallet.balance;

await until("모두 자리에 앉음", async () => (await api("/api/office/state")).bots.every((b) => b.activity === "idle"));
st = await api("/api/office/state");
const lead = st.bots.find((b) => b.role === "lead");
check(`팀장 1명 + 팀원 ${st.bots.filter((b) => b.role === "member").length}명`, !!lead && st.bots.filter((b) => b.role === "member").length >= 3);
await api(`/api/bots/${lead.id}/messages`, "POST", { text: "다음 주 메뉴 소개 글 써줘" });
const reply = await until("팀장 답장 (가짜 AI가 JSON으로 판단)", async () => (await api(`/api/bots/${lead.id}/messages?after=0`)).messages.find((m) => m.author === "bot"));
check(`답장 내용: ${reply.content}`, reply.content.includes("가짜 AI"));
const task = await until("팀원 작업 완료 (워커 글 + 검수 JSON)", async () => (await api("/api/office/state")).tasks.find((t) => t.status === "done"), 120000);
const owner = (await api("/api/office/state")).bots.find((b) => b.id === task.owner_id);
check(`일한 사람은 팀원 (${owner?.name} · ${owner?.field})`, owner?.role === "member");
const det = await api(`/api/bots/${task.owner_id}`);
check("결과물이 가짜 AI 글", det.deliverables[0] && (await api(`/api/deliverables/${det.deliverables[0].id}`)).content.includes("가짜 AI 결과물"));
check(`세션 모델 표시: ${det.sessions[0]?.model}`, /^(?!http).+\/fake-model$/.test(det.sessions[0]?.model ?? ""));
st = await api("/api/office/state");
check(`코인 그대로 (${before} → ${st.wallet.balance})`, st.wallet.balance === before);
const hr = await api("/api/hr");
check(`사용 기록은 남음 (${hr.calls}번, ${hr.coins}코인)`, hr.calls > 0 && hr.coins === 0);

// 끄면 다시 체험 모드
await api(`/api/ai/${list.connections[0].id}`, "PATCH", { enabled: false });
check("AI를 끄면 체험 모드", (await api("/api/office/state")).mock === true);
await api(`/api/ai/${list.connections[0].id}`, "DELETE");
check("연결 끊기 = 키 삭제", (await api("/api/ai")).connections.length === 0);
console.log(`\n결과: ${pass}개 통과, ${fail}개 실패`);
process.exit(fail ? 1 : 0);

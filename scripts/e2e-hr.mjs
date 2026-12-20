// v1.0 점검: 시작 순서(가입 → AI 연결 → 팀) + 인사팀 비용 관리(일 없는 팀원 자동 퇴근 · 일이 생기면 재출근 · 보고서 · 하루 한도)
// 사용법: 서버(ALLOW_PRIVATE_AI_URLS=1)와 가짜 AI(node scripts/fake-ai.mjs)를 켠 상태에서
//   DATABASE_ADMIN_URL=... node scripts/e2e-hr.mjs http://localhost:3000 http://localhost:4555/v1
import pg from "pg";
const BASE = process.argv[2] ?? "http://localhost:3000";
const FAKE = process.argv[3] ?? "http://localhost:4555/v1";
const admin = new pg.Client({ connectionString: process.env.DATABASE_ADMIN_URL });
await admin.connect();
let cookie = "";
async function api(path, method = "GET", body, ok = true) {
  const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
  const j = await r.json().catch(() => ({}));
  if (ok && !r.ok) throw new Error(`${method} ${path} → ${r.status} ${j.error}`);
  return { ...j, _status: r.status };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : fail++; console.log(`${ok ? "✅" : "❌"} ${name}${extra ? "  — " + extra : ""}`); };
async function until(name, fn, timeout = 90000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const v = await fn(); if (v) { check(name, true); return v; } await sleep(1000); }
  check(name, false); throw new Error("timeout: " + name);
}
const msgs = async (id) => (await api(`/api/bots/${id}/messages`)).messages;
const lastBot = async (id) => (await msgs(id)).filter((m) => m.author === "bot").at(-1)?.content ?? "";

// ① 가입 → 빈 워크스페이스 → AI 연결 → 조직 만들기
await api("/api/auth/signup", "POST", { email: `hr-${Date.now()}@test.local`, password: "password123", name: "테스터" });
let me = await api("/api/me");
check("가입 직후에는 회사가 없음", !me.workspace);
const ws = await api("/api/workspace", "POST");
check("빈 회사 만들기 (AI 연결 먼저 하려고)", ws.created === true);
check("두 번 불러도 하나만", (await api("/api/workspace", "POST")).created === false);
const ai0 = await api("/api/ai");
check("AI 연결 화면: 아직 0개", ai0.connections.length === 0);
await api("/api/ai", "POST", { provider: "custom", key: "test-key-abcd1234", base_url: FAKE, model: "fake-model" });
check("AI 연결 후 조직 만들기로", (await api("/api/ai")).connections.length === 1);
const ob = await api("/api/onboarding", "POST", { kind: "company", name: "알뜰 컴퍼니", goal: "동네 빵집 온라인 주문을 운영하는 회사" });
check("연결한 AI로 아틀라스가 질문", !!ob.question || !!ob.org);
let r = ob;
for (let i = 0; i < 6 && !r.org; i++) r = await api("/api/onboarding/answer", "POST", { sessionId: ob.sessionId, text: r.choices?.[0] ?? "좋아요" });
check(`AI 인터뷰 결과: ${r.org ? `팀장 1 + 팀원 ${r.org.members.length}명 제안` : "질문 계속 → 표준 팀 불러오기"}`, true);
if (!r.org) r = { org: (await api("/api/onboarding/preset", "POST", { sessionId: ob.sessionId })).org };
await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org: r.org });
me = await api("/api/me");
check("조직 확정 → 회사 준비 완료", me.workspace?.ready === true);
let st = await until("모두 자리에 앉음", async () => { const s = await api("/api/office/state"); return s.bots.every((b) => b.activity === "idle") && s; });
const atlas = st.bots.find((b) => b.role === "hr");
const lead = st.bots.find((b) => b.role === "lead");
const team = st.bots.filter((b) => b.role === "member");
const sys = async () => (await msgs(lead.id)).filter((m) => m.author === "system").map((m) => m.content);

// ② 비용·안전 설정
const s0 = await api("/api/settings");
check("인사팀 기본값: 20분 자동 퇴근 · 하루 300번 · 80%에서 알뜰", s0.auto_offduty_minutes === 20 && s0.daily_call_cap === 300 && s0.saver_at_pct === 80, `오늘 ${s0.calls_today}번`);
await api("/api/settings", "PATCH", { auto_offduty_minutes: 5 });
check("자동 퇴근 5분으로 변경", (await api("/api/settings")).auto_offduty_minutes === 5);
check("너무 짧은 값(1분)은 거절", (await api("/api/settings", "PATCH", { auto_offduty_minutes: 1 }, false))._status === 400);

// ③ 인사팀 보고서
const hr = await api("/api/hr");
check(`인사 보고서: AI ${hr.calls}번 / 한도 ${hr.cap}, 자동 퇴근 ${hr.offMinutes}분`, hr.cap === 300 && hr.offMinutes === 5 && hr.people.length === team.length + 1);
check("아틀라스에게는 말할 수 없음 (팀장하고만 대화)", (await api(`/api/bots/${atlas.id}/messages`, "POST", { text: "비용 보고해줘" }, false))._status === 400);

// ④ 일 없는 팀원 자동 퇴근 (활동 시각을 10분 전으로 돌려 놓고 30초 점검을 기다림)
const tid = (await admin.query("SELECT tenant_id FROM manager_bots WHERE id = $1", [atlas.id])).rows[0].tenant_id;
await admin.query("UPDATE manager_bots SET activity_at = now() - interval '10 minutes' WHERE tenant_id = $1 AND role <> 'hr'", [tid]);
await until("한가한 팀원 자동 퇴근", async () => (await api("/api/office/state")).bots.filter((b) => b.role === "member").every((b) => b.activity === "leaving" || b.activity === "offline"), 70000);
const st4 = await api("/api/office/state");
check("팀장과 인사팀은 자리를 지킴", st4.bots.find((b) => b.id === lead.id).activity !== "offline" && st4.bots.find((b) => b.id === atlas.id).activity !== "offline");
await until("팀장 대화방에 '인사팀: … 퇴근' 알림", async () => (await sys()).some((c) => /^인사팀: .*퇴근/.test(c)), 10000);
await until("모두 퇴근 완료", async () => (await api("/api/office/state")).bots.filter((b) => b.role === "member").every((b) => b.activity === "offline"), 20000);

// ⑤ 팀장에게 일을 맡기면: 맡은 팀원만 다시 출근 → 일 → 확인
const sent = await api(`/api/bots/${lead.id}/messages`, "POST", { text: "이번 주 주문 현황을 정리해줘" }, false);
check("팀원이 퇴근해 있어도 팀장에게 말할 수 있음", sent._status === 200, `상태 ${sent._status}`);
await until("팀장 답장", async () => (await msgs(lead.id)).some((m) => m.author === "bot"), 60000);
const task = await until("맡은 팀원이 다시 출근해서 일 시작", async () => (await api("/api/office/state")).tasks.find((t) => ["in_progress", "in_review", "done", "awaiting_approval"].includes(t.status)), 60000);
await until("작업 완료", async () => (await api("/api/office/state")).tasks.find((t) => t.id === task.id)?.status === "done", 120000);
const others = (await api("/api/office/state")).bots.filter((b) => b.role === "member" && b.id !== task.owner_id);
check("맡은 팀원과 확인한 팀원만 출근, 나머지는 계속 퇴근", others.filter((b) => b.activity !== "offline").length <= 1, others.map((b) => `${b.name}:${b.activity}`).join(" "));

// ⑥ 모두 출근
await api("/api/office/shift", "POST", { action: "start" });
await until("'모두 출근' → 팀원 출근", async () => (await api("/api/office/state")).bots.filter((b) => b.role === "member").every((b) => b.activity !== "offline"), 10000);

// ⑦ 하루 한도: 오늘 쓴 만큼으로 한도를 낮추면 새 일은 멈추고 인사팀이 팀장 대화방에 알림
const used = (await api("/api/settings")).calls_today;
check("사용 횟수가 기록됨", used > 0, `${used}번`);
const cap = Math.max(10, used);
if (cap > used) await admin.query("INSERT INTO usage_events (tenant_id, source, model, cost_usd_micros, credits_charged) SELECT $1, 'test', 'filler', 0, 0 FROM generate_series(1, $2)", [tid, cap - used]);
await admin.query("UPDATE org_rules SET daily_call_cap = $2 WHERE tenant_id = $1 AND is_active", [tid, cap]);
await until("다시 자리에 앉음", async () => (await api("/api/office/state")).bots.every((b) => b.activity === "idle"), 30000);
await api(`/api/bots/${lead.id}/messages`, "POST", { text: "다음 주 신메뉴 안내 글도 써줘" });
await until("한도에 닿으면 일이 멈추고 이유를 말함", async () => (await msgs(lead.id)).some((m) => m.author !== "user" && /한도/.test(m.content)), 60000);
await until("인사팀 한도 알림은 하루 한 번", async () => (await sys()).filter((c) => /^인사팀: .*한도\(/.test(c)).length === 1, 10000);
const hr2 = await api("/api/hr");
check("보고서에 '한도 도착' 표시", hr2.capped === true);
const after = (await api("/api/settings")).calls_today;
check("한도 뒤로는 AI를 더 부르지 않음", after === cap, `${cap} → ${after}`);

await admin.end();
console.log(`\n결과: ${pass}개 통과, ${fail}개 실패`);
process.exit(fail ? 1 : 0);

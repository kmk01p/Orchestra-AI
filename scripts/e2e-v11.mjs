// v1.1 점검: 회사 기억(글자·의미 검색), SOUL.md 덧붙이기, 팀원 넘기기, Docker 샌드박스 실행 + '실패한 코드는 통과 못 함' 규칙
// 사용법: 서버(SANDBOX_URL 설정) + 샌드박스 실행기 + 가짜 AI(4555)를 켠 상태에서
//   node scripts/e2e-v11.mjs [http://localhost:3000] [http://localhost:4555/v1]
const BASE = process.argv[2] ?? "http://localhost:3000";
const FAKE = process.argv[3] ?? "http://localhost:4555/v1";
let cookie = "";
async function raw(path, method = "GET", body) {
  const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", cookie, origin: BASE }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
  return { status: r.status, json: await r.json().catch(() => ({})) };
}
async function api(path, method = "GET", body) {
  const r = await raw(path, method, body);
  if (r.status >= 400) throw new Error(`${method} ${path} → ${r.status} ${r.json.error}`);
  return r.json;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now(); const ts = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
let pass = 0, fail = 0;
const check = (name, ok) => { ok ? pass++ : fail++; console.log(`${ok ? "✅" : "❌"} [${ts()}] ${name}`); };
async function until(name, fn, timeout = 90000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const v = await fn(); if (v) { check(name, true); return v; } await sleep(1000); }
  check(name, false); throw new Error("timeout: " + name);
}
const state = () => api("/api/office/state");
const msgs = (id) => api(`/api/bots/${id}/messages`).then((x) => x.messages);

const health = await api("/api/health");
check(`헬스: 샌드박스 ${health.sandbox}`, health.ok && health.sandbox === "ok");

await api("/api/auth/signup", "POST", { email: `v11-${Date.now()}@test.local`, password: "password123", name: "테스터" });
await api("/api/workspace", "POST").catch(() => {});
const ob = await api("/api/onboarding", "POST", { kind: "company", name: "기억 컴퍼니", goal: "예약 앱을 운영하는 회사" });
const pre = await api("/api/onboarding/preset", "POST", { sessionId: ob.sessionId }).catch(() => null);
let org = pre?.org;
if (!org) { let r = ob; for (let i = 0; i < 6 && !r.org; i++) r = await api("/api/onboarding/answer", "POST", { sessionId: ob.sessionId, text: r.choices?.[0] ?? "좋아요" }); org = r.org; }
await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org });
let st = await state();
const lead = st.bots.find((b) => b.role === "lead");
const team = st.bots.filter((b) => b.role === "member");
const research = team.find((b) => /리서치|기획/.test(b.field ?? ""));
const dev = team.find((b) => /개발/.test(b.field ?? ""));
const mkt = team.find((b) => /마케팅|홍보/.test(b.field ?? ""));
check(`팀 준비: 리서치 ${research?.name}, 개발 ${dev?.name}, 마케팅 ${mkt?.name}`, !!(lead && research && dev && mkt));
await until("모두 자리에 앉음", async () => (await state()).bots.every((b) => b.activity !== "arriving"), 30000);

// ───── 1) 회사 기억 ─────
await api(`/api/bots/${lead.id}/messages`, "POST", { text: "기억해 줘: 홍보 글은 항상 존댓말로, 느낌표는 쓰지 말아 주세요" });
await until("'기억해 줘' → 팀장이 기억했다고 답함", async () => (await msgs(lead.id)).some((m) => m.author === "bot" && /기억해 둘게요/.test(m.content)), 20000);
let mem = await api("/api/memory");
const pref = mem.memories.find((m) => /존댓말/.test(m.content));
check("회사 기억에 '선호'로 저장 (대표가 말함)", pref?.kind === "preference" && pref?.source === "user");
check("기억 저장에 AI 호출 없음 (작업이 생기지 않음)", !(await state()).tasks.some((t) => /존댓말/.test(t.title)));
const added = await api("/api/memory", "POST", { content: "우리 고객은 20~30대 직장인이에요", kind: "fact" });
const found = await api(`/api/memory?q=${encodeURIComponent("고객 직장인")}`);
check(`기억 찾기 (${found.mode}): '고객 직장인' → 첫 결과가 고객 기억`, found.memories[0]?.id === added.id);
await api(`/api/memory/${added.id}`, "PATCH", { pinned: true });
check("고정하기", (await api("/api/memory")).memories.find((m) => m.id === added.id)?.pinned === true);
check("빈 기억은 거절", (await raw("/api/memory", "POST", { content: " " })).status === 400);

// 기억이 일에 반영되는지: 마케팅 일 → 결과물에 '참고한 회사 기억'
await api(`/api/bots/${lead.id}/messages`, "POST", { text: "겨울 신메뉴 홍보 문구 써줘" });
const mt = await until("마케팅 팀원이 맡음", async () => (await state()).tasks.find((t) => /홍보/.test(t.title) && t.owner_id === mkt.id));
const mtd = await until("홍보 문구 완료", async () => { const t = (await state()).tasks.find((x) => x.id === mt.id); return t?.status === "done" && t; }, 90000);
const doc = await api(`/api/deliverables/${mtd.deliverable_id}`);
check("결과물에 관련 기억(존댓말 선호) + 고정 기억(고객)이 반영", /참고한 회사 기억/.test(doc.content) && /존댓말/.test(doc.content) && /직장인/.test(doc.content));
mem = await api("/api/memory");
check("끝난 일이 '한 일' 기억으로 자동 저장", mem.memories.some((m) => m.kind === "result" && /홍보/.test(m.content)));
check("참고한 횟수가 쌓임", (mem.memories.find((m) => m.id === pref.id)?.uses ?? 0) > 0);

// ───── 2) SOUL.md 덧붙이기 ─────
await api(`/api/bots/${lead.id}`, "PATCH", { soul_extra: "보고는 항상 세 줄 요약으로 해 주세요." });
const ls = (await api(`/api/bots/${lead.id}`)).bot;
check("팀장 SOUL.md 끝에 덧붙인 지시", /## 대표가 덧붙인 지시\n보고는 항상 세 줄 요약/.test(ls.soul_md) && ls.soul_extra.startsWith("보고는"));
await api(`/api/bots/${research.id}`, "PATCH", { mission: "시장 조사를 해요" });
check("팀원 정보를 고쳐도 덧붙인 지시는 유지", /세 줄 요약/.test((await api(`/api/bots/${lead.id}`)).bot.soul_md));
check("1500자 넘는 지시는 거절", (await raw(`/api/bots/${lead.id}`, "PATCH", { soul_extra: "가".repeat(1501) })).status === 400);

// ───── 3) 넘기기 + 샌드박스 ─────
await api(`/api/bots/${lead.id}/messages`, "POST", { text: `${research.name}에게 회원 이름 정리하는 코드 짜 달라고 해줘` });
const ht = await until(`팀장이 대표 말대로 ${research.name}(리서치)에게 맡김`, async () => (await state()).tasks.find((t) => /코드|이름/.test(t.title) && t.source === "chat" && t.created_at > new Date(Date.now() - 60000).toISOString()));
await until(`${research.name}이(가) 분야가 안 맞아 ${dev.name}(개발)에게 넘김`, async () => { const t = (await state()).tasks.find((x) => x.id === ht.id); return t?.owner_id === dev.id && t.handoffs === 1; }, 40000);
check("넘긴 소식이 팀장 대화방에", (await msgs(lead.id)).some((m) => m.task_id === ht.id && /넘겼어요/.test(m.content)));
const v1 = await until("샌드박스에서 v1 실행 → 테스트 실패", async () => { const t = (await state()).tasks.find((x) => x.id === ht.id); return t?.run && t.run.exit_code !== 0 && t; }, 60000);
await until("실패한 코드는 검수 통과 못 함 → 고치기", async () => { const t = (await state()).tasks.find((x) => x.id === ht.id); return t?.round_trips >= 1 && /실행/.test(t.review_note ?? ""); }, 40000);
const fin = await until("v2 실행 통과 → 완료", async () => { const t = (await state()).tasks.find((x) => x.id === ht.id); return t?.status === "done" && t; }, 90000);
check(`마지막 실행: 종료 코드 ${fin.run?.exit_code}`, fin.run?.exit_code === 0 && !fin.run.timed_out);
const code = await api(`/api/deliverables/${fin.deliverable_id}`);
check("결과물에 실행 결과(통과, 1회용 컨테이너)", /## 실행 결과 \(샌드박스\)/.test(code.content) && /결과: 통과/.test(code.content) && /1회용 컨테이너/.test(code.content));
const det = await api(`/api/bots/${dev.id}`);
check("개발 팀원 진행 기록에 샌드박스 실행", det.sessions.some((x) => x.events.some((e) => /샌드박스 실행/.test(e.content?.text ?? e.content ?? ""))));
check(`v1 실패 → v2 통과 (${v1.run.exit_code} → 0)`, v1.run.exit_code !== 0);

// ───── 4) 의미 검색 (가짜 AI의 임베딩으로) ─────
await api("/api/ai", "POST", { provider: "custom", key: "test-key-abcd1234", base_url: FAKE, model: "fake-model" });
const m3 = await api("/api/memory", "POST", { content: "배송은 주문 다음 날 오전에 출발해요", kind: "fact" });
const vs = await api(`/api/memory?q=${encodeURIComponent("배송 출발 시간")}`);
check(`의미 검색 켜짐 (${vs.mode}, 준비 ${vs.embedded}개)`, vs.vector === false || (vs.mode === "vector" && vs.embedded >= 1));
if (vs.vector) check("의미 검색 첫 결과 = 배송 기억", vs.memories.find((m) => !m.pinned)?.id === m3.id);
await api(`/api/memory/${m3.id}`, "DELETE");
check("기억 지우기", !(await api("/api/memory")).memories.some((m) => m.id === m3.id));

console.log(`\n결과: ${pass}개 통과, ${fail}개 실패`);
process.exit(fail ? 1 : 0);

// 전체 흐름 자동 점검 v1.0 (체험 모드): 가입 → 팀 만들기(팀장 1 + 팀원) → 팀장에게 지시 → 팀원이 만들고 다른 팀원이 확인 → 결재 → 완료
// 사용법: 서버를 켠 상태에서  node scripts/e2e-api.mjs [http://localhost:3000]
const BASE = process.argv[2] ?? "http://localhost:3000";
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
const REV = /QA|검수|리뷰|품질|테스트|평가|채점/;

check(`헬스 체크`, (await api("/api/health")).ok === true);
await api("/api/auth/signup", "POST", { email: `e2e-${Date.now()}@test.local`, password: "password123", name: "테스터" });
check("회원가입 + 로그인", true);
await api("/api/workspace", "POST").catch(() => {});
const ob = await api("/api/onboarding", "POST", { kind: "company", name: "룸레인 컴퍼니", goal: "회의실 예약 앱을 운영하는 회사" });
check(`아틀라스 첫 질문: ${ob.question}`, !!ob.question && ob.choices.length > 0);
let r = ob;
for (let i = 0; i < 6 && !r.org; i++) r = await api("/api/onboarding/answer", "POST", { sessionId: ob.sessionId, text: r.choices?.[0] ?? "좋아요" });
const org = r.org;
check(`팀 제안: 팀장 ${org.lead?.name} 1명 + 팀원 ${org.members.length}명 (${org.members.map((m) => m.field).join("·")})`, !!org.lead && org.members.length >= 3);
check("팀원 중 검수 담당이 있음", org.members.some((m) => REV.test(`${m.field} ${m.role}`)));
org.members.push({ name: "헬퍼", field: "고객지원", role: "고객 문의에 답장을 써요", model_tier: "light" });
const dupe = await raw("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org: { ...org, members: [...org.members, { ...org.members[0] }] } });
check("이름이 겹치면 확정 거절", dupe.status === 400 || dupe.status === 409);
await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org });
check("팀 확정 (팀원 추가 포함)", true);

let st = await state();
const lead = st.bots.find((b) => b.role === "lead");
const team = st.bots.filter((b) => b.role === "member" && b.status === "active");
check(`구조: 팀장 1(${lead?.name}) · 팀원 ${team.length} · 인사팀 1`, !!lead && team.length === org.members.length && st.bots.filter((b) => b.role === "hr").length === 1 && st.bots.filter((b) => b.role === "lead").length === 1);
check("모든 팀원의 상사 = 팀장", team.every((b) => b.parent_id === lead.id));
check(`출근 중: ${st.bots.filter((b) => b.activity === "arriving").length}명`, st.bots.some((b) => b.activity === "arriving"));
await until("모두 자리에 앉음 (idle)", async () => { const s = await state(); return s.bots.filter((b) => b.status === "active").every((b) => b.activity === "idle") && s; });

const dev = team.find((b) => /개발/.test(b.field ?? ""));
const toMember = await raw(`/api/bots/${dev.id}/messages`, "POST", { text: "안녕" });
check("팀원에게 직접 말하면 '팀장에게 말해 주세요'로 거절", toMember.status === 400);

// ───── 1) 팀장에게 지시 → 개발 팀원이 만들고 → 검수 팀원이 확인(수정 요청) → v2 → 결재 → 완료 ─────
await api(`/api/bots/${lead.id}/messages`, "POST", { text: "회의실 중복 예약 버그 고쳐서 배포해줘" });
const t1 = await until("팀장이 개발 팀원에게 작업을 맡김", async () => (await state()).tasks.find((t) => t.owner_id === dev.id && /버그/.test(t.title)));
const reply = await until("팀장 대화방에 작업 카드가 붙은 답장", async () => (await api(`/api/bots/${lead.id}/messages`)).messages.find((m) => m.author === "bot" && m.task_id === t1.id));
check(`답장: ${reply.content.slice(0, 40)}…`, /개발/.test(reply.content));
await until("개발 팀원의 작업 세션 실행", async () => (await state()).sessions.some((s) => s.manager_bot_id === dev.id && s.purpose === "author"));
const lbl = (await state()).sessions.find((s) => s.manager_bot_id === dev.id)?.label;
check(`세션 이름 형식: ${lbl}`, /^\[.+ - .+ - .+\]$/.test(lbl ?? ""));
const rv = await until("다른 팀원이 별도 세션에서 확인", async () => (await state()).sessions.find((s) => s.purpose === "review"));
const reviewer = (await state()).bots.find((b) => b.id === rv.manager_bot_id);
check(`확인하는 사람(${reviewer?.name}, ${reviewer?.field}) ≠ 만든 사람(${dev.name})`, reviewer && reviewer.id !== dev.id && reviewer.role === "member");
await until("수정 요청 → 다시 작성 (v2)", async () => (await state()).sessions.some((s) => / v2\]$/.test(s.label)), 60000);
const appr = await until("배포 결재가 올라옴", async () => (await state()).approvals.find((a) => a.task_id === t1.id), 120000);
check("결재 요청자 = 팀장", appr.requester_id === lead.id);
check("작업 카드 상태 = 결재 기다림", (await state()).tasks.find((t) => t.id === t1.id).status === "awaiting_approval");
await api(`/api/approvals/${appr.id}`, "POST", { approve: true });
await until("승인 후 작업 완료", async () => (await state()).tasks.find((t) => t.id === t1.id)?.status === "done");
await until("팀장이 '완료했어요' 보고", async () => (await api(`/api/bots/${lead.id}/messages`)).messages.some((m) => m.task_id === t1.id && /완료했어요/.test(m.content)));
check("결과물이 작업에 연결됨", !!(await state()).tasks.find((t) => t.id === t1.id).deliverable_id);

// ───── 2) 두 가지 일 → 두 팀원이 차례로 (앞 결과물 전달) ─────
await api(`/api/bots/${lead.id}/messages`, "POST", { text: "경쟁사 조사하고 홍보 문구 써줘" });
const pair = await until("두 단계로 나눠 두 팀원에게", async () => {
  const s = await state();
  const b = s.tasks.find((t) => /홍보/.test(t.title) && t.depends_on);
  const a = b && s.tasks.find((t) => t.id === b.depends_on);
  return a && b && [a, b];
});
check(`1단계 ${pair[0].owner}(${pair[0].owner_field}) → 2단계 ${pair[1].owner}(${pair[1].owner_field})`, /리서치|기획/.test(pair[0].owner_field ?? "") && /마케팅/.test(pair[1].owner_field ?? ""));
await until("두 단계 모두 완료", async () => (await state()).tasks.filter((t) => (t.id === pair[0].id || t.id === pair[1].id) && t.status === "done").length === 2, 120000);
const d2 = await api(`/api/bots/${pair[1].owner_id}`);
check("2단계가 1단계 결과물을 받음", d2.sessions.some((x) => x.events.some((e) => /앞 작업 결과/.test(e.content?.text ?? e.content ?? ""))));

// ───── 3) 인사: 채용 → 내보내기(결재) ─────
const hired = await api("/api/bots/hire", "POST", { name: "찰스", field: "이벤트", role: "연말 이벤트를 기획해요", model_tier: "light", days: 14 });
const h = (await state()).bots.find((b) => b.id === hired.id);
check("팀원 채용 → 팀장 밑으로", h?.role === "member" && h.parent_id === lead.id);
await until("채용 소식이 팀장 대화방에", async () => (await api(`/api/bots/${lead.id}/messages`)).messages.some((m) => /찰스/.test(m.content)));
check("팀장은 내보낼 수 없음", (await raw(`/api/bots/${lead.id}/terminate`, "POST")).status >= 400);
await api(`/api/bots/${hired.id}/terminate`, "POST");
const term = await until("내보내기 결재가 올라옴", async () => (await state()).approvals.find((a) => a.kind === "bot_termination"));
await api(`/api/approvals/${term.id}`, "POST", { approve: true });
await until("승인 후 퇴장", async () => !(await state()).bots.some((b) => b.id === hired.id && b.status === "active"));

// ───── 4) 프로필 고치기 ─────
const des = team.find((b) => /디자인/.test(b.field ?? "")) ?? team.find((b) => b.id !== dev.id && !REV.test(b.field ?? ""));
await api(`/api/bots/${des.id}`, "PATCH", { name: "픽셀2", field: "브랜드 디자인", model_tier: "coding" });
const pd = await api(`/api/bots/${des.id}`);
check("팀원 이름·분야 고치기 + 설명서 다시 쓰기", pd.bot.name === "픽셀2" && pd.bot.field === "브랜드 디자인" && pd.bot.soul_md.includes("픽셀2"));
const leadSoul = (await api(`/api/bots/${lead.id}`)).bot.soul_md;
check("팀장 설명서에도 바뀐 팀원이 반영", leadSoul.includes("픽셀2"));

// ───── 5) 회의 (팀원 3명, 반대 역할, 끼어들기) → 회의록 + 시작 대기 ─────
const idle3 = await until("회의에 부를 팀원 3명", async () => { const x = (await state()).bots.filter((b) => b.role === "member" && ["idle", "offline"].includes(b.activity)); return x.length >= 3 && x.slice(0, 3); });
const mt = await api("/api/office/meeting", "POST", { botIds: idle3.map((b) => b.id), topic: "다음 달 신제품 출시", goal: "할 일 정하기", rounds: 1, criticId: idle3[2].id });
await until("회의실에 3명이 모임", async () => (await state()).bots.filter((b) => b.activity === "meeting").length >= 3);
await until("첫 발언", async () => (await api(`/api/meetings/${mt.id}`)).transcript.some((l) => l.who === "bot"), 30000);
await api(`/api/meetings/${mt.id}`, "POST", { action: "say", text: "고객 인터뷰부터 해요" });
const done = await until("회의 끝 + 회의록", async () => { const m = await api(`/api/meetings/${mt.id}`); return m.status === "done" && m; }, 60000);
check("반대 역할 발언", done.transcript.some((l) => l.name === idle3[2].name && /반대|위험/.test(l.text)));
await until("회의 결과가 팀장 대화방으로 보고", async () => (await api(`/api/bots/${lead.id}/messages`)).messages.some((m) => /회의 "다음 달 신제품 출시"/.test(m.content)));
const ready = (await state()).tasks.filter((t) => t.source === "meeting" && !t.dispatched);
check(`후속 할 일 ${ready.length}개가 '시작 대기'`, ready.length > 0 && ready.every((t) => (st.bots.find((b) => b.id === t.owner_id) ?? team.find((b) => b.id === t.owner_id) ?? { role: "member" }).role === "member"));
await api(`/api/tasks/${ready[0].id}`, "POST");
await until("[시작] 누른 일이 진행", async () => (await state()).tasks.find((t) => t.id === ready[0].id)?.status !== "queued");

// ───── 6) 레시피 (팀원 분야로 자동 배정) ─────
const rc = await api("/api/recipes", "POST", { recipeId: "blog", topic: "겨울 신메뉴" });
check("레시피로 2단계 생성", rc.ids.length === 2);
const s1 = (await state()).tasks.find((t) => t.id === rc.ids[1]);
check(`둘째 단계는 첫 단계를 기다림 (${s1.depends_title})`, s1.depends_on === rc.ids[0]);
await until("레시피 두 단계 완료", async () => (await state()).tasks.filter((t) => rc.ids.includes(t.id) && t.status === "done").length === 2, 120000);

// ───── 7) 작업 직접 추가 / 지우기 ─────
const card = await api("/api/tasks", "POST", { title: "고객 후기 10개 정리", ownerId: team[0].id, start: false });
check("작업 직접 추가 → 시작 대기", card.state === "ready");
check("팀장에게는 직접 작업을 줄 수 없음", (await raw("/api/tasks", "POST", { title: "테스트 작업", ownerId: lead.id })).status === 404);
await api(`/api/tasks/${card.id}`, "DELETE");
check("시작 전 작업 지우기", !(await state()).tasks.some((t) => t.id === card.id));

// ───── 8) 안전 설정: 배포 결재 끄기 → 결재 없이 완료 ─────
await api("/api/settings", "PATCH", { owner_profile: { name: "데이비드", role: "1인 창업가", about: "쉬운 말로" }, approval_kinds: ["external_email", "payment"], max_round_trips: 2 });
const set = await api("/api/settings");
check("안전 설정 저장", !set.approval_kinds.includes("production_deploy") && set.max_round_trips === 2 && set.owner_profile.name === "데이비드");
const before = (await state()).approvals.length;
await api(`/api/bots/${lead.id}/messages`, "POST", { text: "공지 페이지 문구 정리하고 배포해줘" });
await until("결재를 끈 '배포'는 결재 없이 완료", async () => { const x = await state(); return x.tasks.some((t) => /공지/.test(t.title) && t.status === "done") && x.approvals.length === before; }, 120000);

// ───── 9) 매일 하는 일 (팀장에게) ─────
const rt = await api("/api/routines", "POST", { botId: lead.id, text: "오늘 할 일 브리핑해줘", at: "09:00", days: [0, 1, 2, 3, 4, 5, 6] });
check("예약 만들기", !!rt.id);
check("팀원에게는 예약 불가", (await raw("/api/routines", "POST", { botId: team[0].id, text: "테스트", at: "09:00", days: [1] })).status >= 400);
await api(`/api/routines/${rt.id}/run`, "POST");
await until("[지금 해 보기] → 팀장 대화방에 전달", async () => (await api(`/api/bots/${lead.id}/messages`)).messages.some((m) => m.content.startsWith("반복 업무:")), 30000);
const outs = await api("/api/deliverables");
check(`결과물 모음 ${outs.deliverables.length}개 (회의록 포함)`, outs.deliverables.some((d) => d.source === "meeting") && outs.deliverables.length >= 4);

// ───── 10) 인사팀: 보고서 + 퇴근 (팀원만) ─────
const hr = await api("/api/hr");
check(`인사 보고서: 오늘 AI ${hr.calls}번, 사람 ${hr.people.length}명`, typeof hr.calls === "number" && hr.people.length >= team.length);
await until("모두 일이 끝남", async () => !(await state()).tasks.some((t) => ["in_progress", "in_review"].includes(t.status)), 120000);
await sleep(9000);
await api("/api/office/shift", "POST", { action: "end" });
await until("퇴근: 쉬던 팀원이 나감", async () => (await state()).bots.some((b) => b.role === "member" && b.activity === "offline"), 30000);
check("팀장은 자리를 지킴", (await state()).bots.find((b) => b.id === lead.id).activity !== "offline");

console.log(`\n결과: ${pass}개 통과, ${fail}개 실패`);
process.exit(fail ? 1 : 0);

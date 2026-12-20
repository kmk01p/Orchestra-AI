// 같은 분야 팀원 여러 명 (v1.4): 팀장이 일을 나눠 '동시에' 맡기고, 다음 단계는 모두 끝난 뒤 시작
// 사용법: node scripts/fake-ai.mjs 를 켜고  node scripts/e2e-team.mjs http://localhost:3100 http://localhost:4555/v1
const BASE = process.argv[2] ?? "http://localhost:3000";
const FAKE = process.argv[3] ?? "http://localhost:4555/v1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : fail++; console.log(`${ok ? "✅" : "❌"} ${name}${extra ? "  — " + extra : ""}`); };
function client() {
  let cookie = "";
  return async (path, method = "GET", body) => {
    const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${j.error}`);
    return j;
  };
}
async function until(name, fn, timeout = 150000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const v = await fn(); if (v) { check(name, true); return v; } await sleep(1000); }
  check(name, false); throw new Error("timeout: " + name);
}
async function setup(label) {
  const api = client();
  await api("/api/auth/signup", "POST", { email: `${label}-${Date.now()}@test.local`, password: "password123", name: label });
  await api("/api/workspace", "POST");
  const ob = await api("/api/onboarding", "POST", { kind: "company", name: `${label} 컴퍼니`, goal: "웹 서비스 만들기" });
  let r = ob;
  for (let i = 0; i < 6 && !r.org; i++) r = await api("/api/onboarding/answer", "POST", { sessionId: ob.sessionId, text: r.choices?.[0] ?? "좋아요" });
  const devs = r.org.members.filter((m) => m.field === "개발");
  if (devs.length < 2) r.org.members.push({ name: "비트", field: "개발", role: "서버와 데이터 기능을 만들어요", model_tier: "coding" });
  await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org: r.org });
  await until(`${label}: 모두 자리에 앉음`, async () => (await api("/api/office/state")).bots.every((b) => b.activity === "idle"), 90000);
  return api;
}

// 1) 체험 모드: 개발 2명이 한 일을 나눠 동시에
{
  const api = await setup("mock");
  const st = await api("/api/office/state");
  const lead = st.bots.find((b) => b.role === "lead");
  const devs = st.bots.filter((b) => b.field === "개발");
  check("개발 팀원 2명", devs.length === 2, devs.map((d) => d.name).join(", "));
  await api(`/api/bots/${lead.id}/messages`, "POST", { text: "로그인 기능 개발해줘" });
  const tasks = await until("일 두 개가 생김", async () => { const t = (await api("/api/office/state")).tasks; return t.length >= 2 ? t : null; }, 60000);
  const g = tasks[0].group_id;
  check("같은 묶음", tasks.every((t) => t.group_id === g));
  check("둘 다 1단계 (동시에)", tasks.every((t) => t.stage === 0));
  check("서로 다른 개발 팀원", new Set(tasks.map((t) => t.owner_id)).size === 2 && tasks.every((t) => devs.some((d) => d.id === t.owner_id)));
  const msgs = (await api(`/api/bots/${lead.id}/messages?after=0`)).messages;
  check("팀장 답에 두 사람 이름", devs.every((d) => msgs.some((m) => m.author === "bot" && m.content.includes(d.name))));
  await until("둘이 동시에 일함", async () => (await api("/api/office/state")).tasks.filter((t) => t.status === "in_progress" || t.status === "in_review").length === 2, 60000);
  await until("둘 다 끝", async () => (await api("/api/office/state")).tasks.filter((t) => t.status === "done").length === 2, 200000);
}

// 2) 진짜 AI 길 (가짜 AI가 정해 준 답): 개발 2명 동시에 → 다음 단계는 둘 다 끝난 뒤, 두 결과를 모두 받음
{
  const api = await setup("real");
  await api("/api/ai", "POST", { provider: "custom", key: "test-key-abcd1234", base_url: FAKE, model: "fake-model" });
  const st = await api("/api/office/state");
  const lead = st.bots.find((b) => b.role === "lead");
  const devs = st.bots.filter((b) => b.field === "개발");
  const other = st.bots.find((b) => b.role === "member" && b.field !== "개발" && !/검수/.test(b.field ?? ""));
  const step = (member, title, together) => ({ member, title, brief: `${title} 지시서`, tier: "coding", approval_kind: "none", approval_summary: "", together });
  await fetch(FAKE + "/_next", { method: "POST", body: JSON.stringify({ match: "대표의 말을 읽고", answer: {
    reply: "나눠서 맡길게요", action: "delegate", project: "웹", remember: [],
    steps: [step(devs[0].name, "화면 만들기", false), step(devs[1].name, "서버 만들기", true), step(other.name, "사용 설명서", false)],
  } }) });
  const sysBefore = (await fetch(FAKE + "/_systems").then((r) => r.json())).systems.length;
  await api(`/api/bots/${lead.id}/messages`, "POST", { text: "회원 기능 만들고 설명서도 써줘" });
  const tasks = await until("일 세 개", async () => { const t = (await api("/api/office/state")).tasks; return t.length >= 3 ? t : null; }, 60000);
  const by = (title) => tasks.find((t) => t.title === title);
  check("단계 번호: 화면·서버 1단계, 설명서 2단계", by("화면 만들기")?.stage === 0 && by("서버 만들기")?.stage === 0 && by("사용 설명서")?.stage === 1);
  check("설명서는 기다림", (await api("/api/office/state")).tasks.find((t) => t.title === "사용 설명서").waiting === true);
  const sys = (await fetch(FAKE + "/_systems").then((r) => r.json())).systems.slice(sysBefore - 60 > 0 ? 0 : 0);
  check("팀장 프롬프트에 '동시에' 안내", sys.some((s) => s.includes("together=true로 동시에")));
  await until("설명서까지 끝", async () => (await api("/api/office/state")).tasks.find((t) => t.title === "사용 설명서")?.status === "done", 240000);
  // 설명서 팀원이 받은 글에 앞 단계 두 결과가 다 있어야 한다 (워커 user 메시지는 _systems에 없으므로 세션 기록으로 확인)
  const ev = await api(`/api/bots/${other.id}`);
  const note = JSON.stringify(ev).match(/앞 작업 결과[^"\\]*\\"([^"\\]*)\\"/)?.[1] ?? "";
  check("앞 단계 두 결과를 받음", note.includes("화면 만들기") && note.includes("서버 만들기"), note);
}

console.log(`\n${pass} 통과 · ${fail} 실패`);
process.exit(fail ? 1 : 0);

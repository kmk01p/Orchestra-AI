// v2.1 검사: 로그인 없는 설치형 + 프로젝트 여러 개 (만들기·오가기·새로 시작·삭제·섞이지 않기·AI 함께 쓰기)
//   node scripts/e2e-v21.mjs http://localhost:3210 [http://localhost:4555/v1]
import http from "node:http";
const BASE = process.argv[2] ?? "http://localhost:3210", AI = process.argv[3];
let ok = 0, bad = 0;
const t = (name, cond, extra = "") => { cond ? ok++ : bad++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : ` ${extra}`}`); };
const raw = (path, method = "GET", body, headers = {}) => fetch(BASE + path, { method, redirect: "manual", headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
const api = async (...a) => { const r = await raw(...a); const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error ?? r.status), { status: r.status }); return j; };
const status = async (...a) => (await raw(...a)).status;
const until = async (fn, ms = 60000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) return null; await new Promise((r) => setTimeout(r, 700)); } };
// Host 머리말을 마음대로 넣으려면 fetch 대신 http를 쓴다
const withHost = (host, path) => new Promise((ok2) => { const u = new URL(BASE + path); http.get({ host: u.hostname, port: u.port, path, headers: { host } }, (r) => { r.resume(); ok2(r.statusCode); }); });

// 1) 로그인 없이 바로
const me = await api("/api/me");
t("쿠키 없이도 바로 주인으로 열린다", !!me.user && me.local === true, JSON.stringify(me));
t("로그인·가입 화면은 첫 화면으로 보낸다", [307, 308].includes(await status("/login")) && [307, 308].includes(await status("/signup")));
t("첫 화면이 열린다", (await status("/")) === 200);
t("다른 주소(Host)로 온 요청은 막는다 (화면)", (await withHost("evil.example.com", "/")) === 403);
t("다른 주소(Host)로 온 요청은 막는다 (API)", (await withHost("evil.example.com:3210", "/api/projects")) === 403);
t("다른 사이트의 요청은 막는다", (await status("/api/projects", "POST", {}, { origin: "https://evil.example.com" })) === 403);
t("계정 지우기는 없다", (await status("/api/me", "DELETE", { password: "x" })) === 404);
for (const p of (await api("/api/projects")).projects) await api(`/api/projects/${p.id}`, "DELETE");
t("모두 지우면 목록이 빈다", (await api("/api/projects")).projects.length === 0);

// 2) 프로젝트 만들기
async function build(kind, name, goal) {
  const { id } = await api("/api/projects", "POST");
  const ob = await api("/api/onboarding", "POST", { kind, name, goal });
  const { org } = await api("/api/onboarding/preset", "POST", { sessionId: ob.sessionId });
  await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org: { ...org, org_name: name } });
  return { id, org };
}
const a = await build("teamwork", "Group 3", "Finish the consumer behavior report.\n- Due in 3 weeks");
const s1 = await api("/api/office/state");
t("새 종류(팀플)로 팀이 만들어진다", s1.tenant.kind === "teamwork" && s1.bots.some((b) => b.role === "lead"), JSON.stringify(s1.tenant));
t("새 프로젝트의 기본 언어는 영어", (await api("/api/i18n")).language === "en" && !/[가-힣]/.test(s1.bots.map((b) => `${b.name}${b.field}${b.mission}`).join("")), s1.bots.map((b) => b.name + b.field).join());
if (AI) await api("/api/ai", "POST", { provider: "custom", base_url: AI, key: "", model: "fake-small" });
const seen = [];
for (const kind of ["company", "university", "studio", "community", "personal"]) { const p = await build(kind, `P-${kind}`, "An example goal"); seen.push(p); }
t("나머지 5가지 종류도 모두 팀이 만들어진다", seen.length === 5);
const list = (await api("/api/projects")).projects;
t("프로젝트 6개가 목록에 보인다", list.length === 6 && list.every((p) => p.ready), JSON.stringify(list.map((p) => [p.name, p.ready])));
t("목록에 팀원 수와 목표가 있다", list.every((p) => p.members >= 2 && p.goal.length > 3));
if (AI) t("연결한 AI를 새 프로젝트가 이어받는다", (await api("/api/ai")).connections.length === 1);

// 3) 오가기 + 섞이지 않기
await api(`/api/projects/${a.id}/open`, "POST");
let st = await api("/api/office/state");
t("프로젝트를 열면 그 프로젝트가 보인다", st.tenant.id === a.id && st.tenant.name === "Group 3");
await api("/api/memory", "POST", { content: "The professor prefers charts", kind: "fact" });
await api(`/api/bots/${st.lead}/messages`, "POST", { text: "Please research 3 competitors" });
const done = await until(async () => { const x = await api("/api/office/state"); return x.tasks.some((k) => k.status === "done") && x; }, 90000);
t("맡긴 일이 끝까지 된다 (로그인 없이)", !!done, done ? "" : JSON.stringify((await api("/api/office/state")).tasks.map((k) => k.status)));
const det = await api(`/api/projects/${a.id}`);
t("목록의 정보: 팀·최근 결과물·완료 수", det.team.length >= 3 && det.results.length >= 1 && det.done_tasks >= 1, JSON.stringify({ team: det.team.length, r: det.results.length }));
await api(`/api/projects/${seen[0].id}/open`, "POST");
t("다른 프로젝트에는 그 일과 기억이 안 보인다", (await api("/api/office/state")).tasks.length === 0 && (await api("/api/memory")).memories.length === 0);
t("다른 프로젝트의 결과물은 열 수 없다", (await status(`/api/deliverables/${det.results[0]?.id}`)) === 404);
t("없는 프로젝트는 404", (await status("/api/projects/00000000-0000-4000-8000-000000000000/open", "POST")) === 404 && (await status("/api/projects/nope")) === 404);
await api(`/api/projects/${a.id}`, "PATCH", { name: "Group 3 final" });
t("이름을 고칠 수 있다", (await api(`/api/projects/${a.id}`)).name === "Group 3 final");
if (AI) {
  const c = (await api("/api/ai")).connections[0];
  await api(`/api/ai/${c.id}`, "PATCH", { enabled: false });
  await api(`/api/projects/${a.id}/open`, "POST");
  t("AI 설정을 바꾸면 다른 프로젝트에도 맞춰진다", (await api("/api/ai")).connections[0].enabled === false);
}

// 4) 새로 시작
await api(`/api/projects/${a.id}/open`, "POST");
const before = await api("/api/office/state");
await api(`/api/projects/${a.id}/reset`, "POST");
const after = await api("/api/office/state");
const msgs = (await api(`/api/bots/${after.lead}/messages?after=0`)).messages;
t("새로 시작하면 대화·작업·기억이 비고 팀은 남는다", after.tasks.length === 0 && msgs.length === 0 && (await api("/api/memory")).memories.length === 0 && after.bots.length === before.bots.length, JSON.stringify({ t: after.tasks.length, m: msgs.length }));

// 5) 삭제
await api(`/api/projects/${a.id}`, "DELETE");
const left = (await api("/api/projects")).projects;
t("삭제한 프로젝트만 사라진다", left.length === 5 && !left.some((p) => p.id === a.id));
t("삭제 뒤에도 바로 쓸 수 있다", (await status("/api/office/state")) === 200);
const e1 = (await api("/api/projects", "POST")).id, e2 = (await api("/api/projects", "POST")).id;
t("빈 프로젝트를 여러 개 쌓지 않는다", e1 === e2);
await api(`/api/projects/${e1}`, "DELETE");
console.log(`\n${bad ? "❌" : "✅"} ${ok}/${ok + bad} 통과`);
process.exit(bad ? 1 : 0);

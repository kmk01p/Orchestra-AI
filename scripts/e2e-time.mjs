// 작업 시간 제한 검사: 설정 범위, 팀원마다 다르게, 시간을 넘으면 멈추고 알리기, 다시 하기, 오래 걸리는 플러그인
//   Postgres를 쓰는 로그인 없는 서버: DATABASE_URL=... ENGINE_BEAT_MS=1000 ORCH_DEFAULT_LANG=ko
//   DATABASE_ADMIN_URL=... node scripts/e2e-time.mjs http://localhost:3210
import pg from "pg";
const BASE = process.argv[2] ?? "http://localhost:3210";
const admin = new pg.Client({ connectionString: process.env.DATABASE_ADMIN_URL }); await admin.connect();
let ok = 0, bad = 0;
const t = (name, cond, extra = "") => { cond ? ok++ : bad++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : ` ${JSON.stringify(extra)}`}`); };
const raw = (path, method = "GET", body) => fetch(BASE + path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
const api = async (...a) => { const r = await raw(...a), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${a[0]} ${r.status} ${JSON.stringify(j)}`); return j; };
const until = async (fn, ms = 60000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) return null; await new Promise((r) => setTimeout(r, 300)); } };
const state = () => api("/api/office/state");
const set = async (body) => (await raw("/api/settings", "PATCH", body)).status;

await api("/api/projects", "POST");
const ob = await api("/api/onboarding", "POST", { kind: "company", name: "시간 회사", goal: "영상 만드는 회사" });
const { org } = await api("/api/onboarding/preset", "POST", { sessionId: ob.sessionId });
await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org });
await until(async () => (await state()).bots.every((b) => b.activity !== "arriving"));

t("처음에는 제한이 없다", (await api("/api/settings")).task_minutes === null, await api("/api/settings"));
t("4시간, 하루, 직접 적은 값을 받는다", (await set({ task_minutes: 240 })) === 200 && (await set({ task_minutes: 1440 })) === 200 && (await set({ task_minutes: 215 })) === 200 && (await api("/api/settings")).task_minutes === 215);
t("10분보다 짧거나 하루보다 길면 거절한다", (await set({ task_minutes: 9 })) === 400 && (await set({ task_minutes: 1441 })) === 400);
t("자동 퇴근도 하루까지 정할 수 있다", (await set({ auto_offduty_minutes: 240 })) === 200 && (await set({ auto_offduty_minutes: 1440 })) === 200 && (await set({ auto_offduty_minutes: 1441 })) === 400);

const st = await state(), lead = st.bots.find((b) => b.role === "lead"), dev = st.bots.find((b) => b.field === "개발");
await api(`/api/bots/${dev.id}`, "PATCH", { task_minutes: 10 });
const one = await api(`/api/bots/${dev.id}`);
t("팀원에게 따로 정한 시간이 남는다", JSON.stringify(one).includes('"task_minutes":10') && JSON.stringify(one).includes('"team_minutes":215'), one.bot);
const start = async (text, re) => { await api(`/api/bots/${lead.id}/messages`, "POST", { text }); return until(async () => (await state()).tasks.find((x) => re.test(x.title) && x.status === "in_progress")); };
const get = async (id) => (await admin.query("SELECT status, worked_seconds FROM tasks WHERE id = $1", [id])).rows[0];

const a = await start("긴 영상 소개 웹페이지 만들어줘", /긴 영상/);
await admin.query("UPDATE tasks SET worked_seconds = 599 WHERE id = $1", [a.id]); // 9분 59초 일한 것으로
const stopped = await until(async () => { const x = await get(a.id); return x.status === "failed" && x; }, 15000);
t("정한 시간을 넘으면 멈춘다", !!stopped, await get(a.id));
const said = await until(async () => (await api(`/api/bots/${lead.id}/messages`)).messages.find((m) => /정한 시간\(10분\)을 다 써서/.test(m.content)), 5000);
t("왜 멈췄는지 대화로 알려 준다", !!said);
await new Promise((r) => setTimeout(r, 7000)); // 쓰던 답이 늦게 와도 되살아나지 않아야 한다
t("멈춘 뒤에 되살아나지 않고, 팀원은 쉬는 중이 된다", (await get(a.id)).status === "failed" && !["working", "visiting"].includes((await state()).bots.find((b) => b.id === dev.id).activity));
await api(`/api/bots/${dev.id}`, "PATCH", { task_minutes: 0 });
await api(`/api/tasks/${a.id}`, "PATCH", { action: "retry" });
const again = await until(async () => { const x = await get(a.id); return x.status === "in_progress" && x; });
t("다시 하기를 누르면 시간을 처음부터 센다", again && again.worked_seconds < 30, again);
await admin.query("UPDATE tasks SET worked_seconds = 100000 WHERE id = $1", [a.id]);
t("'제한 없음' 팀원은 팀 제한이 있어도 끝까지 한다", !!(await until(async () => (await get(a.id)).status === "done", 60000)), await get(a.id));
console.log(`${ok}개 통과, ${bad}개 실패`);
await admin.end(); process.exit(bad ? 1 : 0);

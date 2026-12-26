// 익명 사용 통계 검사 (v2.4): 동의 전에는 안 보냄, 횟수만 보냄, 두 번 세지 않음, 설문, 동의 거두기
//   node scripts/fake-ai.mjs 를 켜 두고, 앱은 새 ORCH_DATA_DIR 와 아래 값으로 켠다:
//     ORCH_DEFAULT_LANG=ko ALLOW_PRIVATE_AI_URLS=1 USAGE_URL=http://127.0.0.1:4620/ USAGE_FIRST_MS=4000
//   앱은 켠 뒤 한 번 보내므로, 단계마다 앱을 껐다 켜고 차례로:
//     node scripts/e2e-usage.mjs prepare → fail → send → again → stop   (뒤에 앱 주소, AI 주소, 받는 함수 주소)
import { createServer } from "node:http";
const [step, BASE = "http://localhost:3250", AI = "http://localhost:4555/v1", OUT = ""] = process.argv.slice(2);
let ok = 0, bad = 0;
const t = (n, c, x = "") => { c ? ok++ : bad++; console.log(`${c ? "✅" : "❌"} ${n}${c ? "" : ` ${JSON.stringify(x)}`}`); };
const raw = async (p, m = "GET", b) => { const r = await fetch(BASE + p, { method: m, headers: b ? { "content-type": "application/json" } : {}, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const api = async (...a) => { const r = await raw(...a); if (r.status >= 400) throw new Error(`${a[0]} ${r.status} ${r.body.error}`); return r.body; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 60000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) return null; await wait(400); } };
// 받는 서버. fail 이면 500을 준다. OUT(진짜 받는 함수 주소)이 있으면 그쪽에도 넘긴다
const got = [];
const listen = async (fail = false) => {
  const s = createServer((q, r) => {
    let d = "";
    q.on("data", (x) => (d += x));
    q.on("end", async () => {
      got.push(JSON.parse(d));
      let code = fail ? 500 : 200;
      if (!fail && OUT) {
        const once = () => fetch(OUT, { method: "POST", body: d });
        const x = await once(); code = x.status;
        t("진짜 받는 함수가 받는다", code === 200, await x.text());
        t("같은 묶음을 또 보내도 괜찮다", (await once()).status === 200);
      }
      r.statusCode = code; r.end("{}");
    });
  });
  await new Promise((r) => s.listen(4620, "127.0.0.1", r));
};
const state = () => api("/api/office/state");
const runTask = async (title) => {
  const owner = (await state()).bots.find((b) => b.role === "member" && !/채점|검수|평가/.test(b.field)).id;
  const { id } = await api("/api/tasks", "POST", { title, brief: "수업 소개 글을 한 단락으로 쓰기", ownerId: owner, start: true });
  return until(async () => (await state()).tasks.find((y) => y.id === id)?.status === "done" && id);
};

if (step === "prepare") {
  await listen();
  await api("/api/projects", "POST");
  const ob = await api("/api/onboarding", "POST", { kind: "university", name: "통계 학교", goal: "온라인 코딩 학교" });
  const { org } = await api("/api/onboarding/preset", "POST", { sessionId: ob.sessionId });
  await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org });
  await until(async () => (await state()).bots.every((b) => b.activity !== "arriving"), 30000);
  t("체험 모드로 일을 끝낸다", await runTask("연습 작업"));
  let u = await api("/api/usage");
  t("체험 모드만 썼을 때는 묻지 않는다", u.on && !u.ask && !u.question, u);
  await api("/api/ai", "POST", { provider: "custom", base_url: AI, key: "", model: "fake-small" });
  t("진짜 AI로 일을 끝낸다", await runTask("비밀제목 하나"));
  u = await api("/api/usage");
  t("첫 진짜 결과 뒤에 동의를 묻는다 (설문보다 먼저)", u.ask && u.consent === null && !u.question, u);
  t("잘못된 요청은 거절한다", (await raw("/api/usage", "POST", { consent: "maybe" })).status === 400);
  await api("/api/usage", "POST", { consent: true });
  t("동의한 뒤 한 일", await runTask("비밀제목 둘"));
  u = await api("/api/usage");
  t("동의하면 다시 묻지 않고 설문 한 문항이 뜬다", !u.ask && u.consent === "yes" && u.question?.title?.startsWith("비밀제목"), u);
  await api("/api/usage", "POST", { taskId: u.question.id, manual: 60 });
  t("하루에 한 번만 묻는다", (await api("/api/usage")).question === null);
  console.log("SENT", got.length);
} else if (step === "fail" || step === "send") {
  await listen(step === "fail");
  await until(async () => got.length > 0, 30000); await wait(1500);
  const g = got[0] ?? {};
  t("켜고 나면 한 묶음을 보낸다", got.length === 1, got);
  t("횟수가 맞다 (체험 모드와 동의 전은 빠짐)", g.runs >= 1 && g.runs <= 4 && g.docs === 1, g);
  t("설문 답이 들어 있다", g.answers?.length === 1 && g.answers[0].manual === 60 && g.answers[0].actual >= 1, g);
  t("정해진 항목만 보낸다 (제목·이름 없음)", Object.keys(g).sort().join() === "answers,app,batch,day,docs,id,os,runs,tokens,v" && !JSON.stringify(g).includes("비밀"), Object.keys(g));
  console.log("BATCH", g.batch, "runs", g.runs);
} else if (step === "again") {
  await listen(); await wait(6000);
  t("새로 한 일이 없으면 보내지 않는다", got.length === 0, got);
  await api("/api/usage", "POST", { consent: false });
  const u = await api("/api/usage");
  t("동의를 거두면 다시 묻지 않는다", u.consent === "no" && !u.ask, u);
  t("거둔 뒤에 한 일", await runTask("비밀제목 셋"));
} else if (step === "stop") {
  await listen(); await wait(6000);
  t("거둔 뒤에는 보내지 않는다", got.length === 0, got);
}
console.log(`${step}: ${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);

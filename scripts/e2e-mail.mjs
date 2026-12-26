// 내 이메일로 보내기 검사 (v2.3.4): 연결, 제목·빈칸, 한 사람씩 보내기, 결재 없이는 안 나감
//   앱은 새 자료 폴더(ORCH_DATA_DIR)와 ORCH_DEFAULT_LANG=ko ALLOW_PRIVATE_AI_URLS=1 로 켠다 (가짜 메일 서버는 이 파일 안에 있다)
//   node scripts/e2e-mail.mjs http://localhost:3240 http://localhost:4555/v1
import { createServer } from "node:net";
const BASE = process.argv[2] ?? "http://localhost:3240", AI = process.argv[3] ?? "http://localhost:4555/v1";
let ok = 0, bad = 0;
const t = (name, cond, extra = "") => { cond ? ok++ : bad++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : ` ${typeof extra === "string" ? extra : JSON.stringify(extra)}`}`); };
const raw = async (path, method = "GET", body) => { const r = await fetch(BASE + path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const api = async (...a) => { const r = await raw(...a); if (r.status >= 400) throw new Error(`${a[0]} ${r.status} ${r.body.error}`); return r.body; };
const until = async (fn, ms = 60000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) return null; await new Promise((r) => setTimeout(r, 500)); } };
const next = (x) => fetch(`${AI}/_next`, { method: "POST", body: JSON.stringify(x) });
const state = () => api("/api/office/state");

// 가짜 메일 서버: 비밀번호가 good이면 받고, deny@로 시작하는 주소는 거절한다
const got = [];
const smtp = createServer((c) => {
  let buf = "", data = false, m = { to: [] };
  c.on("error", () => {});
  c.write("220 fake ESMTP\r\n");
  c.on("data", (d) => {
    buf += d;
    for (;;) {
      if (data) { const i = buf.indexOf("\r\n.\r\n"); if (i < 0) return; got.push({ ...m, raw: buf.slice(0, i) }); buf = buf.slice(i + 5); data = false; m = { to: [] }; c.write("250 ok\r\n"); continue; }
      const i = buf.indexOf("\r\n"); if (i < 0) return;
      const l = buf.slice(0, i); buf = buf.slice(i + 2);
      if (/^EHLO/i.test(l)) c.write("250-fake\r\n250 AUTH PLAIN\r\n");
      else if (/^AUTH PLAIN/i.test(l)) c.write(Buffer.from(l.slice(11), "base64").toString().endsWith("\0goodpass") ? "235 ok\r\n" : "535 bad\r\n");
      else if (/^RCPT TO/i.test(l)) { const a = l.match(/<(.+?)>/)[1]; if (a.startsWith("deny")) c.write("550 no such user\r\n"); else { m.to.push(a); c.write("250 ok\r\n"); } }
      else if (/^DATA/i.test(l)) { data = true; c.write("354 go\r\n"); }
      else if (/^QUIT/i.test(l)) { c.write("221 bye\r\n"); c.end(); }
      else { if (/^(MAIL|RSET)/i.test(l)) m = { to: [] }; c.write("250 ok\r\n"); }
    }
  });
});
await new Promise((r) => smtp.listen(0, "127.0.0.1", r));
const port = smtp.address().port;
// 나에게 오는 알림(결재 요청 등)은 빼고, 남에게 나간 메일만
const out = () => got.filter((m) => m.to.join() !== "me@school.com");
const decode = (s) => s.replace(/=\?UTF-8\?B\?(.+?)\?=/gi, (_, b) => Buffer.from(b, "base64").toString()).replace(/=\?UTF-8\?Q\?(.+?)\?=/gi, (_, q) => Buffer.from(q.replace(/_/g, " ").replace(/=([0-9A-F]{2})/g, (_x, h) => String.fromCharCode(parseInt(h, 16))), "latin1").toString()).replace(/\r\n[ \t]+/g, "");
const textOf = (r) => { const p = r.split(/\r\n--/).find((x) => /text\/plain/.test(x)) ?? r, b = p.slice(p.indexOf("\r\n\r\n") + 4); return /base64/i.test(p.slice(0, 300)) ? Buffer.from(b, "base64").toString() : /quoted-printable/i.test(p.slice(0, 300)) ? Buffer.from(b.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/g, (_x, h) => String.fromCharCode(parseInt(h, 16))), "latin1").toString() : b; };

await api("/api/projects", "POST");
const ob = await api("/api/onboarding", "POST", { kind: "university", name: "메일 학교", goal: "온라인 코딩 학교" });
const { org } = await api("/api/onboarding/preset", "POST", { sessionId: ob.sessionId });
await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org });
await until(async () => (await state()).bots.every((b) => b.activity !== "arriving"), 30000);
await api("/api/ai", "POST", { provider: "custom", base_url: AI, key: "", model: "fake-small" });
const st = await state(), maker = st.bots.find((b) => b.role === "member" && !/채점|검수|평가/.test(b.field)).id, lead = st.bots.find((b) => b.role === "lead").id;
const msgs = async () => (await api(`/api/bots/${lead}/messages`)).messages;
const MAIL = "# 첫 수업 안내 메일\n\n**제목:** [아이 이름] 학생 첫 수업 안내\n\n**본문**\n\n안녕하세요, [아이 이름] 학부모님.\n첫 수업은 [날짜]에 시작해요.\n\n감사합니다.";
const ask = async (title, text) => {
  await next({ match: "실무 워커", text });
  const id = (await api("/api/tasks", "POST", { title, brief: "학부모에게 첫 수업을 안내하는 이메일을 보내", ownerId: maker, start: true })).id;
  return until(async () => (await state()).approvals.find((a) => a.task_id === id));
};

// 1) 연결
await api(`/api/bots/${lead}/messages`, "POST", { text: "내 이메일 연결해 줘" });
t("\"내 이메일 연결해 줘\"라고 하면 연결 버튼을 준다", !!(await until(async () => (await msgs()).some((m) => m.extra?.type === "mail"))), await msgs());
const g = await raw("/api/integrations", "POST", { kind: "email", preset: "gmail", user: "me@gmail.com", pass: "mypassword1!" });
t("평소 구글 비밀번호는 보내 보기 전에 막는다", g.status === 400 && /16자리/.test(g.body.error), g);
const conn = (pass) => raw("/api/integrations", "POST", { kind: "email", preset: "custom", host: "127.0.0.1", port, user: "me@school.com", pass, from_name: "메일 학교" });
const w = await conn("wrongpass");
t("비밀번호가 틀리면 연결하지 않고 이유를 말한다", w.status === 400 && /앱 비밀번호/.test(w.body.error) && !(await api("/api/integrations")).integrations.length, w);
t("맞으면 연결되고 확인 메일이 나에게 온다", (await conn("goodpass")).status === 200 && got.length === 1 && got[0].to[0] === "me@school.com");
t("비밀번호는 화면으로 다시 나오지 않는다", !JSON.stringify(await api("/api/integrations")).includes("goodpass"));

// 2) 결재 전에는 나가지 않고, 제목과 빈칸을 미리 보여 준다
let a = await ask("첫 수업 안내", MAIL);
t("메일을 보내는 일은 결재를 기다리고, 그 전에는 아무에게도 나가지 않는다", !!a && !out().length, a);
const { draft } = await api(`/api/approvals/${a.id}`);
t("결과물의 '제목:' 줄이 메일 제목이 되고 본문에서는 빠진다", draft?.subject === "[아이 이름] 학생 첫 수업 안내" && draft.body.startsWith("안녕하세요"), draft);
t("채울 빈칸을 찾는다", JSON.stringify(draft.blanks) === '["[아이 이름]","[날짜]"]', draft.blanks);
const blank = await raw(`/api/approvals/${a.id}`, "POST", { approve: true, send: { email: ["a@x.com"], fill: { "[아이 이름]": "민수" } } });
t("빈칸이 남으면 보내지 않고 결재도 그대로 둔다", blank.status === 400 && /\[날짜\]/.test(blank.body.error) && (await state()).approvals.some((x) => x.id === a.id) && !out().length, blank);

// 3) 채워서 두 사람에게 보낸다
await api(`/api/approvals/${a.id}`, "POST", { approve: true, send: { email: ["a@x.com", "b@x.com"], fill: { "[아이 이름]": "민수", "[날짜]": "1월 5일" } } });
await until(async () => out().length === 2, 30000);
const [m1, m2] = out();
t("두 사람에게 한 통씩 따로 보낸다", m1?.to.join() === "a@x.com" && m2?.to.join() === "b@x.com" && !m1.raw.includes("b@x.com") && !m2.raw.includes("a@x.com"), got.map((x) => x.to));
t("빈칸을 채운 제목과 본문으로 간다", /Subject: 민수 학생 첫 수업 안내/.test(decode(m1?.raw ?? "")) && /민수 학부모님/.test(textOf(m1.raw)) && /1월 5일/.test(textOf(m1.raw)) && !/제목:/.test(textOf(m1.raw)), decode(m1?.raw ?? "").slice(0, 900));
t("팀장이 어디로 보냈는지 알린다", !!(await until(async () => (await msgs()).some((m) => /a@x\.com, b@x\.com/.test(m.content)))));

// 4) 일부만 나가면 누구에게 갔는지 말한다
a = await ask("둘째 안내", "제목: 둘째 안내\n\n안녕하세요. 준비물은 노트북이에요.");
await api(`/api/approvals/${a.id}`, "POST", { approve: true, send: { email: ["c@x.com", "deny@x.com"] } });
t("한 사람에게 못 보내면 누구에게 갔고 누구에게 못 갔는지 말한다", !!(await until(async () => (await msgs()).some((m) => /c@x\.com에게는 보냈고, deny@x\.com에게는 보내지 못했/.test(m.content)))), (await msgs()).at(-1));

// 5) 받는 사람 없이 승인하면 기록만
const n = out().length;
a = await ask("셋째 안내", "제목: 셋째\n\n[이름]님 안녕하세요.");
await api(`/api/approvals/${a.id}`, "POST", { approve: true });
await until(async () => (await state()).tasks.find((x) => x.id === a.task_id)?.status === "done");
t("받는 사람 없이 승인하면 아무것도 보내지 않는다", out().length === n);

// 6) 할 일 제목이 부탁한 말을 자른 것이어도 메일 제목으로 새지 않고, 아는 학교 이름은 빈칸으로 묻지 않는다
const me = (await state()).tenant?.name ?? (await api("/api/projects")).projects.find((p) => p.current)?.name;
const CUT = "그리고 회원 d@x.com 에게 커리큘럼과 준비물을 정리해서 보내 줄 수 있을까 부탁".replace("d@x.com ", "").padEnd(40, "요").slice(0, 40);
a = await ask(CUT, `# 입학 안내\n\n안녕하세요, [${me}]입니다.\n[아이 이름] 학생의 입학을 축하해요.`);
let dr = (await api(`/api/approvals/${a.id}`)).draft;
t("맨 위 제목 글이 메일 제목이 된다", dr.subject === "입학 안내", dr);
t("아는 이름은 채워지고 모르는 것만 빈칸으로 남는다", !!me && dr.body.includes(`안녕하세요, ${me}입니다`) && JSON.stringify(dr.blanks) === '["[아이 이름]"]', { me, dr });
await api(`/api/approvals/${a.id}`, "POST", { approve: true, send: { email: ["d@x.com"], fill: { "[아이 이름]": "지우" } } });
const m6 = await until(async () => out().find((m) => m.to.join() === "d@x.com"));
t("보낸 메일도 미리 본 것과 같다", !!m6 && /Subject: 입학 안내/.test(decode(m6.raw)) && textOf(m6.raw).includes(`${me}입니다`) && !/\[/.test(textOf(m6.raw)), m6?.raw);
a = await ask(CUT, "다음은 보낼 메일 초안이에요.\n\n- 제목: 커리큘럼 안내\n\n안녕하세요. 커리큘럼을 보내요.");
dr = (await api(`/api/approvals/${a.id}`)).draft;
t("앞에 한 줄 설명이 있어도 '제목:' 줄을 찾는다", dr.subject === "커리큘럼 안내" && dr.body.startsWith("안녕하세요"), dr);
a = await ask(CUT, "안녕하세요. 커리큘럼을 보내요.");
dr = (await api(`/api/approvals/${a.id}`)).draft;
t("제목이 없으면 잘린 부탁 대신 이름을 쓴다", dr.subject === me, dr);
smtp.close();
console.log(`\n${ok}개 통과, ${bad}개 실패`);
process.exit(bad ? 1 : 0);

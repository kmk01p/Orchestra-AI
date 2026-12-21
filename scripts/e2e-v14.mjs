// v1.4 새 기능 점검: 팀원 모습·사진, 문서 양식, 터미널 기록, 외부 앱 연동(슬랙·메일), 결재 후 실제 발송, 캘린더 구독
// 사용법: fake-ai(4555, /hooks 포함) + 서버(ORCH_TEST_WEBHOOK_BASE=http://127.0.0.1:4555/, 샌드박스 켜면 터미널까지)
//   node scripts/e2e-v14.mjs http://localhost:3100
const BASE = process.argv[2] ?? "http://localhost:3000";
const HOOK = "http://127.0.0.1:4555/hooks/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : fail++; console.log(`${ok ? "✅" : "❌"} ${name}${extra ? "  — " + extra : ""}`); };
function client() {
  let cookie = "";
  const raw = async (path, method = "GET", body, headers = {}) => {
    const isBuf = body instanceof Uint8Array;
    const r = await fetch(BASE + path, { method, headers: { ...(isBuf ? {} : { "content-type": "application/json" }), cookie, ...headers }, body: body ? (isBuf ? body : JSON.stringify(body)) : undefined, redirect: "manual" });
    const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
    return r;
  };
  const api = async (path, method = "GET", body, headers) => {
    const r = await raw(path, method, body, headers);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(`${method} ${path} → ${r.status} ${j.error}`), { status: r.status, body: j });
    return j;
  };
  return { api, raw };
}
async function until(name, fn, timeout = 150000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const v = await fn(); if (v) { check(name, true); return v; } await sleep(1000); }
  check(name, false); throw new Error("timeout: " + name);
}
async function setup(label) {
  const c = client();
  await c.api("/api/auth/signup", "POST", { email: `${label}-${Date.now()}@test.local`, password: "password123", name: label });
  await c.api("/api/workspace", "POST");
  const ob = await c.api("/api/onboarding", "POST", { kind: "company", name: `${label} 컴퍼니`, goal: "웹 서비스 만들기" });
  let r = ob;
  for (let i = 0; i < 6 && !r.org; i++) r = await c.api("/api/onboarding/answer", "POST", { sessionId: ob.sessionId, text: r.choices?.[0] ?? "좋아요" });
  await c.api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org: r.org });
  await until(`${label}: 모두 자리에 앉음`, async () => (await c.api("/api/office/state")).bots.every((b) => b.activity === "idle"), 90000);
  return c;
}
const got = async () => (await (await fetch(HOOK + "_got")).json()).hooks;
const errOf = async (p) => { try { await p; return null; } catch (e) { return e; } };

const A = await setup("v14a");
const B = await setup("v14b");
let st = await A.api("/api/office/state");
const lead = st.bots.find((b) => b.role === "lead");
const members = st.bots.filter((b) => b.role === "member");
const writer = members.find((m) => !/개발|QA|검수/.test(m.field ?? "")) ?? members[0];
const dev = members.find((m) => /개발/.test(m.field ?? ""));

// ───── 1) 팀원 모습 · 사진 ─────
await A.api(`/api/bots/${writer.id}`, "PATCH", { avatar: 1000 + 3 * 1 + 7 * 12 });
check("모습 저장", (await A.api(`/api/bots/${writer.id}`)).bot.avatar === 1087);
check("모습 범위 밖은 거절", (await errOf(A.api(`/api/bots/${writer.id}`, "PATCH", { avatar: 99999999 })))?.status === 400);
// 1×1 PNG
const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==", "base64"));
const ph = await A.api(`/api/bots/${writer.id}/photo`, "POST", png, { "content-type": "image/png" });
const av = (await A.api(`/api/bots/${writer.id}`)).bot.avatar;
check("사진 올리면 avatar가 음수", av < 0, String(av));
const img = await A.raw(`/api/avatars/${-av}`);
check("사진 받기 (png)", img.status === 200 && img.headers.get("content-type") === "image/png");
check("다른 회사는 사진을 못 봄", (await B.raw(`/api/avatars/${-av}`)).status === 404);
check("그림이 아닌 파일은 거절", (await errOf(A.api(`/api/bots/${writer.id}/photo`, "POST", Uint8Array.from(Buffer.from("<svg onload=alert(1)>")), { "content-type": "image/png" })))?.status === 400);
await A.api(`/api/bots/${writer.id}`, "PATCH", { avatar: 1001 });
check("모습을 다시 고르면 사진은 지워짐", (await A.raw(`/api/avatars/${-av}`)).status === 404);
void ph;

// ───── 2) 문서 양식 ─────
const TPL = "# (제목)\n\n## 가. 핵심 요약\n(한 줄)\n\n## 나. 세부 표\n| 항목 | 값 |\n|---|---|\n| (항목) | (값) |\n\n## 다. 결론\n(결론)";
await A.api(`/api/bots/${writer.id}`, "PATCH", { doc_template: TPL });
check("양식 저장", (await A.api(`/api/bots/${writer.id}`)).bot.doc_template === TPL);
check("8000자 넘는 양식은 거절", (await errOf(A.api(`/api/bots/${writer.id}`, "PATCH", { doc_template: "가".repeat(8001) })))?.status === 400);
check("없는 파일을 양식으로 고르면 404", (await errOf(A.api(`/api/bots/${writer.id}`, "PATCH", { template_file_id: "00000000-0000-4000-8000-000000000000" })))?.status === 404);
await A.api(`/api/bots/${lead.id}/messages`, "POST", { text: `${writer.name}에게 이번 달 시장 조사 보고서 맡겨줘` });
const tTask = await until("양식 쓰는 팀원에게 일이 감", async () => (await A.api("/api/office/state")).tasks.find((t) => t.owner_id === writer.id && t.deliverable_id), 150000);
const doc = await A.api(`/api/deliverables/${tTask.deliverable_id}`);
check("결과물이 양식 제목 순서를 따름", /가\. 핵심 요약[\s\S]*나\. 세부 표[\s\S]*다\. 결론/.test(doc.content), doc.content.slice(0, 80).replace(/\n/g, " "));
const wdet = await A.api(`/api/bots/${writer.id}`);
check("작업 기록에 '문서 양식' 표시", JSON.stringify(wdet.sessions).includes("문서 양식"));
// 파일 양식
const up = await A.api(`/api/files?name=${encodeURIComponent("우리양식.md")}`, "POST", Uint8Array.from(Buffer.from("# 회사 양식\n\n## ① 배경\n## ② 제안\n")), { "content-type": "text/markdown" });
await A.api(`/api/bots/${writer.id}`, "PATCH", { doc_template: null, template_file_id: up.file.id });
const w2 = (await A.api(`/api/bots/${writer.id}`)).bot;
check("파일 양식 고르기", w2.template_file_id === up.file.id && w2.template_file_name === "우리양식.md" && !w2.doc_template);
await A.api(`/api/files/${up.file.id}`, "DELETE");
check("양식 파일을 지우면 양식도 풀림", !(await A.api(`/api/bots/${writer.id}`)).bot.template_file_id);
check("다른 회사 팀원 양식은 못 고침", (await errOf(B.api(`/api/bots/${writer.id}`, "PATCH", { doc_template: "x" })))?.status === 404);

// ───── 3) 터미널 기록 ─────
if (dev) {
  const term = await A.api(`/api/bots/${dev.id}/terminal`);
  check("터미널 기록 API", Array.isArray(term.runs) && "live" in term);
  check("다른 회사 터미널은 못 봄", (await errOf(B.api(`/api/bots/${dev.id}/terminal`)))?.status === 404);
  const health = await (await fetch(BASE + "/api/health")).json();
  if (health.sandbox === "ok") {
    await A.api(`/api/bots/${lead.id}/messages`, "POST", { text: `${dev.name}에게 덧셈 함수 만들어 달라고 해줘` }).catch(() => {});
    await until("개발 일을 하면 터미널에 명령이 쌓임", async () => (await A.api(`/api/bots/${dev.id}/terminal`)).runs.some((r) => r.command && (r.stdout || r.stderr)), 200000).catch(() => {});
  } else console.log("   (샌드박스 꺼짐: 터미널 실행 기록은 건너뜀)");
}

// ───── 4) 외부 앱 연동: 슬랙 ─────
check("처음엔 연결 없음", (await A.api("/api/integrations")).integrations.length === 0);
check("슬랙이 아닌 주소는 거절", (await errOf(A.api("/api/integrations", "POST", { kind: "slack", url: "https://evil.example.com/services/x" })))?.status === 400);
check("슬랙이 거절하면 저장 안 함", (await errOf(A.api("/api/integrations", "POST", { kind: "slack", url: HOOK + "bad" })))?.status === 400);
const before = (await got()).length;
await A.api("/api/integrations", "POST", { kind: "slack", url: HOOK + "T000/B000/aaaabbbbcccc", channel: "#팀" });
let ints = (await A.api("/api/integrations")).integrations;
check("슬랙 연결됨 (확인 메시지 감)", ints[0]?.kind === "slack" && (await got()).length === before + 1);
check("화면에는 주소 끝 4자리만", ints[0].hint === "••••cccc" && !JSON.stringify(ints).includes("T000"));
check("다른 회사에는 안 보임", (await B.api("/api/integrations")).integrations.length === 0);
const raw = await (await fetch(BASE + "/api/integrations", { headers: {} })).status;
check("로그인 없이 목록 못 봄", raw === 401);
await A.api("/api/integrations/slack", "PATCH", { test: true });
check("시험 알림", (await got()).some((h) => /시험 알림/.test(h.body.text)));
// 메일: 닫힌 포트면 이유를 알려 주고 저장 안 함
const me = await errOf(A.api("/api/integrations", "POST", { kind: "email", preset: "custom", host: "127.0.0.1", port: 2, user: "me@test.local", pass: "abcd efgh" }));
check("메일 서버에 못 닿으면 이유를 알려 줌", me?.status === 400 && /닿지 못했|보내지 못했/.test(me.body.error), me?.body?.error);
check("메일 주소 모양 검사", (await errOf(A.api("/api/integrations", "POST", { kind: "email", preset: "gmail", user: "not-mail", pass: "abcdabcd" })))?.status === 400);
// 카카오: 키 저장 + 로그인 주소
const kk = await A.api("/api/integrations", "POST", { kind: "kakao", rest_key: "0123456789abcdef0123" });
check("카카오 로그인 주소", /^https:\/\/kauth\.kakao\.com\/oauth\/authorize\?/.test(kk.next) && kk.next.includes("scope=talk_message") && kk.next.includes("state="));
check("카카오는 로그인 전엔 ready 아님", (await A.api("/api/integrations")).integrations.find((x) => x.kind === "kakao")?.ready === false);
const cb = await A.raw("/api/integrations/kakao/callback?code=x&state=forged.sig");
check("위조한 state는 막힘", cb.status === 303 && (cb.headers.get("location") ?? "").includes("kakao=fail"));
await A.api("/api/integrations/kakao", "DELETE");

// ───── 5) 결재 뒤 실제 발송 (슬랙) ─────
const n0 = (await got()).length;
await A.api(`/api/bots/${lead.id}/messages`, "POST", { text: "고객에게 보낼 신제품 안내 메일 써서 보내줘" });
const ap = await until("외부 발송 결재 요청이 옴", async () => (await A.api("/api/office/state")).approvals.find((a) => a.kind === "external_email"), 200000);
check("결재 요청 알림이 슬랙으로 감", (await got()).slice(n0).some((h) => /결재할 일/.test(h.body.text)));
const n1 = (await got()).length;
await A.api(`/api/approvals/${ap.id}`, "POST", { approve: true, send: { slack: true } });
await until("승인하면 결과물이 슬랙으로 감", async () => (await got()).slice(n1).some((h) => h.body.text?.length > 40 && !/결재할 일/.test(h.body.text)), 30000);
await until("팀장이 '보냈어요' 보고", async () => JSON.stringify(await A.api(`/api/bots/${lead.id}/messages`)).includes("(으)로 보냈어요") || JSON.stringify(await A.api(`/api/bots/${lead.id}/messages`)).includes("보냈어요"), 30000);
check("잘못된 메일 주소로는 승인 못 함", (await errOf(A.api(`/api/approvals/${ap.id}`, "POST", { approve: true, send: { email: ["x"] } })))?.status === 400);

// ───── 6) 캘린더 ─────
await A.api("/api/calendar", "POST", { action: "add", title: "투자자 미팅", starts_at: "2027-01-10T15:00:00+09:00", minutes: 60 });
await A.api(`/api/bots/${lead.id}/messages`, "POST", { text: "12월 31일 오후 4시 송년회 일정 잡아줘" });
await until("팀장에게 말하면 일정이 들어감", async () => (await A.api("/api/calendar")).events.some((e) => e.title.includes("송년회")), 30000);
const ev = (await A.api("/api/calendar")).events;
check("일정 2개", ev.length === 2);
check("다른 회사는 일정 못 봄", (await B.api("/api/calendar")).events.length === 0);
const tok = await A.api("/api/calendar", "POST", { action: "token" });
check("구독 주소", /\/api\/calendar\/feed\/[\w-]{20,}\.ics$/.test(tok.url));
const feedPath = new URL(tok.url).pathname;
const ics = await fetch(BASE + feedPath);
const icsText = await ics.text();
check("구독 주소는 로그인 없이 열림 (ics)", ics.status === 200 && (ics.headers.get("content-type") ?? "").startsWith("text/calendar"));
check("ics에 일정이 있음", icsText.includes("BEGIN:VCALENDAR") && icsText.includes("SUMMARY:투자자 미팅") && icsText.includes("송년회") && icsText.includes("DTSTART:20270110T060000Z"));
check("틀린 토큰은 404", (await fetch(BASE + "/api/calendar/feed/" + "x".repeat(32) + ".ics")).status === 404);
const tok2 = await A.api("/api/calendar", "POST", { action: "token" });
check("새로 만들면 예전 주소는 막힘", (await fetch(BASE + feedPath)).status === 404 && (await fetch(BASE + new URL(tok2.url).pathname)).status === 200);
await A.api("/api/calendar", "POST", { action: "revoke" });
check("구독 막기", (await fetch(BASE + new URL(tok2.url).pathname)).status === 404);
await A.api(`/api/calendar/${ev[0].id}`, "DELETE");
check("일정 지우기", (await A.api("/api/calendar")).events.length === 1);
check("B가 A 일정을 못 지움", (await B.api(`/api/calendar/${ev[1].id}`, "DELETE"), (await A.api("/api/calendar")).events.length === 1));

console.log(`\n${pass} 통과 · ${fail} 실패`);
process.exit(fail ? 1 : 0);

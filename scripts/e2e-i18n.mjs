// v1.2 점검: 언어 고르기 (회사 언어 저장, 첫 가입 쿠키, AI 팀 답 언어, 화면 사전 AI 번역 + 캐시, 회사끼리 분리)
// 사용법: 서버 + 가짜 AI(4555)를 켠 상태에서
//   node scripts/e2e-i18n.mjs [http://localhost:3000] [http://localhost:4555/v1]
import { readFileSync } from "node:fs";
const BASE = process.argv[2] ?? "http://localhost:3000";
const FAKE = process.argv[3] ?? "http://localhost:4555/v1";
const EN = JSON.parse(readFileSync(new URL("../src/lib/i18n/en.json", import.meta.url), "utf8"));
const HANGUL = /[가-힣]/;

function client(extraCookie = "") {
  let cookie = "";
  async function raw(path, method = "GET", body) {
    const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", cookie: [cookie, extraCookie].filter(Boolean).join("; "), origin: BASE }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
    return { status: r.status, json: await r.json().catch(() => ({})) };
  }
  async function api(path, method = "GET", body) {
    const r = await raw(path, method, body);
    if (r.status >= 400) throw new Error(`${method} ${path} → ${r.status} ${r.json.error}`);
    return r.json;
  }
  return { raw, api };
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
async function makeCompany(c, label) {
  await c.api("/api/auth/signup", "POST", { email: `i18n-${label}-${Date.now()}@test.local`, password: "password123", name: "테스터" });
  await c.api("/api/workspace", "POST").catch(() => {});
  const ob = await c.api("/api/onboarding", "POST", { kind: "company", name: `${label} 컴퍼니`, goal: "온라인 꽃집 운영" });
  const pre = await c.api("/api/onboarding/preset", "POST", { sessionId: ob.sessionId }).catch(() => null);
  let org = pre?.org;
  if (!org) { let r = ob; for (let i = 0; i < 6 && !r.org; i++) r = await c.api("/api/onboarding/answer", "POST", { sessionId: ob.sessionId, text: r.choices?.[0] ?? "좋아요" }); org = r.org; }
  await c.api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org });
}

// ───── 0) 영어 사전 ─────
const total = Object.keys(EN).length;
const bad = Object.entries(EN).filter(([ko, en]) => JSON.stringify((ko.match(/\{\d+\}/g) ?? []).sort()) !== JSON.stringify((en.match(/\{\d+\}/g) ?? []).sort()));
check(`영어 사전 ${total}개, 빈칸 표시 모두 일치`, total > 900 && bad.length === 0);
check("영어 사전에 한글 없음", !Object.values(EN).some((v) => HANGUL.test(v)));

// ───── 1) 한국어 회사 (기본) ─────
const A = client();
await makeCompany(A, "ko");
check("기본 언어는 한국어", (await A.api("/api/settings")).language === "ko");
check("모르는 언어는 거절 (400)", (await A.raw("/api/settings", "PATCH", { language: "xx-bad" })).status === 400);
check("한국어·영어는 AI 번역 대상 아님 (400)", (await A.raw("/api/i18n", "POST", { lang: "en" })).status === 400);
check("번역 안 한 언어 사전은 404", (await A.raw("/api/i18n?lang=vi", "GET")).status === 404);

// ───── 2) 첫 가입 때 고른 언어 (쿠키) ─────
const B = client("orch_lang=en");
await makeCompany(B, "en");
check("가입 전에 영어를 골랐으면 회사 언어도 영어", (await B.api("/api/settings")).language === "en");

// ───── 3) 영어 회사: 엔진 메시지 + AI 지시 ─────
let st = await B.api("/api/office/state");
const leadB = st.bots.find((b) => b.role === "lead");
await until("모두 자리에 앉음", async () => (await B.api("/api/office/state")).bots.every((b) => b.activity !== "arriving"), 30000);
await B.api(`/api/bots/${leadB.id}/messages`, "POST", { text: "Write a short blog post about spring flowers" });
const replyB = await until("팀장 답장 (체험 모드)", async () => (await B.api(`/api/bots/${leadB.id}/messages?after=0`)).messages.find((m) => m.author === "bot"), 30000);
check(`체험 모드 팀장 답이 영어: "${replyB.content.slice(0, 70)}"`, !HANGUL.test(replyB.content));
await sleep(4000);
st = await B.api("/api/office/state");
const feedText = JSON.stringify(st.feed ?? []);
if (HANGUL.test(feedText)) console.log(feedText.slice(0, 600));
check(`활동 기록이 영어 (${(st.feed ?? []).length}줄)`, (st.feed ?? []).length > 0 && !HANGUL.test(feedText.replace(/"(name|title|field|bot_name|task_title)":"[^"]*"/g, "")));

// 가짜 AI 연결 후 AI에게 가는 지시에 언어 규칙이 붙는지
await B.api("/api/ai", "POST", { provider: "custom", key: "test-key-abcd1234", base_url: FAKE, model: "fake-model" });
await B.api(`/api/bots/${leadB.id}/messages`, "POST", { text: "Plan next week" });
await until("AI에게 '영어로 쓰세요' 규칙이 전달됨", async () => {
  const last = await fetch(FAKE.replace(/\/v1$/, "") + "/v1/_last").then((r) => r.json());
  return /Write every reply[\s\S]*English/.test(last.system) && /# Answer format/.test(last.system);
}, 30000);

// ───── 4) 화면 사전 AI 번역 ─────
const tr = await B.api("/api/i18n", "POST", { lang: "vi" });
check(`베트남어 사전 번역 (${tr.count}/${tr.total})`, tr.count === tr.total && tr.cached === false);
const sample = Object.entries(tr.dict).find(([ko]) => ko.includes("{0}"));
check(`번역에 빈칸 표시 유지: ${sample?.[1].slice(0, 50)}`, !!sample && sample[1].includes("{0}"));
const again = await B.api("/api/i18n", "POST", { lang: "vi" });
check("두 번째는 저장된 사전 사용 (AI 다시 안 부름)", again.cached === true && again.count === tr.count);
check("사전 내려받기", Object.keys((await B.api("/api/i18n?lang=vi")).dict).filter((k) => k !== "__tried").length === tr.count);
check("번역한 언어 목록에 vi", (await B.api("/api/i18n")).translated.includes("vi"));
await B.api("/api/settings", "PATCH", { language: "vi" });
check("회사 언어를 베트남어로", (await B.api("/api/settings")).language === "vi");

// ───── 5) 회사끼리 분리 ─────
check("다른 회사에서는 베트남어 사전이 안 보임", (await A.raw("/api/i18n?lang=vi", "GET")).status === 404);
check("다른 회사 언어는 그대로 한국어", (await A.api("/api/settings")).language === "ko");

console.log(`\n결과: ${pass}개 통과, ${fail}개 실패`);
process.exit(fail ? 1 : 0);

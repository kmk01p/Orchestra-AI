// 참고 디자인 검사: 웹 화면을 맡으면 사이트를 직접 열어 재고, 하나를 골라 그 기준과 사진으로 만드는지
//   PLAYWRIGHT=/경로/playwright node scripts/e2e-design.mjs http://localhost:3210 http://localhost:4555/v1 [그림 폴더] [cdp 주소]
//   서버: ORCH_PHOTO_API=http://127.0.0.1:4555/photos-api/ ALLOW_PRIVATE_AI_URLS=1 (실행파일은 ORCH_LOOK_LOCAL=1도)
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? "playwright");
const BASE = process.argv[2] ?? "http://localhost:3210", AI = process.argv[3] ?? "http://localhost:4555/v1", OUT = process.argv[4], CDP = process.argv[5];
const FAKE = AI.replace(/\/v1$/, "").replace("localhost", "127.0.0.1");
let ok = 0, bad = 0;
const t = (name, cond, extra = "") => { cond ? ok++ : bad++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : ` ${typeof extra === "string" ? extra.slice(0, 1500) : JSON.stringify(extra)?.slice(0, 1500)}`}`); };
const api = async (path, method = "GET", body) => { const r = await fetch(BASE + path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${path} ${j.error ?? r.status}`); return j; };
const until = async (fn, ms = 90000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) return null; await new Promise((r) => setTimeout(r, 500)); } };
const next = (match, x) => fetch(`${AI}/_next`, { method: "POST", body: JSON.stringify({ match, ...x }) });
const fixture = readFileSync(new URL("./fixtures/sport-shop.md", import.meta.url), "utf8");

for (const p of (await api("/api/projects")).projects) await api(`/api/projects/${p.id}`, "DELETE");
const { id } = await api("/api/projects", "POST");
await api("/api/i18n", "PUT", { language: "ko" }).catch(() => {});
const ob = await api("/api/onboarding", "POST", { kind: "company", name: "달림", goal: "스포츠웨어 쇼핑몰", field: "온라인 쇼핑몰" });
const { org } = await api("/api/onboarding/preset", "POST", { sessionId: ob.sessionId });
await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org: { ...org, org_name: "달림" } });
await until(async () => { const r = await api("/api/suggestions"); return r.items.length > 2 && !r.pending; });
await api("/api/ai", "POST", { provider: "custom", base_url: AI, key: "", model: "fake-small" });
await until(async () => (await api("/api/office/state")).bots.every((b) => b.activity === "idle"));

const find = { is_web: true, sites: [{ name: "막힌몰", url: `${FAKE}/ref/denied` }, { name: "무브", url: `${FAKE.replace("127.0.0.1", "localhost")}/ref/sport` }], query: "sportswear shop" };
const plan = { pick: 1, reason: "사진이 크고 여백이 넉넉해서 스포츠웨어에 잘 어울려요.", look: "가는 큰 글씨와 꽉 찬 사진", colors: "--bg #fff; --ink #140f0f; --bone #efeeec", fonts: "Pretendard", sections: ["꽉 찬 사진", "두 칸 사진", "새 상품 네 칸", "모임 안내"], photos: [{ q: "woman running", use: "첫 화면 큰 사진", shape: "wide" }, { q: "yoga leggings", use: "상품", shape: "tall" }, { q: "sport hoodie", use: "상품", shape: "tall" }] };
const ask = async (title, brief) => {
  const st = await api("/api/office/state"), lead = st.bots.find((b) => b.role === "lead"), m = st.bots.find((b) => b.role === "member" && !/QA|검수/.test(b.field ?? ""));
  await next("내 팀원", { answer: { reply: "맡길게요", action: "delegate", project: "쇼핑몰", remember: [], steps: [{ member: m.name, title, brief, tier: "coding", approval_kind: "none", approval_summary: "", together: false }] } });
  await api(`/api/bots/${lead.id}/messages`, "POST", { text: brief });
  const task = await until(async () => (await api("/api/office/state")).tasks.find((x) => x.title === title && x.deliverable_id));
  return { m, doc: task && await api(`/api/deliverables/${task.deliverable_id}`) };
};
const asked = async () => (await (await fetch(`${AI}/_systems`)).json()).systems;

// 1) 처음 만드는 화면
await next("화면을 만들기 전에 참고할 실제 사이트를", { answer: find });
await next("거의 그대로 우리 화면으로 옮기는 설계도", { answer: plan });
await next("실무 워커", { text: fixture });
const { m, doc } = await ask("쇼핑몰 첫 화면 만들기", "스포츠웨어 쇼핑몰 웹페이지를 만들어 줘");
t("결과물이 나온다", !!doc);
let sys = await asked();
const w = sys.find((s) => s.includes("실무 워커") && s.includes("## 디자인 기준: 무브"));
t("고른 사이트가 디자인 기준으로 팀원에게 간다", !!w, sys.filter((s) => s.includes("실무 워커")).at(-1)?.slice(-1500));
t(CDP ? "사이트를 진짜 창으로 열어 잰 값이 들어간다" : "사이트의 CSS에서 읽은 값이 들어간다", CDP ? /직접 열어 잰 값[\s\S]*Saans 100px[\s\S]*한 줄 4개, 사이 12px/.test(w ?? "") : /CSS에서 읽은 값[\s\S]*#140f0f/.test(w ?? ""), w?.slice(-2500));
t("사진 목록은 짧은 이름으로 간다", /photos\/1\.jpg: 첫 화면 큰 사진/.test(w ?? "") && !/stocksnap/.test(w ?? ""));
const pics = [...(doc?.content ?? "").matchAll(/https:\/\/cdn\.stocksnap\.io\/[^"')\s]+/g)].map((x) => x[0]);
t("결과물에는 진짜 사진 주소가 들어간다", pics.length === 7 && !/photos\/\d/.test(doc.content), pics);
t("무료 사진(CC0)만 쓰고 어울리지 않는 사진은 뺀다", !pics.some((p) => /-[34]\.jpg/.test(p)), pics);
t("큰 사진 자리에는 가로로 긴 사진이 간다", /-wide-1\.jpg/.test(pics[0] ?? ""), pics);
t("참고한 사이트와 까닭을 끝에 적는다", /## 참고한 디자인\n\[무브\]\(http:\/\/localhost:\d+\/ref\/sport\)\n\n사진이 크고/.test(doc?.content ?? ""), doc?.content.slice(-600));
const ev = JSON.stringify((await api(`/api/bots/${m.id}`)).sessions);
t("막힌 사이트는 건너뛰고 기록에 남긴다", ev.includes("열지 못한 사이트: 막힌몰") && ev.includes("디자인을 살펴봄: 무브"), ev);
await until(async () => (await asked()).some((s) => s.includes("독립 검수자") && s.includes("## 디자인 기준: 무브")), 40000);
t("검수자도 디자인 기준으로 본다", (await asked()).some((s) => s.includes("독립 검수자") && s.includes("## 디자인 기준: 무브")));

// 2) 같은 프로젝트의 다음 화면은 같은 사이트를 이어서 쓴다
const count = (l) => l.filter((s) => s.includes("화면을 만들기 전에 참고할 실제 사이트를")).length, c1 = count(await asked());
await next("실무 워커", { text: fixture });
await ask("장바구니 화면 만들기", "장바구니 웹페이지 화면을 만들어 줘");
sys = await asked();
t("다음 화면은 같은 사이트를 따르고 다시 찾지 않는다", count(sys) === c1 && sys.filter((s) => s.includes("실무 워커") && s.includes("## 디자인 기준: 무브")).length >= 2, `${c1} ${count(sys)}`);
// 3) 웹 화면이 아닌 일에는 끼어들지 않는다
await ask("시장 정리", "스포츠웨어 고객층을 표로 정리해 줘");
t("글 쓰는 일에는 디자인을 찾지 않는다", count(await asked()) === c1 && !(await asked()).filter((s) => s.includes("실무 워커")).at(-1).includes("## 디자인 기준"));

// 4) 화면으로 본다 (사진은 가짜 그림으로 대신한다)
const b = CDP ? await chromium.connectOverCDP(CDP) : await chromium.launch();
const page = CDP ? b.contexts()[0].pages()[0] : await b.newPage({ viewport: { width: 1360, height: 860 }, locale: "ko-KR" });
page.setDefaultTimeout(12000);
await page.route("https://cdn.stocksnap.io/**", (r) => { const wide = r.request().url().includes("wide"), c = wide ? "#8a7a6c,#3a4a52" : "#c9b8a8,#8b98a0"; r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="${wide ? 1600 : 900}" height="1200"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${c.split(",")[0]}"/><stop offset="1" stop-color="${c.split(",")[1]}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>` }); });
await page.goto(BASE);
await page.evaluate(() => { localStorage.setItem("orchestra.lang", "ko"); localStorage.setItem("orchestra.tour21", "1"); });
await api(`/api/projects/${id}/open`, "POST");
await page.goto(`${BASE}/office`);
await page.getByRole("button", { name: "결과물", exact: true }).first().click();
await page.locator(".libopen", { hasText: "첫 화면" }).first().click();
await page.locator(".sitestage[aria-busy=false]").waitFor();
const f = page.frameLocator(".sitestage iframe");
t("사진이 실행 화면에 뜬다", await until(() => f.locator(".hero img").evaluate((i) => i.naturalWidth === 1600), 6000));
t("결과물 창에 참고한 디자인이 보인다", await page.getByRole("link", { name: "참고한 디자인: 무브" }).isVisible());
await f.locator("[data-i]").first().evaluate((e) => e.click());
t("만든 화면이 움직인다", await f.locator("#n").textContent() === "1");
if (OUT) await page.screenshot({ path: `${OUT}/design.png` });
console.log(`\n${ok} 통과, ${bad} 실패`);
process.exit(bad ? 1 : 0);

// 결과물 실행 화면 검사: 팀원이 쓴 웹페이지 결과물이 코드가 아니라 실제 화면으로 뜨고 눌러지는지
//   설치형(ORCH_DATA_DIR)에서: PLAYWRIGHT=/경로/playwright node scripts/e2e-preview.mjs http://localhost:3210 http://localhost:4555/v1 [그림 폴더]
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? "playwright");
const BASE = process.argv[2] ?? "http://localhost:3210", AI = process.argv[3] ?? "http://localhost:4555/v1", OUT = process.argv[4];
let ok = 0, bad = 0;
const t = (name, cond, extra = "") => { cond ? ok++ : bad++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : ` ${typeof extra === "string" ? extra : JSON.stringify(extra)?.slice(0, 500)}`}`); };
const api = async (path, method = "GET", body) => { const r = await fetch(BASE + path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${path} ${j.error ?? r.status}`); return j; };
const until = async (fn, ms = 60000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) return null; await new Promise((r) => setTimeout(r, 400)); } };
const fx = (n) => readFileSync(new URL(`./fixtures/${n}.md`, import.meta.url), "utf8");

const NAMES = ["sleek-mall", "js-shop", "tailwind", "react-shop", "next-shop", "react-one", "react-cra"];

// 1) 팀을 만들고, 팀원이 두 쇼핑몰을 결과물로 내게 한다
for (const p of (await api("/api/projects")).projects) await api(`/api/projects/${p.id}`, "DELETE");
const { id } = await api("/api/projects", "POST");
await api("/api/i18n", "PUT", { language: "ko" }).catch(() => {});
const ob = await api("/api/onboarding", "POST", { kind: "company", name: "옷가게", goal: "패션 쇼핑몰", field: "온라인 쇼핑몰" });
const { org } = await api("/api/onboarding/preset", "POST", { sessionId: ob.sessionId });
await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org: { ...org, org_name: "옷가게" } });
const road = await until(async () => { const r = await api("/api/suggestions"); return r.items.length > 2 && !r.pending && r; });
await api("/api/ai", "POST", { provider: "custom", base_url: AI, key: "", model: "fake-small" });
for (const [i, n] of NAMES.entries()) {
  await fetch(`${AI}/_next`, { method: "POST", body: JSON.stringify({ match: "실무 워커", text: fx(n) }) });
  await api(`/api/suggestions/${road.items[i].id}`, "POST", {});
  await until(async () => (await api("/api/library")).items.length > i);
}
const items = (await until(async () => { const l = (await api("/api/library")).items; return l.length >= NAMES.length && l; })) ?? [];
const docs = await Promise.all(items.map((x) => api(`/api/deliverables/${x.id}`).then((d) => ({ ...d, kind: x.kind }))));
const mall = docs.find((d) => d.content.includes("Sleek Mall")), shop = docs.find((d) => d.content.includes("하루옷장")), tw = docs.find((d) => d.content.includes("모양 견본 셋")), rx = docs.find((d) => d.content.includes("리액트 모양")), nx = docs.find((d) => d.content.includes("넥스트 모양")), cra = docs.find((d) => d.content.includes("예전 방식 견본")), one = docs.find((d) => d.content.includes("한 장 견본"));
t("웹페이지 결과물이 '코드·화면'으로 분류된다", mall?.kind === "code" && shop?.kind === "code", items);
const sys = (await (await fetch(`${AI}/_systems`)).json()).systems;
t("팀원에게 바로 열리는 웹페이지로 쓰라고 알려 준다", sys.some((s) => s.includes("실무 워커") && s.includes("[실행 화면]") && s.includes("```file:index.html")));

// 2) 화면에서 열어 본다
const b = await chromium.launch(), page = await b.newPage({ viewport: { width: 1360, height: 860 }, locale: "ko-KR" });
page.setDefaultTimeout(12000);
const fails = []; page.on("pageerror", (e) => fails.push(e.message));
await page.addInitScript(() => { if (window === top) { localStorage.setItem("orchestra.lang", "ko"); localStorage.setItem("orchestra.tour21", "1"); } });
await api(`/api/projects/${id}/open`, "POST");
const shot = (n) => OUT && page.screenshot({ path: `${OUT}/${n}.png` });
const open = async (d) => { await page.goto(`${BASE}/office`); await page.getByRole("button", { name: "결과물", exact: true }).first().click(); await page.locator(".libopen", { hasText: d === shop ? "장바구니가 이어지는" : d === tw ? "모양 견본 셋" : d === rx ? "리액트 모양" : d === nx ? "넥스트 모양" : d === one ? "한 장 견본" : d === cra ? "예전 방식 견본" : "Include this snippet" }).first().click(); await page.locator(".sitestage[aria-busy=false]").waitFor(); return page.frameLocator(".sitestage iframe"); };
const settle = () => page.locator(".sitestage[aria-busy=false]").waitFor();
const css = (l, p) => l.evaluate((e, k) => getComputedStyle(e)[k], p);

const seen = (l) => l.waitFor({ timeout: 4000 }).then(() => true, () => false);

let f = await open(mall);
t("코드가 아니라 실행 화면이 먼저 뜬다", await f.getByText("Discover Modern Style").isVisible() && !(await page.locator(".modal .md").count()));
t("나뉜 머리글·바닥글이 끼워진다", await f.getByRole("link", { name: "Sleek Mall" }).isVisible() && await f.getByText("All rights reserved").count() === 1);
await page.waitForTimeout(400);
t("Tailwind(@apply 포함)가 실제 모양으로 바뀐다", await css(f.locator("section").first(), "backgroundColor") === "rgb(13, 110, 253)" && await css(f.locator(".btn-outline").last(), "display") === "inline-flex", await css(f.locator("section").first(), "backgroundColor"));
t("없는 그림은 회색 자리 그림으로", await until(() => f.locator(".card-img").first().evaluate((i) => i.naturalWidth > 100), 4000));
await shot("mall-home");
await f.getByRole("link", { name: "Shop Now" }).click(); await settle();
t("버튼을 누르면 다음 페이지로 간다", await f.getByText("Product Catalog").isVisible() && await page.locator(".sitepick").inputValue() === "catalog.html");
await shot("mall-catalog");
await page.setViewportSize({ width: 1100, height: 760 }); await page.waitForTimeout(300);
await f.getByPlaceholder("Search…").evaluate((e) => e.scrollIntoView({ inline: "end" })); await f.getByPlaceholder("Search…").focus();
t("좁은 창에서 줄여 보여도 화면이 옆으로 밀리지 않는다", await page.locator(".sitestage").evaluate((e) => { e.scrollLeft = 80; const a = e.getBoundingClientRect(), i = e.querySelector("iframe").getBoundingClientRect(); return e.scrollLeft === 0 && Math.abs(a.left - i.left) < 3 && Math.abs(a.right - i.right) < 4; }));
await page.setViewportSize({ width: 1360, height: 860 }); await page.waitForTimeout(200);
await page.locator(".sitepick").selectOption("checkout.html"); await settle();
await f.getByRole("button", { name: "Place Order" }).click();
t("주문 폼은 실제로 보내지 않고 알려 준다", await seen(page.locator(".sitenote")));
await page.locator(".sitepick").selectOption("cart.html"); await settle(); await page.waitForTimeout(300); await shot("mall-cart");
await page.getByRole("button", { name: "휴대폰 화면" }).click(); await page.waitForTimeout(300);
await f.getByRole("button", { name: "Menu" }).click();
t("휴대폰 화면과 메뉴 버튼이 움직인다", await f.locator("#mobile-menu").isVisible());
await shot("mall-phone");
t("화면에 오류가 없다", await page.locator(".siteerr").count() === 0, await page.locator(".siteerr").allTextContents());
await page.getByRole("button", { name: "코드와 설명" }).click();
t("코드와 설명도 그대로 볼 수 있다", await page.locator(".modal .md").getByText("Implementation Notes").isVisible());

f = await open(shop);
t("스크립트로 그린 목록과 CSS", await f.locator(".add").count() === 2 && await css(f.locator(".add").first(), "backgroundColor") === "rgb(20, 30, 40)" && await css(f.locator("body"), "backgroundColor") === "rgb(250, 240, 230)");
await f.locator(".add").first().click(); await f.locator(".add").nth(1).click();
await f.locator("#cartlink").click(); await settle();
t("담은 물건이 장바구니 페이지로 이어진다 (localStorage·모듈)", await until(async () => (await f.locator("#sum").textContent()) === "91000원", 5000), await f.locator("#sum").textContent());
t("주소 뒤의 값(?from=)과 데이터 파일(fetch)", await f.locator("#from").textContent() === "home" && await until(async () => (await f.locator("#info").textContent()).includes("무료 배송"), 5000));
await f.locator("#home").click(); await settle();
t("코드로 옮기는 페이지 이동(location.href)", await f.locator("#n").textContent() === "2");
await f.locator("#ext").click();
t("바깥 주소는 열지 않고 알려 준다", await seen(page.locator(".sitenote", { hasText: "example.com" })));
await f.locator("#gone").click();
t("없는 페이지도 알려 준다", await seen(page.locator(".sitenote", { hasText: "about.html" })));
await page.getByRole("button", { name: "뒤로" }).click(); await settle();
t("뒤로 가기", await f.locator("#sum").isVisible());

f = await open(tw);
const bg = (id, want) => until(async () => (await css(f.locator(id), "backgroundColor")) === want, 5000);
t("Tailwind CDN + 화면 안 설정, 스크립트가 나중에 그린 클래스", await bg("#a", "rgb(1, 2, 3)") && await bg("#late", "rgb(34, 197, 94)"));
await page.locator(".sitepick").selectOption("v4.html"); await settle();
t("Tailwind 4 (@theme)", await bg("#b", "rgb(4, 5, 6)") && await css(f.locator("#b"), "paddingTop") === "16px");
await page.locator(".sitepick").selectOption("bad.html"); await settle();
t("없는 클래스를 @apply 해도 나머지는 살아 있다", await bg("#c", "rgb(7, 8, 9)") && await css(f.locator("#c"), "paddingTop") === "16px");

// 리액트: 설치·빌드·인터넷 없이
const errs = () => page.locator(".siteerr li").allTextContents();
f = await open(rx);
t("리액트 앱(Vite·TypeScript·라우터)이 화면으로 뜬다", await seen(f.locator("#home")) && await until(async () => await f.locator(".add").count() === 2, 5000), await errs());
t("리액트에서도 Tailwind·CSS 모듈·아이콘·차트", await bg("#app", "rgb(15, 23, 42)") && await css(f.locator("header"), "borderBottomColor") === "rgb(9, 8, 7)" && await f.locator("#cart svg.lucide").count() === 1 && await f.locator("svg.recharts-surface").count() > 0);
t("빠진 부품(ui/button)도 모양을 갖추고, 앱에 없는 패키지는 알려 준다", await css(f.locator(".add").first(), "backgroundColor") === "rgb(17, 24, 39)" && (await errs()).length === 1 && (await errs())[0].includes("swiper/react"), await errs());
await shot("react-home");
await f.locator(".add").first().click(); await f.locator(".add").nth(1).click(); await f.locator("#cart").click();
t("리액트 안에서 담기와 페이지 이동", await f.locator("#sum").textContent() === "91,000원" && await until(async () => await page.locator(".sitepick").inputValue() === "@app/cart", 3000));
await page.getByRole("button", { name: "뒤로" }).click();
t("리액트 안에서 뒤로 가기", await seen(f.locator(".add").first()));
await page.locator(".sitepick").selectOption("@app/cart"); await settle();
t("새로 띄워도 담은 물건이 남는다", await until(async () => await f.locator("#sum").textContent() === "91,000원", 5000));
await f.locator("#go").click(); t("코드로 옮기는 이동(useNavigate)", await seen(f.locator(".add").first()));
f = await open(nx);
t("Next.js: 서버 화면(async)·레이아웃·그림", await seen(f.locator(".item").first()) && await f.locator("#shell #home").count() === 1 && await bg("#shell", "oklch(0.97 0.001 106.424)"), [await errs(), await css(f.locator("#shell"), "backgroundColor").catch(() => "")]);
await f.locator(".item").nth(1).click();
t("Next.js: 주소에 번호가 든 페이지", await until(async () => await f.locator("#pid").textContent() === "상품 2", 5000));
await f.locator("#plus").click(); t("Next.js: 버튼이 움직인다", await until(async () => await f.locator("#plus").textContent() === "수량 1", 3000));
await f.locator("#back").click(); t("Next.js: useRouter 이동", await seen(f.locator(".item").first()) && (await errs()).length === 0, await errs());
f = await open(one);
await page.locator(".sitepick").selectOption("@app/"); await settle();
await f.locator(".buy").click(); t("파일 이름도 내보내기도 없는 리액트 코드", await f.locator("#cnt").textContent() === "1" && await bg("#one", "rgb(3, 2, 1)"), await errs());
await page.locator(".sitepick").selectOption("old.html"); await settle();
await f.locator("#cdn").click(); t("CDN + 바벨로 쓴 리액트 페이지", await f.locator("#cdn").textContent() === "눌림 1" && (await errs()).length === 0, await errs());

f = await open(cra);
await f.locator("#radd").click();
t("예전 방식(ReactDOM.render)·Redux·styled-components", await f.locator("#rn").textContent() === "1" && await bg("#box", "rgb(11, 12, 13)") && await css(f.locator(".t"), "color") === "rgb(1, 200, 3)", await errs());
t("끊긴 파일이 있어도 나머지는 뜨고, 어느 파일인지 알려 준다", (await errs()).some((e) => e.includes("src/Broken.jsx")), await errs());
await f.locator("#fin").click(); t("createBrowserRouter 이동", await seen(f.locator("#done")));

// 3) 안전: 실행 화면은 앱에 손댈 수 없다
await open(shop);
const inner = page.frames().find((x) => x.url().includes("/preview/frame"));
const safe = await inner.evaluate(async (base) => {
  const r = {};
  try { r.dom = !!parent.document.body; } catch { r.dom = false; }
  try { r.api = await new Promise((ok) => { const x = new XMLHttpRequest(); x.onload = () => ok(true); x.onerror = () => ok(false); x.open("GET", `${base}/api/projects`); x.send(); }); } catch { r.api = false; }
  r.origin = self.origin;
  return r;
}, BASE);
t("실행 화면은 앱 화면·자료를 읽지 못한다", !safe.dom && !safe.api && safe.origin === "null", safe);
const h = await fetch(`${BASE}/preview/frame`), h2 = await fetch(`${BASE}/`);
t("칸의 보안 규칙(sandbox·연결 금지)과 앱의 규칙", /sandbox allow-scripts/.test(h.headers.get("content-security-policy")) && /connect-src 'none'/.test(h.headers.get("content-security-policy")) && h2.headers.get("x-frame-options") === "DENY" && /frame-ancestors 'none'/.test(h2.headers.get("content-security-policy")));
t("앱 화면에 오류 없음", fails.length === 0, fails);
await b.close();
console.log(`\n${ok} 통과, ${bad} 실패`);
process.exit(bad ? 1 : 0);

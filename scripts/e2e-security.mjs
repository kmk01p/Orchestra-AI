// 보안 점검: 외부 사이트 요청 차단, 보안 헤더, 로그인 잠금, 계정 삭제
// 사용법: 서버를 켠 상태에서  node scripts/e2e-security.mjs [http://localhost:3000]
const BASE = process.argv[2] ?? "http://localhost:3000";
let pass = 0, fail = 0;
const check = (name, ok) => { ok ? pass++ : fail++; console.log(`${ok ? "✅" : "❌"} ${name}`); };
function client() {
  let cookie = "";
  return async (path, method = "GET", body, extra = {}) => {
    const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", cookie, origin: BASE, ...extra }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
    return { status: r.status, headers: r.headers, json: await r.json().catch(() => ({})) };
  };
}
const a = client();
const email = `sec-${Date.now()}@test.local`;
check("가입", (await a("/api/auth/signup", "POST", { email, password: "password123", name: "보안" })).status === 200);

// 1) 다른 사이트에서 보낸 요청
const evil = await a("/api/workspace", "POST", undefined, { origin: "https://evil.example" });
check(`다른 사이트 Origin → 403 (${evil.status})`, evil.status === 403);
const evil2 = await a("/api/workspace", "POST", undefined, { origin: "", "sec-fetch-site": "cross-site" });
check(`cross-site 표시 → 403 (${evil2.status})`, evil2.status === 403);
check("같은 사이트 요청은 통과", (await a("/api/workspace", "POST")).status < 400);

// 2) 보안 헤더
const page = await fetch(BASE + "/");
const h = (k) => page.headers.get(k) ?? "";
check("CSP: frame-ancestors 'none'", /frame-ancestors 'none'/.test(h("content-security-policy")));
check("X-Frame-Options DENY", h("x-frame-options") === "DENY");
check("nosniff", h("x-content-type-options") === "nosniff");
check("X-Powered-By 숨김", !page.headers.has("x-powered-by"));

// 3) 쿠키 속성
const c2 = await fetch(BASE + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ email, password: "password123" }) });
const sc = c2.headers.get("set-cookie") ?? "";
check("세션 쿠키 HttpOnly + SameSite=Lax", /httponly/i.test(sc) && /samesite=lax/i.test(sc));

// 4) 로그인 잠금 (같은 이메일로 계속 틀리면 막힘)
const b = client();
let locked = false;
for (let i = 0; i < 10; i++) { const r = await b("/api/auth/login", "POST", { email: "x" + email, password: "wrong-pass" }); if (r.status === 429) { locked = true; break; } }
check("비밀번호를 계속 틀리면 잠시 잠김 (429)", locked || process.env.AUTH_RATE_LIMIT === "off");

// 5) 계정 삭제
const wrong = await a("/api/me", "DELETE", { password: "nope-nope" });
check(`틀린 비밀번호로는 삭제 안 됨 (${wrong.status})`, wrong.status === 401 || wrong.status === 403 || wrong.status === 400);
const del = await a("/api/me", "DELETE", { password: "password123" });
check(`계정 삭제 (${del.status})`, del.status === 200);
const me = await a("/api/me");
check("삭제 뒤 로그인 풀림", !me.json.user);
const relog = await fetch(BASE + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json", origin: BASE, "x-forwarded-for": "10.9.9.9" }, body: JSON.stringify({ email, password: "password123" }) });
check(`삭제한 계정으로 로그인 불가 (${relog.status})`, relog.status === 401);

console.log(`\n결과: ${pass}개 통과, ${fail}개 실패`);
process.exit(fail ? 1 : 0);

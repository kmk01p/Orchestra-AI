import { NextResponse, type NextRequest } from "next/server";
import { isLocal } from "@/lib/mode";

// 다른 사이트에서 몰래 보낸 요청(CSRF) 막기: 데이터를 바꾸는 API 요청은 같은 주소에서 온 것만 받는다.
// (쿠키도 SameSite=Lax라 이중으로 막힌다. 스크립트·curl처럼 Origin이 없는 요청은 쿠키가 있어야만 동작한다.)
export function proxy(req: NextRequest) {
  // 로그인 없는 설치형: 이 컴퓨터 주소(localhost)로 온 것만 받는다. 다른 사이트가 주소를 바꿔 끼워 들어오는 것(DNS 리바인딩)도 막힌다.
  if (isLocal() && !localHost(req.headers.get("host")))
    return NextResponse.json({ error: "로그인 없는 설치형은 이 컴퓨터(localhost)에서만 열려요. 여러 사람이 쓰려면 AUTH_MODE=accounts 로 켜 주세요." }, { status: 403 });
  if (!req.nextUrl.pathname.startsWith("/api/")) return NextResponse.next();
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return NextResponse.next();
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (origin) {
    let ok = false;
    try { ok = new URL(origin).host === host; } catch { ok = false; }
    if (!ok) return NextResponse.json({ error: "다른 사이트에서 보낸 요청은 받을 수 없어요." }, { status: 403 });
  } else if (req.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json({ error: "다른 사이트에서 보낸 요청은 받을 수 없어요." }, { status: 403 });
  }
  return NextResponse.next();
}

const extra = () => (process.env.LOCAL_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
function localHost(host: string | null) {
  const name = (host ?? "").toLowerCase().replace(/:\d+$/, "");
  return ["localhost", "127.0.0.1", "[::1]"].includes(name) || extra().includes(name);
}

export const config = { matcher: ["/api/:path*", "/((?!_next/).*)"] };

import { NextResponse, type NextRequest } from "next/server";

// 다른 사이트에서 몰래 보낸 요청(CSRF) 막기: 데이터를 바꾸는 API 요청은 같은 주소에서 온 것만 받는다.
// (쿠키도 SameSite=Lax라 이중으로 막힌다. 스크립트·curl처럼 Origin이 없는 요청은 쿠키가 있어야만 동작한다.)
export function proxy(req: NextRequest) {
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

export const config = { matcher: "/api/:path*" };

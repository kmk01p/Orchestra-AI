import type { NextConfig } from "next";

const prod = process.env.NODE_ENV === "production";
// 보안 머리말: 다른 사이트 안에 끼워 넣기 금지, 외부 스크립트 금지, 마이크는 이 사이트(전화 기능)만
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${prod ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // Docker 이미지를 작게 만들기 위해 실행에 필요한 파일만 .next/standalone 에 모은다
  output: "standalone",
  // pg(Postgres 드라이버)는 서버에서만 쓰므로 번들에서 제외
  serverExternalPackages: ["pg", "unpdf", "hwp-convert"],
  // 참고 파일 올리기: 파일 하나 20MB까지 (요청 검사 단계에서 잘리지 않게)
  experimental: { proxyClientMaxBodySize: "21mb" },
  poweredByHeader: false,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self), payment=()" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      ],
    }];
  },
};

export default nextConfig;

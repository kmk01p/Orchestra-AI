import type { NextConfig } from "next";

const prod = process.env.NODE_ENV === "production";
// 보안 머리말: 다른 사이트 안에 끼워 넣기 금지, 외부 스크립트 금지, 마이크와 카메라는 이 사이트(통화 기능)만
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

// 실행에 필요 없는 것: 내 컴퓨터 폴더를 읽는 기능(플러그인)이 있으면 프로젝트 전체가 따라 들어오므로 모든 화면에서 뺀다
const SKIP = ["docs/**", "demo/**", "deploy/**", "scripts/**", "src/**", "db/**", "desktop/**", ".tmp/**", ".git/**", ".env*", "*.md", "*.yml", "*.command", "*.bat", "tsconfig*", "Dockerfile"];

const nextConfig: NextConfig = {
  // Docker 이미지를 작게 만들기 위해 실행에 필요한 파일만 .next/standalone 에 모은다
  output: "standalone",
  // pg(Postgres 드라이버)는 서버에서만 쓰므로 번들에서 제외
  serverExternalPackages: ["pg", "unpdf", "hwp-convert", "@electric-sql/pglite", "@electric-sql/pglite-pgvector"],
  // 실행파일판에 든 DB(PGlite)의 본체 파일도 함께 담는다
  outputFileTracingIncludes: { "/*": ["node_modules/@electric-sql/pglite/dist/*.{wasm,data}", "node_modules/@electric-sql/pglite/dist/pgcrypto.tar.gz", "node_modules/@electric-sql/pglite-pgvector/dist/*.tar.gz"] },
  outputFileTracingExcludes: { "/*": SKIP, "/**": SKIP, "/**/*": SKIP, instrumentation: SKIP },
  // 참고 파일 올리기: 파일 하나 20MB까지 (요청 검사 단계에서 잘리지 않게)
  experimental: { proxyClientMaxBodySize: "21mb" },
  poweredByHeader: false,
  async headers() {
    return [{
      // 결과물 실행 화면이 도는 칸(/preview/frame)은 자기만의 더 좁은 규칙을 쓴다
      source: "/((?!preview/frame$).*)",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(self), geolocation=(), microphone=(self), payment=()" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      ],
    }, { source: "/preview/frame", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "no-referrer" }, { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(), payment=()" }] }];
  },
};

export default nextConfig;

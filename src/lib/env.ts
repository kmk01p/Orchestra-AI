import { isLocal } from "./mode";

// 서버가 켜질 때 꼭 필요한 설정이 있는지 확인한다. 빠진 게 있으면 무엇을 넣어야 하는지 알려 주고 멈춘다.
export function checkEnv() {
  const prod = process.env.NODE_ENV === "production";
  const errors: string[] = [];
  const warns: string[] = [];
  const embedded = !!process.env.ORCH_DATA_DIR; // 실행파일판: 앱 안에 든 DB
  if (!embedded && !process.env.DATABASE_URL) errors.push("DATABASE_URL: 앱이 쓸 Postgres 주소 (예: postgres://orchestra_app:비밀번호@db:5432/orchestra)");
  const secret = process.env.APP_SECRET ?? "";
  if (prod && secret.length < 16) errors.push("APP_SECRET: 사용자 AI 키를 잠그는 비밀값 (16자 이상, 예: openssl rand -hex 32). 한 번 정하면 바꾸지 마세요.");
  // 바깥(인터넷)에 있는 DB인데 개발용 비밀번호를 쓰면 멈춘다. 내 컴퓨터 안 DB면 주의만
  const dbUrl = process.env.DATABASE_URL ?? "";
  const localDb = /@(localhost|127\.0\.0\.1|\[::1\]|db|postgres)(:|\/)/.test(dbUrl) || /host=\/tmp/.test(dbUrl);
  if (prod && dbUrl.includes("orchestra_app_dev_pw")) (localDb ? warns : errors).push("DATABASE_URL: 개발용 기본 비밀번호(orchestra_app_dev_pw)를 쓰고 있어요. APP_DB_PASSWORD로 바꾸고 migrate를 다시 돌려 주세요.");
  if (/pooler\.supabase\.com:6543/.test(process.env.DATABASE_URL ?? "")) warns.push("DATABASE_URL: Supabase 'Transaction pooler'(6543)는 맞지 않아요. 'Session pooler'(5432) 주소를 쓰세요.");
  if (prod && process.env.ALLOW_PRIVATE_AI_URLS === "1") warns.push("ALLOW_PRIVATE_AI_URLS=1: 내부 주소 AI 연결을 허용 중이에요. 공개 서버라면 끄세요.");
  if (prod && process.env.INSECURE_COOKIES === "true") warns.push("INSECURE_COOKIES=true: https 없이 쓰는 중이에요. 공개 서버는 https(Caddy)를 쓰세요.");
  if (process.env.AUTH_RATE_LIMIT === "off") warns.push("AUTH_RATE_LIMIT=off: 로그인 시도 제한이 꺼져 있어요 (검사용).");
  const sbToken = process.env.SANDBOX_TOKEN ?? "";
  if (process.env.SANDBOX_URL && sbToken.length < 16) warns.push("SANDBOX_TOKEN: 샌드박스 열쇠가 비었거나 짧아요 (16자 이상). 코드 실행 없이 글로만 검수해요.");
  if (prod && !isLocal() && embedded) errors.push("AUTH_MODE=accounts: 앱 안에 든 DB는 혼자 쓰는 설치형 전용이에요. 여러 사람이 쓰려면 DATABASE_URL을 정해 주세요.");
  for (const w of warns) console.warn(`[오케스트라] 주의: ${w}`);
  if (errors.length) {
    const msg = `[오케스트라] 시작할 수 없어요. 아래 환경 변수를 정해 주세요:\n - ${errors.join("\n - ")}`;
    console.error(msg);
    throw new Error(msg);
  }
}

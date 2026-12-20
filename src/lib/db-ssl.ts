import { readFileSync } from "node:fs";
/**
 * 바깥 DB(Supabase 등)에 붙을 때의 암호화 연결 설정.
 * - DATABASE_SSL=off      : 끄기 (같은 컴퓨터의 Postgres, 도커 안)
 * - DATABASE_SSL=require  : 켜기. DATABASE_CA_FILE(인증서 파일)이 있으면 서버 인증서까지 확인
 * - 비워 두면: 주소에 supabase가 있으면 켜고, 아니면 끈다
 * scripts/migrate.mjs 에도 같은 규칙이 있다 (둘을 같이 고칠 것).
 */
export function dbConfig(url: string | undefined) {
  if (!url) return { connectionString: url };
  const mode = (process.env.DATABASE_SSL ?? "").toLowerCase();
  const on = mode === "require" || mode === "verify" || (mode !== "off" && /supabase\.(co|com)/i.test(url));
  if (!on) return { connectionString: url };
  // 주소 안의 sslmode가 아래 설정을 덮어쓰지 않게 뺀다
  const u = new URL(url);
  u.searchParams.delete("sslmode"); u.searchParams.delete("ssl");
  const ca = process.env.DATABASE_CA_FILE ? readFileSync(process.env.DATABASE_CA_FILE, "utf8") : undefined;
  return { connectionString: u.toString(), ssl: ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false } };
}

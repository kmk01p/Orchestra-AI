import "server-only";
import { createHash } from "node:crypto";
import { pool } from "./db";
import { HttpError } from "./http";

// 로그인·가입 시도 제한 (무작정 비밀번호를 대입하는 공격 막기). 이메일·IP는 해시로만 저장한다.
const h = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 40);

/** 프록시(Caddy 등) 뒤에서 들어온 진짜 접속 주소. 알 수 없으면 null */
export function clientIp(req: Request): string | null {
  const xff = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return xff || req.headers.get("x-real-ip") || null;
}

/** 최근 minutes분 동안 key의 (실패) 기록이 max번 이상이면 429 */
export async function limit(key: string, max: number, minutes: number, failuresOnly = true, message?: string) {
  if (process.env.AUTH_RATE_LIMIT === "off") return;
  const { rows } = await pool.query<{ n: number }>(
    `SELECT count(*)::int n FROM auth_attempts WHERE key = $1 AND created_at > now() - make_interval(mins => $2) ${failuresOnly ? "AND NOT ok" : ""}`,
    [h(key), minutes]);
  if (rows[0].n >= max) throw new HttpError(429, message ?? `시도가 너무 많아요. ${minutes}분 뒤에 다시 해 주세요.`);
}

export async function record(key: string, ok: boolean) {
  await pool.query(`INSERT INTO auth_attempts (key, ok) VALUES ($1, $2)`, [h(key), ok]);
  if (Math.random() < 0.02) await pool.query(`SELECT auth_attempts_gc()`).catch(() => {});
}

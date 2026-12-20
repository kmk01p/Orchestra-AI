import "server-only";
import { createHash, randomBytes, scrypt as _scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { pool } from "./db";
import { HttpError } from "./http";

const scrypt = promisify(_scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const COOKIE = "orc_session";
const DAYS = 30;

// 비밀번호는 scrypt로 '소금 + 해시'만 저장한다 (원문 비밀번호는 어디에도 남지 않음)
export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 64);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(pw: string, stored: string | null) {
  if (!stored) return false;
  const [, s, k] = stored.split("$");
  const key = await scrypt(pw, Buffer.from(s, "base64"), 64);
  const expected = Buffer.from(k, "base64");
  return expected.length === key.length && timingSafeEqual(expected, key);
}

const sha = (t: string) => createHash("sha256").update(t).digest("hex");

export async function startSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  await pool.query("SELECT auth_create_session($1, $2, $3)", [sha(token), userId, DAYS]);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: DAYS * 86400,
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "true",
  });
}

export async function endSession() {
  const c = await cookies();
  const t = c.get(COOKIE)?.value;
  if (t) await pool.query("SELECT auth_logout($1)", [sha(t)]);
  c.delete(COOKIE);
}

export type Session = { userId: string; tenantId: string | null; email: string; name: string | null; tokenHash: string };

export async function getSession(): Promise<Session | null> {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  const tokenHash = sha(t);
  const { rows } = await pool.query("SELECT * FROM auth_session($1)", [tokenHash]);
  const r = rows[0];
  if (!r) return null;
  return { userId: r.user_id, tenantId: r.tenant_id, email: r.email, name: r.display_name, tokenHash };
}

export async function requireUser() {
  const s = await getSession();
  if (!s) throw new HttpError(401, "로그인이 필요해요.");
  return s;
}

/** 로그인 + 워크스페이스가 있어야 하는 API에서 사용. 반환된 tenantId로만 withTenant를 연다. */
export async function requireTenant() {
  const s = await requireUser();
  if (!s.tenantId) throw new HttpError(409, "아직 회사(학교)가 없어요. 먼저 만들어 주세요.");
  return s as Session & { tenantId: string };
}

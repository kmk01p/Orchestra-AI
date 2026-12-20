import { z } from "zod";
import { startSession, verifyPassword } from "@/lib/auth";
import { pool } from "@/lib/db";
import { clientIp, limit, record } from "@/lib/guard";
import { body, handle, HttpError } from "@/lib/http";

const Body = z.object({ email: z.string().max(120), password: z.string().max(100) });
const WAIT = "로그인을 너무 많이 시도했어요. 15분 뒤에 다시 해 주세요.";

export async function POST(req: Request) {
  return handle(async () => {
    const b = await body(req, Body);
    const email = `login:${b.email.trim().toLowerCase()}`;
    const ip = clientIp(req);
    await limit(email, 8, 15, true, WAIT);
    if (ip) await limit(`login-ip:${ip}`, 40, 15, true, WAIT);
    const { rows } = await pool.query("SELECT * FROM auth_password_hash($1)", [b.email]);
    if (!rows[0] || !(await verifyPassword(b.password, rows[0].password_hash))) {
      await record(email, false);
      if (ip) await record(`login-ip:${ip}`, false);
      throw new HttpError(401, "이메일 또는 비밀번호가 맞지 않아요.");
    }
    await startSession(rows[0].user_id);
    return { ok: true };
  });
}

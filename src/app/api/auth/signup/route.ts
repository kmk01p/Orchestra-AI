import { z } from "zod";
import { hashPassword, startSession } from "@/lib/auth";
import { pool } from "@/lib/db";
import { clientIp, limit, record } from "@/lib/guard";
import { body, handle, HttpError } from "@/lib/http";

const Body = z.object({ email: z.email().max(120), password: z.string().min(8).max(100), name: z.string().trim().min(1).max(30) });

export async function POST(req: Request) {
  return handle(async () => {
    const b = await body(req, Body);
    const ip = clientIp(req);
    if (ip) await limit(`signup-ip:${ip}`, Number(process.env.SIGNUPS_PER_HOUR ?? 10), 60, false, "가입이 너무 많이 시도됐어요. 한 시간 뒤에 다시 해 주세요.");
    const { rows } = await pool.query("SELECT auth_signup($1,$2,$3) AS id", [b.email, await hashPassword(b.password), b.name]);
    if (ip) await record(`signup-ip:${ip}`, !!rows[0].id);
    if (!rows[0].id) throw new HttpError(409, "이미 가입된 이메일이에요. 로그인해 주세요.");
    await startSession(rows[0].id);
    return { ok: true };
  });
}

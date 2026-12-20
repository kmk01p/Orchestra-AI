import { z } from "zod";
import { cookies } from "next/headers";
import { getSession, requireUser, verifyPassword } from "@/lib/auth";
import { pool, withTenant } from "@/lib/db";
import { limit, record } from "@/lib/guard";
import { body, handle, HttpError } from "@/lib/http";

// 지금 로그인한 사람과 그 사람의 회사/학교 상태 (화면 이동 판단용)
export async function GET() {
  return handle(async () => {
    const s = await getSession();
    if (!s) return { user: null };
    let workspace = null;
    if (s.tenantId) {
      workspace = await withTenant(s.tenantId, async (db) => {
        const t = await db.query("SELECT name, kind FROM tenants");
        const n = await db.query("SELECT count(*)::int n FROM manager_bots WHERE status = 'active' AND role = 'lead'");
        return { ...t.rows[0], ready: n.rows[0].n > 0 };
      });
    }
    return { user: { email: s.email, name: s.name }, workspace };
  });
}

const Del = z.object({ password: z.string().min(1).max(100) });

// 계정 지우기: 비밀번호를 한 번 더 확인하고, 내 회사(혼자 쓰는 곳)와 그 안의 모든 데이터를 지운다. 되돌릴 수 없다.
export async function DELETE(req: Request) {
  return handle(async () => {
    const s = await requireUser();
    const b = await body(req, Del);
    const key = `delete:${s.userId}`;
    await limit(key, 5, 15);
    const { rows } = await pool.query("SELECT * FROM auth_password_hash($1)", [s.email]);
    if (!rows[0] || !(await verifyPassword(b.password, rows[0].password_hash))) {
      await record(key, false);
      throw new HttpError(401, "비밀번호가 맞지 않아요.");
    }
    const gone = (await pool.query<{ n: number }>("SELECT auth_delete_account($1) AS n", [s.userId])).rows[0].n;
    (await cookies()).delete("orc_session");
    return { ok: true, deleted_workspaces: gone };
  });
}

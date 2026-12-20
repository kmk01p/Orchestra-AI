import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { handle, HttpError } from "@/lib/http";

type P = { params: Promise<{ id: string }> };
const MAX = 400_000; // 화면에서 256px로 줄여서 보내므로 보통 30KB 안팎
const MIME = ["image/jpeg", "image/png", "image/webp"];

// 팀원 사진 올리기: 본문 = 그림 그대로
export async function POST(req: Request, { params }: P) {
  return handle(async () => {
    const s = await requireTenant();
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "팀원을 찾을 수 없어요.");
    const mime = (req.headers.get("content-type") ?? "").split(";")[0].trim();
    if (!MIME.includes(mime)) throw new HttpError(400, "사진은 JPG·PNG·WebP만 올릴 수 있어요.");
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (!bytes.length) throw new HttpError(400, "빈 파일이에요.");
    if (bytes.length > MAX) throw new HttpError(413, "사진이 너무 커요. 더 작은 사진을 골라 주세요.");
    // 진짜 그림인지 앞부분으로 확인 (JPG FF D8, PNG 89 50, WebP RIFF....WEBP)
    const okSig = (bytes[0] === 0xff && bytes[1] === 0xd8) || (bytes[0] === 0x89 && bytes[1] === 0x50)
      || (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45);
    if (!okSig) throw new HttpError(400, "사진 파일이 아니에요.");
    return withTenant(s.tenantId, async (db) => {
      const bot = (await db.query(`SELECT id, role FROM manager_bots WHERE id = $1 AND status = 'active'`, [id])).rows[0];
      if (!bot) throw new HttpError(404, "팀원을 찾을 수 없어요.");
      if (bot.role === "hr") throw new HttpError(400, "인사팀 아틀라스는 고칠 수 없어요.");
      await db.query(`DELETE FROM bot_photos WHERE bot_id = $1`, [id]);
      const code = (await db.query<{ id: number }>(`INSERT INTO bot_photos (tenant_id, bot_id, mime, data) VALUES ($1,$2,$3,$4) RETURNING id`,
        [s.tenantId, id, mime, Buffer.from(bytes)])).rows[0].id;
      await db.query(`UPDATE manager_bots SET avatar = $2 WHERE id = $1`, [id, -code]);
      return { avatar: -code };
    });
  });
}

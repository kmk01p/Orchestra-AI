import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { extract, listFiles, MAX_FILE_BYTES, MAX_FILES, MAX_TOTAL_BYTES } from "@/lib/files";
import { handle, HttpError } from "@/lib/http";
import { tx } from "@/lib/i18n";

// 참고 파일 목록
export async function GET() {
  return handle(async () => {
    const s = await requireTenant();
    return withTenant(s.tenantId, async (db) => ({ files: await listFiles(db) }));
  });
}

// 파일 올리기: 본문 = 파일 그대로, 이름은 ?name= 로 (여러 파일은 하나씩 올린다)
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const name = (new URL(req.url).searchParams.get("name") ?? "").replace(/[\\/\u0000-\u001f]/g, "_").trim().slice(0, 200);
    if (!name) throw new HttpError(400, "파일 이름이 없어요.");
    const len = Number(req.headers.get("content-length") ?? 0);
    if (len > MAX_FILE_BYTES) throw new HttpError(413, tx("파일이 너무 커요. 하나에 {0}MB까지 올릴 수 있어요.", [MAX_FILE_BYTES / 1024 / 1024]));
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (!bytes.length) throw new HttpError(400, "빈 파일이에요.");
    if (bytes.length > MAX_FILE_BYTES) throw new HttpError(413, tx("파일이 너무 커요. 하나에 {0}MB까지 올릴 수 있어요.", [MAX_FILE_BYTES / 1024 / 1024]));
    const mime = (req.headers.get("content-type") ?? "application/octet-stream").split(";")[0].slice(0, 100);
    const got = await extract(name, mime, bytes);
    return withTenant(s.tenantId, async (db) => {
      const u = (await db.query<{ n: number; total: string }>(`SELECT count(*)::int AS n, coalesce(sum(size),0) AS total FROM tenant_files`)).rows[0];
      if (u.n >= MAX_FILES) throw new HttpError(409, tx("파일은 {0}개까지 올릴 수 있어요. 안 쓰는 파일을 먼저 지워 주세요.", [MAX_FILES]));
      if (Number(u.total) + bytes.length > MAX_TOTAL_BYTES) throw new HttpError(409, "저장 공간이 꽉 찼어요. 안 쓰는 파일을 먼저 지워 주세요.");
      const r = await db.query(
        `INSERT INTO tenant_files (tenant_id, name, mime, size, data, text, note) VALUES ($1,$2,$3,$4,$5,$6,$7)
         RETURNING id, name, mime, size, length(text)::int AS chars, note, created_at, summary, summary_state`,
        [s.tenantId, name, mime, bytes.length, Buffer.from(bytes), got.text, got.note]);
      return { file: r.rows[0] };
    });
  });
}

import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { enqueue } from "@/lib/engine/queue";
import { MAX_FILE_BYTES } from "@/lib/files";
import { body, handle, HttpError } from "@/lib/http";
import { tx } from "@/lib/i18n";
import { isLocal } from "@/lib/mode";
import { addSource, folderCall, isWiki, pagesOf, searchWiki, SOURCE, sourcesOf } from "@/lib/plugins/folder";
import { pluginRows } from "@/lib/plugins/use";

const wikis = async (tenantId: string) => (isLocal() ? (await withTenant(tenantId, pluginRows)).filter((p) => p.kind === "folder" && p.config.path) : []);
const one = async (tenantId: string, id: string) => {
  const w = (await wikis(tenantId)).find((p) => p.id === id);
  if (!w) throw new HttpError(404, "위키를 찾을 수 없어요.");
  return { ...w, root: w.config.path! };
};

// 📚 LLM 위키 화면: 연결한 위키와 글 목록 · ?id&q= 찾기 · ?id&path= 글 하나 읽기
export async function GET(req: Request) {
  return handle(async () => {
    const s = await requireTenant(), u = new URL(req.url).searchParams, id = u.get("id");
    if (id && u.has("path")) { const w = await one(s.tenantId, id); return { path: u.get("path"), text: await folderCall(w.root, "read", { path: u.get("path") }).catch(() => { throw new HttpError(404, "글을 찾을 수 없어요."); }) }; }
    if (id && u.get("q")) { const w = await one(s.tenantId, id); return { hits: (await searchWiki(w.root, u.get("q")!.slice(0, 200), 12)).map((h) => ({ path: h.path.split("\\").join("/"), title: h.title })) }; }
    return { local: isLocal(), wikis: await Promise.all((await wikis(s.tenantId)).map(async (p) => {
      const base = { id: p.id, name: p.name, path: p.config.path!, autosave: !!p.config.autosave, readonly: p.write_mode === "off", enabled: p.enabled, ingest: (p.config as { ingest?: unknown }).ingest ?? null };
      try { const src = await sourcesOf(p.config.path!); return { ...base, shaped: await isWiki(p.config.path!), sources: src.all, fresh: src.fresh.length, pages: await pagesOf(p.config.path!), error: null }; }
      catch { return { ...base, shaped: false, sources: 0, fresh: 0, pages: [], error: tx("이 폴더를 열 수 없어요. 옮기거나 지웠다면 다시 연결해 주세요.") }; }
    })) };
  });
}

const Body = z.object({ id: z.uuid(), op: z.literal("ingest") });
// 정리하기 시작 (JSON) · 원본 자료 넣기 (?id&name= 와 파일 그대로)
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant(), u = new URL(req.url).searchParams;
    if (u.has("name")) {
      const w = await one(s.tenantId, u.get("id") ?? ""), name = u.get("name")!.trim().slice(0, 200);
      if (!SOURCE.test(name)) throw new HttpError(400, "글, PDF, 워드, 엑셀, 파워포인트, 한글 파일만 넣을 수 있어요.");
      const tooBig = () => new HttpError(413, tx("파일이 너무 커요. 하나에 {0}MB까지 올릴 수 있어요.", [MAX_FILE_BYTES / 1024 / 1024]));
      if (Number(req.headers.get("content-length") ?? 0) > MAX_FILE_BYTES) throw tooBig();
      const bytes = new Uint8Array(await req.arrayBuffer());
      if (bytes.length > MAX_FILE_BYTES) throw tooBig();
      if (!bytes.length) throw new HttpError(400, "빈 파일이에요.");
      return { name: await addSource(w.root, name, bytes) };
    }
    const b = await body(req, Body), w = await one(s.tenantId, b.id);
    if (w.write_mode === "off") throw new HttpError(400, "이 위키는 읽기만 하게 되어 있어요. 플러그인 설정에서 바꿀 수 있어요.");
    await withTenant(s.tenantId, async (db) => {
      const busy = (await db.query(`SELECT 1 FROM jobs WHERE type = 'wiki.ingest' AND status IN ('queued', 'running') AND payload->>'pluginId' = $1`, [w.id])).rowCount;
      if (!busy) { await db.query(`UPDATE plugins SET config = config || '{"ingest": {"state": "running", "left": 0, "done": 0}}'::jsonb WHERE id = $1`, [w.id]); await enqueue(db, s.tenantId, "wiki.ingest", { pluginId: w.id }, 0); }
    });
    return { ok: true };
  });
}

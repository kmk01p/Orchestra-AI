import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { handle } from "@/lib/http";
import { libKind, requestTitle, snippetOf } from "@/lib/library-text";

type Row = { id: string; task_id: string; title: string; content: string; version: number; created_at: string; status: string; source: string; starred: boolean; group_id: string; first_title: string | null; owner: string; field: string | null; avatar: number; project: string };

// 결과물 보관함: 일마다 가장 새 결과물 하나씩. q가 있으면 제목·내용·팀원 이름에서 찾는다
export async function GET(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 100);
    const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    return withTenant(s.tenantId, async (db) => {
      const { rows } = await db.query<Row>(
        `SELECT d.id, d.task_id, t.title, d.content, d.version, d.created_at, t.status, t.source, t.starred, COALESCE(t.group_id, t.id) AS group_id,
                (SELECT f.title FROM tasks f WHERE f.id = COALESCE(t.group_id, t.id)) AS first_title, b.name AS owner, b.field, b.avatar, p.name AS project
           FROM (SELECT DISTINCT ON (task_id) id, task_id, content, version, created_at FROM deliverables ORDER BY task_id, version DESC) d
           JOIN tasks t ON t.id = d.task_id JOIN manager_bots b ON b.id = t.owner_bot_id JOIN projects p ON p.id = t.project_id
          WHERE t.status <> 'cancelled' AND ($1 = '' OR t.title ILIKE $2 OR d.content ILIKE $2 OR b.name ILIKE $2 OR p.name ILIKE $2)
          ORDER BY d.created_at DESC LIMIT 300`, [q, like]);
      return { items: rows.map(({ content, first_title, source, ...r }) => ({ ...r, request: requestTitle(first_title), kind: libKind({ content, field: r.field, title: r.title, source }), snippet: snippetOf(content), chars: content.length })) };
    });
  });
}

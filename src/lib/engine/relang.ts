import type { PoolClient } from "pg";
import { z } from "zod";
import { EN, langInfo, tx } from "../i18n";
import { callJSON, isMock } from "../llm";
import { clearLangCache, loadLang } from "../i18n-server";

/**
 * 회사 언어를 바꿨을 때, 이미 만들어 둔 팀 정보(분야·직함·하는 일·프로젝트·최근 작업 제목)도 새 언어로 바꾼다.
 * 1) 앱 사전에 있는 글(기본 팀 구성 등)은 사전으로 (AI 호출 없음)
 * 2) 그 밖의 글은 연결한 AI가 있으면 한 번에 번역 (모의 모드면 사전으로 바꾼 것만)
 * 이름은 바꾸지 않는다 (대표가 부르던 이름이 갑자기 바뀌면 헷갈리니까).
 */
const Out = z.object({ items: z.array(z.object({ id: z.number().int(), text: z.string() })) });

type Spot = { table: "manager_bots" | "projects" | "tasks"; col: string; id: string; text: string };

export async function relang({ db }: { db: PoolClient; tenantId: string }, p: { from: string; to: string }) {
  if (p.from === p.to) return;
  // 바꾸기 전 언어의 사전 (그 언어 글을 한국어 원문으로 되돌려 찾기 위해)
  const fromDict: Record<string, string> = p.from === "en" ? EN
    : (await db.query<{ dict: Record<string, string> }>(`SELECT dict FROM ui_translations WHERE lang = $1`, [p.from])).rows[0]?.dict ?? {};
  const back = new Map<string, string>();
  for (const [ko, t] of Object.entries(fromDict)) if (t && !back.has(t)) back.set(t, ko);
  const toKo = (s: string) => (/[가-힣]/.test(s) ? s : back.get(s) ?? null);

  const spots: Spot[] = [];
  for (const b of (await db.query<{ id: string; field: string | null; title: string; mission: string }>(
    `SELECT id, field, title, mission FROM manager_bots WHERE status = 'active' AND NOT is_system`)).rows) {
    for (const col of ["field", "title", "mission"] as const) if (b[col]) spots.push({ table: "manager_bots", col, id: b.id, text: b[col]! });
  }
  for (const r of (await db.query<{ id: string; name: string }>(`SELECT id, name FROM projects`)).rows) spots.push({ table: "projects", col: "name", id: r.id, text: r.name });
  for (const r of (await db.query<{ id: string; title: string }>(`SELECT id, title FROM tasks ORDER BY updated_at DESC LIMIT 150`)).rows) spots.push({ table: "tasks", col: "title", id: r.id, text: r.title });

  // 1) 사전으로 (지금 이 작업은 새 회사 언어로 돌고 있으므로 tx가 새 언어로 바꿔 준다)
  const out = new Map<Spot, string>();
  const left: Spot[] = [];
  for (const s of spots) {
    const ko = toKo(s.text);
    const t = ko ? (p.to === "ko" ? ko : tx(ko)) : null;
    if (t && t !== s.text && (p.to === "ko" || !/[가-힣]/.test(t))) out.set(s, t); else if (!t || t === s.text) left.push(s);
  }
  // 2) 나머지는 AI로 (이미 새 언어로 쓴 글은 AI가 그대로 돌려준다)
  if (left.length && !(await isMock(db))) {
    const uniq = [...new Set(left.map((s) => s.text))].slice(0, 300);
    const info = langInfo(p.to);
    for (let i = 0; i < uniq.length; i += 100) {
      const chunk = uniq.slice(i, i + 100);
      try {
        const r = await callJSON({
          db, tier: "light", source: "manager", maxTokens: 6000, effort: "low", schema: Out,
          system: `Translate each short text (team member job fields, job titles, duties, project names, task titles) into ${info?.name ?? p.to} (${info?.native ?? p.to}). Keep names of people, brands and products unchanged. Keep it short and simple. If a text is already in that language, return it unchanged. Return {"items":[{"id":<same id>,"text":"<translation>"}]}.`,
          messages: [{ role: "user", content: JSON.stringify(chunk.map((text, id) => ({ id, text }))) }],
        });
        const got = new Map(r.data.items.filter((x) => chunk[x.id] && x.text.trim()).map((x) => [chunk[x.id], x.text.trim().slice(0, 200)]));
        for (const s of left) { const t = got.get(s.text); if (t && t !== s.text) out.set(s, t); }
      } catch (e) { console.warn("[relang] AI 번역 실패:", (e as Error).message.slice(0, 160)); }
    }
  }
  // 3) 저장 (칸 길이 제한에 맞게)
  const max: Record<string, number> = { field: 20, title: 40, mission: 200, name: 30 };
  for (const [s, t] of out) {
    const v = t.slice(0, max[s.col] ?? 200);
    try { await db.query(`UPDATE ${s.table} SET ${s.col} = $1 WHERE id = $2`, [v, s.id]); } catch { /* 이름이 겹치는 프로젝트 등은 그대로 */ }
  }
  clearLangCache((await db.query<{ id: string }>(`SELECT current_tenant_id() AS id`)).rows[0]?.id ?? "");
  return { changed: out.size, total: spots.length };
}
export { loadLang };

import type { PoolClient } from "pg";
import { embedding, openKey, type Provider } from "./ai/providers";
import { KIND_LABEL, textScore, type MemoryKind, type MemorySource } from "./memory-text";
export * from "./memory-text";

/**
 * 회사 공통 기억
 * - 대표가 알려 준 선호·사실, 결재 결정, 끝난 일의 요약을 회사(테넌트)별로 쌓는다. RLS로 회사끼리 섞이지 않는다.
 * - 일을 시작할 때 '지금 일과 관련 있는 기억'만 골라 프롬프트에 넣는다 (전부 넣으면 비용이 커진다).
 * - 찾는 방법 두 가지:
 *   1) 의미 검색: pgvector + 연결한 AI의 임베딩(제미나이 gemini-embedding-001, 직접 입력 AI의 임베딩 모델)
 *   2) 글자 검색: 임베딩을 못 쓰면 두 글자씩 겹치는 정도로 점수를 매긴다 (한국어에도 잘 맞고 추가 비용 0)
 */
export type Memory = { id: number; content: string; kind: MemoryKind; source: MemorySource; pinned: boolean; scope: string; created_at: string; score?: number };

export const EMBED_DIM = 768;
let vectorReady: boolean | null = null;
/** DB에 의미 검색 칸(pgvector)이 있는지 (한 번만 확인) */
export async function hasVector(db: PoolClient) {
  if (vectorReady === null) {
    vectorReady = !!(await db.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'tenant_memories' AND column_name = 'embedding' AND udt_name = 'vector'`)).rowCount;
  }
  return vectorReady;
}

// ───────── 임베딩 (연결한 무료 AI로) ─────────
const EMBED_MODEL: Partial<Record<Provider, string>> = { gemini: "gemini-embedding-001" };
const failedUntil = new Map<string, number>(); // 임베딩을 못 하는 연결은 10분 동안 건너뛴다

function fit(v: number[]) {
  if (v.length < EMBED_DIM) return null;
  const cut = v.slice(0, EMBED_DIM); // 앞부분만 써도 되는 모델(MRL)이라 잘라서 다시 길이 1로
  const n = Math.hypot(...cut) || 1;
  return cut.map((x) => x / n);
}

export async function embed(db: PoolClient, text: string): Promise<number[] | null> {
  if (!(await hasVector(db))) return null;
  const conns = (await db.query<{ id: string; provider: Provider; base_url: string | null; key_enc: string }>(
    `SELECT id, provider, base_url, key_enc FROM ai_connections WHERE enabled AND provider IN ('gemini', 'custom') ORDER BY priority, created_at`)).rows;
  for (const c of conns) {
    if ((failedUntil.get(c.id) ?? 0) > Date.now()) continue;
    const model = c.provider === "custom" ? process.env.EMBED_MODEL || "nomic-embed-text" : EMBED_MODEL[c.provider]!;
    try {
      const v = fit(await embedding(c.provider, openKey(c.key_enc), c.base_url, model, text.slice(0, 2000), EMBED_DIM));
      if (v) return v;
      throw new Error("차원이 맞지 않음");
    } catch {
      failedUntil.set(c.id, Date.now() + 10 * 60_000);
    }
  }
  return null;
}
const vec = (v: number[]) => `[${v.map((x) => x.toFixed(6)).join(",")}]`;

// ───────── 쓰기 ─────────
export async function remember(db: PoolClient, tenantId: string, m: {
  content: string; kind?: MemoryKind; source?: MemorySource; scope?: string; taskId?: string | null; pinned?: boolean;
}) {
  const content = m.content.replace(/\s+/g, " ").trim().slice(0, 1000);
  if (content.length < 2) return null;
  // 같은 말이 이미 있으면 새로 쌓지 않는다
  const dup = (await db.query<{ id: number }>(`SELECT id FROM tenant_memories WHERE content = $1 LIMIT 1`, [content])).rows[0];
  if (dup) return dup.id;
  const id = (await db.query<{ id: number }>(
    `INSERT INTO tenant_memories (tenant_id, scope, content, kind, source, task_id, pinned) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [tenantId, m.scope ?? "org", content, m.kind ?? "note", m.source ?? "user", m.taskId ?? null, !!m.pinned])).rows[0].id;
  const v = await embed(db, content);
  if (v) await db.query(`UPDATE tenant_memories SET embedding = $2::vector WHERE id = $1`, [id, vec(v)]);
  return id;
}

// ───────── 읽기 ─────────
/** 지금 일과 관련 있는 기억: 고정 기억(최대 5) + 관련 높은 순(k개) */
export async function recall(db: PoolClient, query: string, o: { botId?: string; k?: number; touch?: boolean } = {}) {
  const k = o.k ?? 6;
  const scopes = ["org", ...(o.botId ? [`bot:${o.botId}`] : [])];
  const pinned = (await db.query<Memory>(
    `SELECT id, content, kind, source, pinned, scope, created_at FROM tenant_memories WHERE pinned AND scope = ANY($1) ORDER BY created_at DESC LIMIT 5`, [scopes])).rows;
  let mode: "vector" | "text" = "text";
  let found: Memory[] = [];
  const q = query.trim();
  const v = q ? await embed(db, q) : null;
  if (v) {
    mode = "vector";
    found = (await db.query<Memory>(
      `SELECT id, content, kind, source, pinned, scope, created_at, 1 - (embedding <=> $1::vector) AS score
         FROM tenant_memories WHERE NOT pinned AND embedding IS NOT NULL AND scope = ANY($2)
        ORDER BY embedding <=> $1::vector LIMIT $3`, [vec(v), scopes, k])).rows.filter((m) => Number(m.score) > 0.3);
  }
  if (found.length < k) {
    // 임베딩이 없거나 모자라면 최근 500개 안에서 글자 겹침으로 채운다
    const pool = (await db.query<Memory>(
      `SELECT id, content, kind, source, pinned, scope, created_at FROM tenant_memories WHERE NOT pinned AND scope = ANY($1) ORDER BY created_at DESC LIMIT 500`, [scopes])).rows;
    const have = new Set(found.map((m) => m.id));
    const scored = pool.filter((m) => !have.has(m.id)).map((m) => ({ ...m, score: q ? textScore(q, m.content) : 0 }))
      .filter((m) => m.score >= 0.08).sort((a, b) => b.score - a.score);
    found = [...found, ...scored.slice(0, k - found.length)];
  }
  const all = [...pinned, ...found];
  if (o.touch && all.length) await db.query(`UPDATE tenant_memories SET uses = uses + 1, last_used_at = now() WHERE id = ANY($1)`, [all.map((m) => m.id)]);
  return { mode, memories: all };
}

const flat = (s: string) => s.toLowerCase().replace(/[\s\p{P}]+/gu, "");
const lines = (list: Memory[], head: string) => list.length ? `\n\n## ${head}\n${list.map((m) => `- [${KIND_LABEL[m.kind]}] ${m.content}`).join("\n")}` : "";
/** 프롬프트에 넣을 '회사 기억' 문단 (없으면 빈 글) */
export async function memoryBlock(db: PoolClient, query: string, botId?: string, o: { /** 지금 하는 일. 같은 제목의 옛 결과는 뺀다 */ title?: string; /** 지난 결과를 아예 빼기 */ noResults?: boolean } = {}) {
  const same = o.title ? flat(o.title) : "";
  const memories = (await recall(db, query, { botId, touch: true })).memories
    .filter((m) => m.kind !== "result" || !(o.noResults || (same && flat(m.content).startsWith(same))));
  if (!memories.length) return { text: "", memories };
  return {
    memories,
    text: lines(memories.filter((m) => m.kind !== "result"), "회사 기억 (대표가 알려 준 것과 지난 결정. 지금 일에 맞으면 따른다)")
      + lines(memories.filter((m) => m.kind === "result"), "지난 결과물 (AI가 쓴 글의 첫 줄이라 확인된 사실이 아니다. 여기 있는 숫자·통계·업체 평가는 옮겨 쓰지 않고, 참고 파일이나 출처에서 다시 확인한다)"),
  };
}


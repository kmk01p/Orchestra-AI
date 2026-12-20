import { tx } from "@/lib/i18n";
import { lang, langInfo } from "./i18n";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { PoolClient } from "pg";
import { z } from "zod";
import { chat, extractJSON, openKey, ProviderError, PROVIDERS, type Provider, type TierModels } from "./ai/providers";
import { HttpError } from "./http";
import { costUsdMicros, pickTier, PRICING, TIER_MODEL, type ModelTier } from "./models";

/**
 * AI 부르기 — 두 갈래
 *  1) 회사가 '무료 AI'(제미나이·Groq·OpenRouter·직접 입력)나 자기 클로드 키를 연결했으면 → 그 키로 부른다. 코인 0.
 *     한도 초과(429)나 오류면 다음 AI로 자동으로 넘어간다.
 *  2) 연결이 없고 서버에 ANTHROPIC_API_KEY 가 있으면 → 서버 키(코인 차감, 기존 방식)
 *  둘 다 없으면 '체험(모의) 모드': 미리 준비한 답으로 전 과정을 체험
 */
const envClaude = () => !!process.env.ANTHROPIC_API_KEY;

type Conn = { id: string; provider: Provider; base_url: string | null; key_enc: string; models: TierModels };
async function connections(db: PoolClient) {
  return (await db.query<Conn>(`SELECT id, provider, base_url, key_enc, models FROM ai_connections WHERE enabled ORDER BY priority, created_at`)).rows;
}

/** 이 회사는 체험 모드인가? (연결한 AI도 없고 서버 키도 없음) */
export async function isMock(db: PoolClient) {
  if (envClaude()) return false;
  return !(await db.query(`SELECT 1 FROM ai_connections WHERE enabled LIMIT 1`)).rowCount;
}

type Route =
  | { via: "server"; model: string }
  | { via: "anthropic"; conn: string; key: string; model: string }
  | { via: "oai"; conn: string; provider: Provider; key: string; base: string | null; model: string };
const labelOf = (r: Route) => (r.via === "oai" ? `${r.provider}/${r.model}` : r.model);

let _client: Anthropic | null = null;
const serverClaude = () => (_client ??= new Anthropic());
const byok = new Map<string, Anthropic>();
const claudeFor = (r: Route) => {
  if (r.via !== "anthropic") return serverClaude();
  let c = byok.get(r.key);
  if (!c) { c = new Anthropic({ apiKey: r.key }); byok.set(r.key, c); }
  return c;
};

/** 호출 전: 쓸 AI 순서를 정한다. 연결한 AI가 있으면 그 목록, 없으면 서버 키(잔액·하루 한도 확인, 필요하면 싼 모델로 강등) */
/**
 * 인사팀 비용 관리: 하루 AI 호출 한도를 넘으면 멈추고, 한도의 일정 비율(기본 80%)을 넘으면 '알뜰 모드'로
 * 한 단계 가벼운 모델을 쓴다. 처음 넘는 순간 하루 한 번 아틀라스가 대표에게 알려 준다.
 */
async function hrGuard(db: PoolClient, wanted: ModelTier): Promise<{ tier: ModelTier; saver: boolean }> {
  const g = (await db.query<{ cap: number | null; pct: number; calls: number; flags: Record<string, string> }>(
    `SELECT r.daily_call_cap AS cap, r.saver_at_pct AS pct, u.calls, t.hr_flags AS flags
       FROM org_rules r CROSS JOIN usage_today u CROSS JOIN tenants t WHERE r.is_active`)).rows[0];
  if (!g?.cap) return { tier: wanted, saver: false };
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
  const tell = async (flag: string, text: string) => {
    if (g.flags?.[flag] === today) return;
    await db.query(`UPDATE tenants SET hr_flags = hr_flags || jsonb_build_object($1::text, $2::text)`, [flag, today]);
    // 대표는 팀장하고만 대화하므로 인사팀 알림도 팀장 대화방에 남긴다
    const lead = (await db.query<{ id: string; tenant_id: string }>(`SELECT id, tenant_id FROM manager_bots WHERE role = 'lead' AND status = 'active' LIMIT 1`)).rows[0];
    if (lead) await db.query(`INSERT INTO bot_messages (tenant_id, bot_id, author, content) VALUES ($1,$2,'system',$3)`, [lead.tenant_id, lead.id, tx("인사팀: {0}", [text])]);
    await db.query(`INSERT INTO activity_log (tenant_id, text) SELECT id, $1 FROM tenants`, [tx("인사팀: {0}", [text.split(".")[0]])]);
  };
  if (g.calls >= g.cap) {
    await tell("cap", tx("오늘 AI 사용 한도({0}번)를 다 썼어요. 내일 다시 일할게요. 급하면 더 보기 › 비용·안전에서 한도를 늘려 주세요.", [g.cap]));
    throw new HttpError(429, `오늘 AI 사용 한도(${g.cap}번)를 다 썼어요. 더 보기 › 비용·안전에서 늘릴 수 있어요.`);
  }
  if (g.calls >= (g.cap * g.pct) / 100 && wanted !== "light") {
    await tell("saver", tx("오늘 AI 사용이 한도의 {0}%를 넘어서 '알뜰 모드'로 바꿨어요. 남은 일은 가벼운 모델로 처리해요.", [g.pct]));
    return { tier: wanted === "reasoning" ? "coding" : "light", saver: true };
  }
  return { tier: wanted, saver: false };
}

export async function chooseModel(db: PoolClient, asked: ModelTier): Promise<{ tier: ModelTier; model: string; downgraded: boolean; routes: Route[] }> {
  const { tier: wanted, saver } = await hrGuard(db, asked);
  const conns = await connections(db);
  if (conns.length) {
    const order: ModelTier[] = [wanted, ...(["reasoning", "coding", "light"] as ModelTier[]).filter((t) => t !== wanted)];
    const routes: Route[] = [];
    // 원하는 난이도의 모델을 모든 AI에서 먼저 시도하고, 그래도 안 되면 다른 난이도 모델로
    for (const tier of order) {
      for (const c of conns) {
        const key = openKey(c.key_enc);
        const models = c.provider === "anthropic" ? [TIER_MODEL[tier]] : (c.models?.[tier] ?? []);
        for (const model of models) {
          const r: Route = c.provider === "anthropic" ? { via: "anthropic", conn: c.id, key, model } : { via: "oai", conn: c.id, provider: c.provider, key, base: c.base_url, model };
          if (!routes.some((x) => labelOf(x) === labelOf(r))) routes.push(r);
        }
      }
    }
    if (!routes.length) throw new HttpError(409, "연결한 AI에서 쓸 수 있는 모델을 찾지 못했어요. AI 연결 화면에서 다시 연결해 주세요.");
    return { tier: wanted, model: labelOf(routes[0]), downgraded: saver, routes };
  }
  if (!envClaude()) throw new HttpError(409, "연결된 AI가 없어요. 더 보기 → AI 연결에서 무료 AI를 연결해 주세요.");
  const { rows } = await db.query<{ balance_credits: string; auto_downgrade: boolean }>("SELECT balance_credits, auto_downgrade FROM credit_wallets");
  const w = rows[0];
  if (!w) throw new HttpError(402, "크레딧 지갑이 없어요.");
  // 안전 설정: 하루 코인 한도를 넘으면 오늘은 더 쓰지 않는다
  const cap = (await db.query<{ cap: number | null; used: number }>(
    "SELECT (SELECT daily_credit_cap FROM org_rules WHERE is_active) AS cap, (SELECT credits FROM usage_today) AS used")).rows[0];
  if (cap?.cap && cap.used >= cap.cap) throw new HttpError(402, `오늘 쓸 수 있는 코인(${cap.cap.toLocaleString()})을 다 썼어요. 안전 설정에서 한도를 바꿀 수 있어요.`);
  const tier = pickTier(wanted, Number(w.balance_credits), w.auto_downgrade);
  if (!tier) throw new HttpError(402, "코인(크레딧)이 부족해요. 충전 후 다시 시도해 주세요.");
  return { tier, model: TIER_MODEL[tier], downgraded: saver || tier !== asked, routes: [{ via: "server", model: TIER_MODEL[tier] }] };
}

/** 호출 후: 사용량 기록. 서버 키만 원가만큼 코인 차감, 사용자가 연결한 AI는 0코인 */
export async function meter(
  db: PoolClient, source: "atlas" | "manager" | "worker", model: string,
  usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null },
  workerSessionId: string | null = null, free = false,
) {
  const cacheRead = usage.cache_read_input_tokens ?? 0;
  const cost = free ? 0 : costUsdMicros(model, usage.input_tokens, usage.output_tokens, cacheRead);
  await db.query("SELECT record_usage($1,$2,$3,$4,$5,$6,$7)",
    [source, model.slice(0, 120), usage.input_tokens, usage.output_tokens, cacheRead, cost, workerSessionId]);
  return { cost, tokens: usage.input_tokens + usage.output_tokens };
}

type Msg = { role: "user" | "assistant"; content: string };
type CallOpts = {
  db: PoolClient; tier: ModelTier; source: "atlas" | "manager" | "worker";
  system: string; messages: Msg[]; maxTokens: number;
  effort?: "low" | "medium" | "high"; workerSessionId?: string | null;
};

/** 회사 언어로 쓰라는 규칙 (한국어면 원래대로) */
function langRule() {
  const c = lang();
  if (c === "ko") return "모든 글은 한국어로 쓰세요.";
  const l = langInfo(c);
  return `IMPORTANT: Write every reply, deliverable, meeting line and JSON string value in ${l ? `${l.name} (${l.native})` : c}. Keep JSON keys, code and file names as they are. The instructions above are in Korean only for internal use.`;
}

function claudeRequest(o: CallOpts, model: string) {
  // Haiku는 서버측 폴백(거절 시 다른 모델로 이어서 처리)을 지원하지 않는다
  const fb = model !== TIER_MODEL.light ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {};
  return {
    model,
    max_tokens: o.maxTokens,
    // 시스템 프롬프트(SOUL.md·규칙)는 자주 바뀌지 않으므로 캐시해서 반복 입력 비용을 줄인다
    system: [{ type: "text" as const, text: `${o.system}\n\n${langRule()}`, cache_control: { type: "ephemeral" as const } }],
    messages: o.messages,
    ...fb,
  };
}

async function note(db: PoolClient, r: Route, err: string | null) {
  if (r.via === "server") return;
  await db.query(err ? `UPDATE ai_connections SET last_error = $2 WHERE id = $1` : `UPDATE ai_connections SET last_error = NULL, last_ok_at = now() WHERE id = $1`,
    err ? [r.conn, err.slice(0, 300)] : [r.conn]).catch(() => {});
}

/** 여러 AI를 순서대로 시도: 한도 초과·오류·형식 오류면 다음 AI로 */
async function tryRoutes<T>(o: CallOpts, run: (r: Route) => Promise<T>): Promise<T> {
  const { routes } = await chooseModel(o.db, o.tier);
  const errors: string[] = [];
  for (const r of routes) {
    try {
      const out = await run(r);
      await note(o.db, r, null);
      return out;
    } catch (e) {
      if (r.via === "server") throw e; // 서버 키는 기존처럼 바로 알린다
      const raw = (e as Error).message;
      const msg = /fetch failed|ECONNREFUSED|ENOTFOUND|timeout|aborted/i.test(raw) ? tx("연결할 수 없어요 (인터넷·주소 확인)") : raw;
      errors.push(`${labelOf(r)}: ${msg}`);
      await note(o.db, r, msg);
      if (e instanceof ProviderError && (e.status === 401 || e.status === 403)) continue; // 키 문제 → 다음 AI
    }
  }
  throw new HttpError(503, `연결된 AI가 모두 바쁘거나 오류예요(무료 한도일 수 있어요). 잠시 뒤 다시 시도하거나 AI를 하나 더 연결해 주세요.\n${errors.slice(0, 3).join("\n")}`);
}

/** 정해진 JSON 모양으로 답을 받는 호출 (팀장 판단, 리뷰 판정, 조직도 설계 등) */
export async function callJSON<S extends z.ZodType>(o: CallOpts & { schema: S }): Promise<{ data: z.infer<S>; model: string; tokens: number }> {
  return tryRoutes(o, async (r) => {
    if (r.via !== "oai") {
      const res = await claudeFor(r).beta.messages.parse({
        ...claudeRequest(o, r.model),
        output_config: { effort: o.effort ?? "low", format: betaZodOutputFormat(o.schema) },
      });
      const billed = PRICING[res.model] ? res.model : r.model;
      const { tokens } = await meter(o.db, o.source, billed, res.usage, o.workerSessionId ?? null, r.via === "anthropic");
      if (res.stop_reason === "refusal") throw new Error("AI가 이 요청은 처리할 수 없다고 답했어요.");
      if (!res.parsed_output) throw new Error("AI 응답을 해석하지 못했어요.");
      return { data: res.parsed_output as z.infer<S>, model: billed, tokens };
    }
    // OpenAI 호환 AI: 스키마를 알려 주고 JSON만 달라고 한 뒤, 검사해서 틀리면 한 번 더 부탁
    const schema = JSON.stringify(z.toJSONSchema(o.schema));
    const msgs = [
      { role: "system" as const, content: tx("{0}\n\n# 답 형식\n설명 없이 아래 JSON 스키마에 맞는 JSON 객체 하나만 답하세요. {1}\n{2}", [o.system, langRule(), schema]) },
      ...o.messages,
    ];
    let tokens = 0;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await chat(r.provider, r.key, r.model, msgs, Math.min(o.maxTokens, 8192), { json: true, customBase: r.base });
      tokens += (await meter(o.db, o.source, labelOf(r), res.usage, o.workerSessionId ?? null, true)).tokens;
      try {
        const parsed = o.schema.safeParse(extractJSON(res.text));
        if (parsed.success) return { data: parsed.data as z.infer<S>, model: labelOf(r), tokens };
        msgs.push({ role: "assistant", content: res.text }, { role: "user", content: tx("형식이 맞지 않아요: {0}. 스키마에 맞는 JSON만 다시 주세요.", [parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")]) });
      } catch (e) {
        msgs.push({ role: "assistant", content: res.text }, { role: "user", content: tx("JSON으로 읽을 수 없어요({0}). JSON 객체 하나만 다시 주세요.", [(e as Error).message]) });
      }
    }
    throw new Error("AI가 정해진 형식으로 답하지 못했어요");
  });
}

/** 자유 형식 글(산출물 등)을 받는 호출 */
export async function callText(o: CallOpts): Promise<{ text: string; model: string; tokens: number; truncated: boolean }> {
  return tryRoutes(o, async (r) => {
    if (r.via !== "oai") {
      const res = await claudeFor(r).beta.messages.create({ ...claudeRequest(o, r.model), output_config: { effort: o.effort ?? "medium" } });
      const billed = PRICING[res.model] ? res.model : r.model;
      const { tokens } = await meter(o.db, o.source, billed, res.usage, o.workerSessionId ?? null, r.via === "anthropic");
      if (res.stop_reason === "refusal") throw new Error("AI가 이 작업은 처리할 수 없다고 답했어요.");
      const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
      return { text, model: billed, tokens, truncated: res.stop_reason === "max_tokens" };
    }
    const res = await chat(r.provider, r.key, r.model, [{ role: "system", content: `${o.system}\n\n${langRule()}` }, ...o.messages], Math.min(o.maxTokens, 8192), { customBase: r.base });
    const { tokens } = await meter(o.db, o.source, labelOf(r), res.usage, o.workerSessionId ?? null, true);
    if (!res.text.trim()) throw new Error("빈 답이 왔어요");
    return { text: res.text.trim(), model: labelOf(r), tokens, truncated: res.finish === "length" };
  });
}

export { PROVIDERS };

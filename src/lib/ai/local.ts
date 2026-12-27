import "server-only";
/**
 * 내 컴퓨터에서 도는 AI (v2.3)
 * 모델 받기와 돌리기는 실행파일(desktop/local-ai.cjs)이 한다. 여기는 그쪽과 쪽지를 주고받는 창구.
 * 웹 서버로 설치해 쓰는 경우에는 이 창구가 없다(available = false).
 */
import { HttpError } from "../http";
import { ProviderError, type Chat, type TierModels } from "./providers";

export type LocalState = {
  phase: "idle" | "downloading" | "checking" | "trying" | "paused"; error: "net" | "disk" | "broken" | "engine" | null;
  enabled: boolean; speed: number | null; awake: boolean; context: number;
  model: { id: string; name: string; size: number } | null; want: { id: string; name: string; size: number; got: number; rate: number } | null;
};
export type LocalSpecs = {
  spec: { ram: number; cores: number; disk: number; chip: string; os: string; arch: string; gpu: string | null; vram: number; shared: boolean; gpuName: string | null };
  list: { id: string; base: string; bits: number; name: string; size: number; level: "good" | "slow" | "no"; disk: boolean }[]; pick: string | null; why: "memory" | "disk" | "smaller" | "apple" | "gpu" | "cpu";
};
type Port = { postMessage: (m: unknown) => void; on: (e: "message", f: (m: { data: unknown }) => void) => void };
type Reply = { localed?: string; data?: unknown; error?: string; localState?: LocalState };
const G = globalThis as unknown as { __orchLocal?: { n: number; wait: Map<string, (r: Reply) => void>; state: LocalState | null; first?: Promise<unknown> } };
const port = () => (process.env.ORCH_LOCAL_AI === "1" ? (process as unknown as { parentPort?: Port }).parentPort : undefined);
export const localAvailable = () => !!port();

function box(p: Port) {
  if (!G.__orchLocal) {
    const s = (G.__orchLocal = { n: 0, wait: new Map(), state: null });
    p.on("message", (m) => {
      const r = m.data as Reply;
      if (!r || typeof r !== "object") return;
      if (r.localState) (s as { state: LocalState | null }).state = r.localState;
      else if (r.localed) { s.wait.get(r.localed)?.(r); s.wait.delete(r.localed); }
    });
  }
  return G.__orchLocal;
}
export function askLocal<T>(op: string, more: Record<string, unknown> = {}, ms = 30_000): Promise<T> {
  const p = port();
  if (!p) throw new HttpError(404, "내 컴퓨터 AI는 설치해서 쓰는 앱(맥·윈도우)에서만 쓸 수 있어요.");
  const s = box(p), id = `L${++s.n}`;
  return new Promise((ok, no) => {
    const t = setTimeout(() => { s.wait.delete(id); p.postMessage({ localStop: id }); no(new Error("timeout")); }, ms);
    s.wait.set(id, (r) => { clearTimeout(t); if (r.error) no(new Error(r.error)); else ok(r.data as T); });
    p.postMessage({ ...more, local: id, op });
  });
}
export async function localState(): Promise<LocalState | null> {
  const p = port();
  if (!p) return null;
  const s = box(p);
  if (!s.state) { await (s.first ??= askLocal<LocalState>("state", {}, 5000).then((x) => { s.state ??= x; }).catch(() => { s.first = undefined; })); }
  return s.state;
}

/** 받아 두었고 켜져 있으면 '연결한 AI'처럼 쓴다. 모든 프로젝트가 함께 쓴다 */
export const LOCAL_ID = "local";
export type LocalConn = { id: string; model: string; models: TierModels; room: number; fast: boolean };
export async function localConn(): Promise<LocalConn | null> {
  const s = await localState();
  if (!s?.model || !s.enabled || s.phase === "trying") return null;
  const m = [s.model.name];
  // fast: 가벼운 일을 먼저 맡겨도 답답하지 않은 빠르기 (1초에 토큰 15개쯤)
  return { id: LOCAL_ID, model: s.model.name, models: { reasoning: m, coding: m, light: m }, room: s.context, fast: (s.speed ?? 0) >= 15 };
}

/** 한 번 부르기. 느린 컴퓨터도 끝까지 쓰게 오래 기다린다 (앞의 일이 끝나기를 기다리는 시간 포함) */
export async function localChat(messages: Chat[], maxTokens: number, o: { schema?: unknown; urgent?: boolean } = {}) {
  try {
    const r = await askLocal<{ text: string; finish: string; input: number; output: number }>("chat", { messages, maxTokens, schema: o.schema, urgent: !!o.urgent }, 30 * 60_000);
    return { text: r.text, finish: r.finish as string | undefined, usage: { input_tokens: r.input, output_tokens: r.output } };
  } catch (e) {
    const m = (e as Error).message;
    const big = m.match(/maximum context length is (\d+)/);
    if (big) throw new ProviderError(413, m, true, { tooLarge: true, limit: Number(big[1]) });
    throw new ProviderError(/repeating/.test(m) ? 500 : 503, m, true);
  }
}

import "server-only";
/**
 * 참고 사이트 구경 (v2.2.3)
 * - 실행파일: 앱의 보이지 않는 창(desktop/look.cjs)이 진짜로 열어 색·글꼴·배치를 잰다
 * - 서버 설치형: HTML과 CSS를 받아 많이 쓴 값을 센다 (배치까지는 못 잰다)
 * 글·그림·로고는 가져오지 않는다. 사이트가 막으면 억지로 열지 않고 다음 사이트로 넘어간다.
 */
import type { PoolClient } from "pg";
import { tx } from "./i18n";
import { cssLook, lookText, type Look } from "./look-text";
import { checkPublicUrl, fetchText, noteRead } from "./web";

type Port = { postMessage: (m: unknown) => void; on: (e: "message", f: (m: { data: unknown }) => void) => void };
type Reply = { looked: number; data?: { home: Look; list: Look | null }; error?: string };
const port = () => (process.env.ORCH_CAN_LOOK === "1" ? (process as unknown as { parentPort?: Port }).parentPort : undefined);
const G = globalThis as unknown as { __orchLook?: { n: number; wait: Map<number, (r: Reply) => void> } };

function viaWindow(p: Port, url: string): Promise<{ home: Look; list: Look | null }> {
  if (!G.__orchLook) {
    const s = (G.__orchLook = { n: 0, wait: new Map() });
    p.on("message", (m) => { const r = m.data as Reply; if (r && typeof r === "object" && s.wait.has(r.looked)) { s.wait.get(r.looked)!(r); s.wait.delete(r.looked); } });
  }
  const s = G.__orchLook, id = ++s.n;
  return new Promise((ok, no) => {
    const t = setTimeout(() => { s.wait.delete(id); no(new Error("timeout")); }, 90_000);
    s.wait.set(id, (r) => { clearTimeout(t); if (r.data?.home) ok(r.data); else no(new Error(r.error || "failed")); });
    p.postMessage({ look: url, id });
  });
}

export type Seen = { url: string; short: string; full: string; measured: boolean };
export async function lookAt(db: PoolClient, u: string, taskId?: string): Promise<Seen> {
  const url = checkPublicUrl(u).toString();
  try {
    const p = port();
    if (p) {
      const { home, list } = await viaWindow(p, url);
      if (home.blocked) throw new Error(tx("사이트가 구경을 막아 두었어요"));
      await noteRead(db, url, true, taskId);
      return { url: checkPublicUrl(home.url).toString(), short: lookText(home, list, false), full: lookText(home, list), measured: true };
    }
    const page = await fetchText(url);
    const sheets = [...page.text.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).filter((t) => /stylesheet/i.test(t)).map((t) => t.match(/href=["']?([^"'\s>]+)/i)?.[1]).filter((x): x is string => !!x).slice(0, 5);
    const css = await Promise.allSettled(sheets.map((h) => fetchText(new URL(h.replace(/&amp;/g, "&"), page.url).toString())));
    const inline = [...page.text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join("\n");
    const text = cssLook([inline, ...css.map((c) => (c.status === "fulfilled" ? c.value.text : ""))].join("\n"));
    if (!text) throw new Error(tx("디자인을 읽을 수 없어요"));
    await noteRead(db, url, true, taskId);
    return { url: page.url, short: text, full: text, measured: false };
  } catch (e) { await noteRead(db, url, false, taskId); throw e; }
}

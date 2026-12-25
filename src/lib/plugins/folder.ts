import "server-only";
/**
 * 위키 폴더 플러그인: 내 컴퓨터의 마크다운 폴더(LLM 위키, 옵시디언 등)를 팀의 지식 창고로 쓴다.
 * index.md(차례)를 먼저 읽고, 일과 관련 있는 글을 찾아 읽는다. 새 글을 쓰면 차례와 log.md에도 한 줄 남긴다.
 * 고른 폴더 밖은 읽지도 쓰지도 않는다 (바로가기로 밖을 가리키는 것도 막음).
 */
import { homedir } from "node:os";
import { HttpError } from "../http";
import { tx } from "../i18n";
import type { PluginTool } from "./types";

// 어느 폴더를 읽을지는 쓰는 사람이 정한다. 빌드 도구가 '이 프로젝트 폴더 전체를 읽는다'고 짐작해 모두 묶지 않도록 이렇게 부른다
const path = process.getBuiltinModule("node:path"), fs = process.getBuiltinModule("node:fs").promises;

const TEXT = /\.(md|markdown|mdx|txt)$/i, SKIP = /^(\.|node_modules$|__pycache__$)/;
const MAX_FILES = 3000, MAX_BYTES = 400_000;
export const FOLDER_TOOLS: PluginTool[] = [
  { name: "search", description: "위키에서 관련 글 찾기", schema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] }, write: false },
  { name: "read", description: "위키 글 하나 읽기", schema: { type: "object", properties: { path: { type: "string" } }, required: ["path"] }, write: false },
  { name: "write_page", description: "위키에 글 저장하기 (차례와 기록에도 남김)", schema: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"] }, write: true },
];

export async function checkFolder(p: string): Promise<string> {
  const full = p.trim().replace(/^~(?=$|[\\/])/, homedir()).replace(/\\ /g, " ");
  if (!path.isAbsolute(full)) throw new HttpError(400, "폴더의 전체 경로를 골라 주세요.");
  let real: string;
  try { real = await fs.realpath(full); if (!(await fs.stat(real)).isDirectory()) throw new Error(); } catch { throw new HttpError(400, "그 폴더를 찾지 못했어요."); }
  if (real === path.parse(real).root || real === await fs.realpath(homedir())) throw new HttpError(400, "컴퓨터 전체나 내 홈 폴더 전체는 고를 수 없어요. 그 안의 폴더 하나를 골라 주세요.");
  return real;
}

/** 폴더 고르기 화면: 이 폴더 안의 폴더 이름만 보여 준다 */
export async function browse(p?: string) {
  const at = path.resolve(p?.trim() || homedir());
  let items: { name: string; path: string }[] = [], notes = 0;
  try {
    const list = await fs.readdir(at, { withFileTypes: true });
    items = list.filter((d) => d.isDirectory() && !SKIP.test(d.name)).map((d) => ({ name: d.name, path: path.join(at, d.name) })).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 300);
    notes = list.filter((d) => d.isFile() && TEXT.test(d.name)).length;
  } catch { throw new HttpError(400, "이 폴더는 열 수 없어요."); }
  const up = path.dirname(at);
  return { path: at, up: up === at ? null : up, items, notes };
}

async function files(root: string): Promise<string[]> {
  const out: string[] = [], queue = [root];
  while (queue.length && out.length < MAX_FILES) {
    const dir = queue.shift()!;
    for (const d of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (SKIP.test(d.name) || d.isSymbolicLink()) continue;
      const f = path.join(dir, d.name);
      if (d.isDirectory()) queue.push(f); else if (TEXT.test(d.name)) out.push(f);
    }
  }
  return out;
}
/** 폴더 안의 진짜 위치인지 확인 */
async function inside(root: string, rel: string): Promise<string> {
  const f = path.resolve(root, rel.replace(/^[/\\]+/, "")), out = (x: string) => x !== root && !x.startsWith(root + path.sep);
  if (out(f) || !TEXT.test(f) || path.relative(root, f).split(path.sep).some((x) => SKIP.test(x))) throw new Error(tx("위키 폴더 안의 글만 다룰 수 있어요."));
  // 이미 있는 가장 가까운 윗자리가 밖을 가리키면 막는다
  let at = f;
  for (;;) { try { if (out(await fs.realpath(at)) && await fs.realpath(at) !== root) throw new Error(tx("위키 폴더 안의 글만 다룰 수 있어요.")); break; } catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; at = path.dirname(at); } }
  return f;
}
const readSome = async (f: string) => { const h = await fs.open(f, "r"); try { const b = Buffer.alloc(MAX_BYTES); const { bytesRead } = await h.read(b, 0, MAX_BYTES, 0); return b.subarray(0, bytesRead).toString("utf8"); } finally { await h.close(); } };
const terms = (q: string) => [...new Set(q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1).map((w) => w.replace(/(에서|으로|에게|까지|부터|하는|해줘|은|는|이|가|을|를|의|에|로|와|과|도)$/u, "")).filter((w) => w.length > 1))].slice(0, 24);

export async function searchWiki(root: string, q: string, n = 3): Promise<{ path: string; title: string; text: string }[]> {
  const ws = terms(q), hits: { path: string; title: string; text: string; s: number }[] = [];
  if (!ws.length) return [];
  for (const f of await files(root)) {
    const rel = path.relative(root, f), text = await readSome(f).catch(() => "");
    if (/^(index|log)\.md$/i.test(rel) || !text) continue;
    const name = rel.toLowerCase(), low = text.toLowerCase();
    let s = 0;
    for (const w of ws) { if (name.includes(w)) s += 5; const c = low.split(w).length - 1; if (c) s += 1 + Math.min(2, Math.log2(c)); }
    if (s >= Math.min(4, ws.length + 1)) hits.push({ path: rel, title: text.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? path.basename(rel).replace(TEXT, ""), text, s });
  }
  return hits.sort((a, b) => b.s - a.s).slice(0, n).map(({ s: _s, ...h }) => h);
}
export async function indexOf(root: string): Promise<string> {
  for (const n of ["index.md", "Index.md", "INDEX.md", "README.md"]) { try { return await readSome(path.join(root, n)); } catch { /* 다음 이름 */ } }
  return "";
}
export async function countWiki(root: string) { return (await files(root)).length; }

export async function folderCall(root: string, tool: string, a: Record<string, unknown>): Promise<string> {
  if (tool === "search") return (await searchWiki(root, String(a.query ?? ""), 5)).map((h) => `## ${h.title} (${h.path})\n${h.text.slice(0, 1500)}`).join("\n\n") || tx("찾은 글이 없어요.");
  if (tool === "read") return readSome(await inside(root, String(a.path ?? "")));
  if (tool === "write_page") return writePage(root, String(a.path ?? ""), String(a.content ?? ""));
  throw new Error(tx("모르는 도구예요: {0}", [tool]));
}
/** 글 저장: 같은 이름이 있으면 덮어쓰지 않고 번호를 붙인다. 차례(index.md)와 기록(log.md)에 한 줄씩 보탠다 */
async function writePage(root: string, rel: string, content: string) {
  let name = rel.replace(/[<>:"|?*\u0000-\u001f]/g, " ").trim() || "page.md";
  if (!TEXT.test(name)) name += ".md";
  let f = await inside(root, name);
  for (let i = 2; await fs.stat(f).then(() => true, () => false); i++) f = await inside(root, name.replace(TEXT, (e) => ` ${i}${e}`));
  await fs.mkdir(path.dirname(f), { recursive: true });
  await fs.writeFile(f, content, { flag: "wx" });
  const at = path.relative(root, f).split(path.sep).join("/"), title = content.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? path.basename(at).replace(TEXT, "");
  const day = new Date().toLocaleDateString("sv-SE");
  const add = async (file: string, line: string) => {
    const p = path.join(root, file), old = await fs.readFile(p, "utf8").catch(() => null);
    if (await fs.lstat(p).then((s) => s.isSymbolicLink(), () => false)) return;
    await fs.appendFile(p, `${old === null || old.endsWith("\n") || !old ? "" : "\n"}${line}\n`);
  };
  await add("index.md", `- [${title.replace(/[[\]]/g, "")}](${encodeURI(at)})`);
  await add("log.md", `- ${day} ${tx("오케스트라가 저장")}: ${at}`);
  return tx("위키에 저장했어요: {0}", [at]);
}

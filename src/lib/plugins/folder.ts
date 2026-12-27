import "server-only";
/**
 * 위키 폴더 플러그인: 내 컴퓨터의 마크다운 폴더(LLM 위키, 옵시디언 등)를 팀의 지식 창고로 쓴다.
 * index.md(차례)와 규칙(AGENTS.md)을 먼저 읽고, 일과 관련 있는 글과 그 글이 가리키는 글을 읽는다. 새 글을 쓰면 차례와 log.md에도 한 줄 남긴다.
 * 모양은 LLM 위키의 약속을 따른다 (Karpathy의 글, 그리고 LLM Wiki 앱 github.com/nashsu/llm_wiki 의 폴더와 같아서 같은 폴더를 함께 열 수 있다):
 *   purpose.md(왜 만드는지) · schema.md(쓰는 규칙) · raw/sources/(원본 자료, 고치지 않음)
 *   wiki/index.md(차례) · wiki/log.md(기록) · wiki/{entities,concepts,sources,queries,synthesis,comparisons}/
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

export const KINDS = ["entities", "concepts", "sources", "queries", "synthesis", "comparisons"] as const;
const isDir = (p: string) => fs.lstat(p).then((s) => s.isDirectory(), () => false);
/** LLM 위키 모양의 폴더인지 (정리한 글을 두는 wiki/ 가 있는지) */
export const isWiki = (root: string) => isDir(path.join(root, "wiki"));
/** 차례·기록·규칙처럼 글이 아닌 것 */
const META = /^(index|log|schema|purpose|agents|claude)\.md$/i;

/** 새 위키 만들기: 고른 폴더 안에 LLM 위키 모양의 폴더를 하나 만든다. 같은 이름이 이미 있으면 건드리지 않는다 */
export async function createWiki(parent: string, name: string, purpose?: string): Promise<string> {
  const up = await fs.realpath(path.resolve(parent)).catch(() => { throw new HttpError(400, "그 폴더를 찾지 못했어요."); });
  const clean = name.replace(/[<>:"|?*\\/\u0000-\u001f]/g, " ").replace(/\s+/g, " ").replace(/^[.\s]+|[.\s]+$/g, "").slice(0, 60);
  if (!clean) throw new HttpError(400, "위키 이름을 적어 주세요.");
  const root = path.join(up, clean);
  try { await fs.mkdir(root); } catch (e) { throw new HttpError(400, (e as NodeJS.ErrnoException).code === "EEXIST" ? "같은 이름의 폴더가 이미 있어요. 다른 이름을 쓰거나 [있는 폴더 연결]을 눌러 주세요." : "이 폴더에는 만들 수 없어요. 다른 폴더를 골라 주세요."); }
  for (const d of ["raw/sources", "raw/assets", ...KINDS.map((k) => `wiki/${k}`)]) await fs.mkdir(path.join(root, d), { recursive: true });
  const put = (f: string, text: string) => fs.writeFile(path.join(root, f), text, { flag: "wx" });
  const list = (ls: string[]) => ls.map((l) => `- ${l}`).join("\n");
  await put("purpose.md", `# ${tx("이 위키를 만든 까닭")}\n\n${purpose?.trim() || tx("우리 팀이 알게 된 것을 한곳에 모아, 다음 일을 할 때 다시 쓴다.")}\n`);
  await put("schema.md", `# ${tx("위키 쓰는 규칙")}\n\n${list([
    tx("raw/sources/ 에는 원본 자료를 넣어요. 읽기만 하고 고치지 않아요."),
    tx("wiki/ 에는 정리한 글을 써요. 글 하나에 주제 하나만 담아요."),
    tx("사람·회사·제품은 entities, 개념과 방법은 concepts, 자료 요약은 sources, 팀이 끝낸 일은 queries 에 둬요."),
    tx("글 맨 위에는 type, title, sources 를 적고, 다른 글은 [[글 이름]] 으로 연결해요."),
    tx("새 글을 쓰면 index.md 에 한 줄, log.md 에 한 줄을 남겨요."),
  ])}\n`);
  await put("wiki/index.md", `# ${clean}\n\n${tx("이 위키에 있는 글의 차례예요. 글을 저장하면 한 줄씩 늘어나요.")}\n\n`);
  await put("wiki/log.md", `# ${tx("기록")}\n\n`);
  return root;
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
    if (META.test(path.basename(rel)) || !text) continue;
    const name = rel.toLowerCase(), low = text.toLowerCase();
    let s = 0;
    for (const w of ws) { if (name.includes(w)) s += 5; const c = low.split(w).length - 1; if (c) s += 1 + Math.min(2, Math.log2(c)); }
    if (s >= Math.min(4, ws.length + 1)) hits.push({ path: rel, title: text.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? path.basename(rel).replace(TEXT, ""), text, s });
  }
  return hits.sort((a, b) => b.s - a.s).slice(0, n).map(({ s: _s, ...h }) => h);
}
const first = async (root: string, names: string[]) => { for (const n of names) { try { return await readSome(await inside(root, n)); } catch { /* 다음 이름 */ } } return ""; };
export const indexOf = (root: string) => first(root, ["index.md", "Index.md", "INDEX.md", "wiki/index.md", "README.md"]);
/** 이 위키를 쓰는 규칙 (있으면) */
export const rulesOf = async (root: string) => [(await first(root, ["purpose.md"])).slice(0, 800), (await first(root, ["schema.md", "AGENTS.md", "CLAUDE.md"])).slice(0, 1200)].filter(Boolean).join("\n\n");
/** 글이 가리키는 다른 글들: [[제목]] 과 [이름](주소.md) */
export async function linkedFrom(root: string, from: { path: string; text: string }[], n = 2): Promise<{ path: string; title: string; text: string }[]> {
  const all = await files(root), out: { path: string; title: string; text: string }[] = [], seen = new Set(from.map((f) => f.path));
  const names = new Map(all.map((f) => [path.basename(f).replace(TEXT, "").toLowerCase(), f]));
  for (const f of from) for (const m of f.text.matchAll(/\[\[([^\]|#\n]+)[^\]\n]*\]\]|\]\((?!https?:|mailto:|#)([^)\s#]+)/g)) {
    if (out.length >= n) return out;
    let at: string | undefined;
    if (m[1]) at = names.get(m[1].trim().split("/").pop()!.toLowerCase());
    else { let to = m[2]; try { to = decodeURI(to); } catch { /* 그대로 */ } const x = path.resolve(root, path.dirname(f.path), to); at = all.includes(x) ? x : undefined; }
    const rel = at && path.relative(root, at);
    if (!at || !rel || seen.has(rel) || META.test(path.basename(rel))) continue;
    seen.add(rel);
    const text = await readSome(at).catch(() => "");
    if (text) out.push({ path: rel, title: text.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? path.basename(rel).replace(TEXT, ""), text });
  }
  return out;
}
export async function countWiki(root: string) { return (await files(root)).length; }

export async function folderCall(root: string, tool: string, a: Record<string, unknown>): Promise<string> {
  if (tool === "search") return (await searchWiki(root, String(a.query ?? ""), 5)).map((h) => `## ${h.title} (${h.path})\n${h.text.slice(0, 1500)}`).join("\n\n") || tx("찾은 글이 없어요.");
  if (tool === "read") return readSome(await inside(root, String(a.path ?? "")));
  if (tool === "write_page") return writePage(root, String(a.path ?? ""), String(a.content ?? ""));
  throw new Error(tx("모르는 도구예요: {0}", [tool]));
}
/** 글 저장: 같은 이름이 있으면 덮어쓰지 않고 번호를 붙인다. 차례(index.md)와 기록(log.md)에 한 줄씩 보탠다 */
const has = (p: string) => fs.lstat(p).then((s) => s.isFile(), () => false);
async function writePage(root: string, rel: string, content: string) {
  let name = rel.replace(/[<>:"|?*\u0000-\u001f]/g, " ").trim() || "page.md";
  if (!TEXT.test(name)) name += ".md";
  // LLM 위키 모양의 폴더면 정리한 글은 wiki/ 안에 둔다
  const wiki = await isWiki(root);
  if (!/[\\/]/.test(name) && wiki) name = `wiki/queries/${name}`;
  let f = await inside(root, name);
  for (let i = 2; await fs.stat(f).then(() => true, () => false); i++) f = await inside(root, name.replace(TEXT, (e) => ` ${i}${e}`));
  await fs.mkdir(path.dirname(f), { recursive: true });
  await fs.writeFile(f, content, { flag: "wx" });
  const at = path.relative(root, f).split(path.sep).join("/"), title = content.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? path.basename(at).replace(TEXT, "");
  const day = new Date().toLocaleDateString("sv-SE");
  // 차례와 기록이 wiki/ 안에 있는 위키면 거기에 적는다
  const book = async (n: string) => (!(await has(path.join(root, n))) && await has(path.join(root, "wiki", n)) ? `wiki/${n}` : n), index = await book("index.md");
  const add = async (file: string, line: string) => {
    const p = path.join(root, file), old = await fs.readFile(p, "utf8").catch(() => null);
    if (await fs.lstat(p).then((s) => s.isSymbolicLink(), () => false)) return;
    await fs.appendFile(p, `${old === null || old.endsWith("\n") || !old ? "" : "\n"}${line}\n`);
  };
  const base = path.basename(at).replace(TEXT, "");
  if (wiki) { await add(index, `- [[${base}${title === base ? "" : `|${title.replace(/[[\]|]/g, "")}`}]]`); await add(await book("log.md"), `## [${day}] write | ${title}\n- ${at} (Orchestra)`); return tx("위키에 저장했어요: {0}", [at]); }
  await add(index, `- [${title.replace(/[[\]]/g, "")}](${encodeURI(index.startsWith("wiki/") ? path.posix.relative("wiki", at) : at)})`);
  await add(await book("log.md"), `- ${day} ${tx("오케스트라가 저장")}: ${at}`);
  return tx("위키에 저장했어요: {0}", [at]);
}

const day = () => new Date().toLocaleDateString("sv-SE");
export const front = (o: Record<string, string | string[]>) => `---\n${Object.entries(o).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join("\n")}\n---\n\n`;
const linkTo = (h: { path: string; title: string }) => { const b = path.basename(h.path).replace(TEXT, ""); return `[[${b}${b === h.title ? "" : `|${h.title.replace(/[[\]|]/g, "")}`}]]`; };

/** 끝난 일을 위키 글로: 누가 언제 만들었는지와 관련 글을 붙여 새 글로 저장한다 (있던 글은 고치지 않는다) */
export async function saveResult(root: string, d: { title: string; content: string; maker: string; project: string }) {
  const name = d.title.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "page";
  const near = await searchWiki(root, d.title, 3);
  const body = d.content.replace(/^\uFEFF?---\n[\s\S]*?\n---\n/, "").trim();
  const text = `${front({ type: "query", title: d.title, created: day(), project: d.project, by: `Orchestra (${d.maker})`, sources: [] })}${/^#\s/.test(body) ? "" : `# ${d.title}\n\n`}${body}\n`
    + (near.length ? `\n## ${tx("관련 글")}\n${near.map((h) => `- ${linkTo(h)}`).join("\n")}\n` : "");
  return writePage(root, `${name}.md`, text);
}

// ───────── 위키 화면과 자료 정리(ingest)에 쓰는 것 ─────────
export type WikiPage = { path: string; title: string; kind: string };
const titleOf = (text: string, rel: string) => text.match(/^title:\s*"?(.+?)"?\s*$/m)?.[1] ?? text.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? path.basename(rel).replace(TEXT, "");
/** 정리한 글의 목록 (위키 모양이 아니면 폴더 안의 모든 글) */
export async function pagesOf(root: string): Promise<WikiPage[]> {
  const wiki = await isWiki(root), out: WikiPage[] = [];
  for (const f of await files(wiki ? path.join(root, "wiki") : root)) {
    const rel = path.relative(root, f).split(path.sep).join("/");
    if (META.test(path.basename(rel))) continue;
    const kind = rel.split("/")[1] ?? "";
    out.push({ path: rel, title: titleOf((await readSome(f).catch(() => "")).slice(0, 2000), rel), kind: wiki && (KINDS as readonly string[]).includes(kind) ? kind : "" });
  }
  return out;
}
export const SOURCE = /\.(md|markdown|txt|csv|pdf|docx|xlsx|pptx|hwpx?|html?)$/i;
const BOOK = ".orchestra/ingest.json"; // 어떤 자료를 언제 판으로 정리했는지
type Done = Record<string, { stamp: string; page: string; sum: string }>;
const readDone = async (root: string): Promise<Done> => { try { return JSON.parse(await fs.readFile(path.join(root, BOOK), "utf8")) as Done; } catch { return {}; } };
export async function markDone(root: string, rel: string, d: Done[string]) {
  await fs.mkdir(path.join(root, ".orchestra"), { recursive: true });
  await fs.writeFile(path.join(root, BOOK), JSON.stringify({ ...(await readDone(root)), [rel]: d }, null, 1));
}
/** raw/ 에 있는 원본 자료와, 아직 정리하지 않은 것. LLM Wiki 앱이 이미 정리한 자료는 다시 하지 않는다 */
export async function sourcesOf(root: string): Promise<{ all: number; fresh: { path: string; stamp: string; old?: Done[string] }[] }> {
  if (!(await isWiki(root))) return { all: 0, fresh: [] };
  const done = await readDone(root), fresh: { path: string; stamp: string; old?: Done[string] }[] = [];
  const known = (await Promise.all((await fs.readdir(path.join(root, "wiki", "sources")).catch(() => [] as string[])).filter((n) => TEXT.test(n)).map((n) => readSome(path.join(root, "wiki", "sources", n)).then((t) => t.slice(0, 1500), () => "")))).join("\n");
  let all = 0;
  const queue = [path.join(root, "raw")];
  while (queue.length && all < 1000) {
    const at = queue.shift()!;
    for (const d of await fs.readdir(at, { withFileTypes: true }).catch(() => [])) {
      if (SKIP.test(d.name) || d.name === "assets") continue;
      const f = path.join(at, d.name);
      if (d.isDirectory()) { queue.push(f); continue; }
      if (!d.isFile() || !SOURCE.test(d.name)) continue;
      all++;
      const s = await fs.stat(f), rel = path.relative(root, f).split(path.sep).join("/"), stamp = `${s.size}-${Math.round(s.mtimeMs)}`, old = done[rel];
      if (old ? old.stamp !== stamp : !known.includes(d.name)) fresh.push({ path: rel, stamp, old });
    }
  }
  return { all, fresh };
}
/** 원본 자료 읽기 (raw/ 안의 진짜 파일만) */
export async function readSource(root: string, rel: string, max: number): Promise<Uint8Array> {
  const raw = path.join(root, "raw"), f = await fs.realpath(path.join(root, rel));
  if (!f.startsWith(raw + path.sep)) throw new Error(tx("위키 폴더 안의 글만 다룰 수 있어요."));
  if ((await fs.stat(f)).size > max) throw new Error(tx("파일이 너무 커요. 하나에 {0}MB까지 올릴 수 있어요.", [max / 1024 / 1024]));
  return fs.readFile(f);
}
/** 원본 자료 넣기: 같은 이름이 있으면 번호를 붙인다 */
export async function addSource(root: string, name: string, bytes: Uint8Array): Promise<string> {
  if (!(await isWiki(root))) throw new HttpError(400, "LLM 위키 모양의 폴더에만 자료를 넣을 수 있어요.");
  const dir = path.join(root, "raw", "sources"); await fs.mkdir(dir, { recursive: true });
  if ((await fs.realpath(dir)) !== dir) throw new HttpError(400, "위키 폴더 안의 글만 다룰 수 있어요.");
  const clean = name.replace(/[<>:"|?*\\/\u0000-\u001f]/g, "_").replace(/^\.+/, "") || "source.txt", ext = path.extname(clean), base = clean.slice(0, clean.length - ext.length);
  for (let i = 1; ; i++) { const n = i === 1 ? clean : `${base} ${i}${ext}`; try { await fs.writeFile(path.join(dir, n), bytes, { flag: "wx" }); return n; } catch (e) { if ((e as NodeJS.ErrnoException).code !== "EEXIST" || i > 200) throw e; } }
}
const slug = (t: string) => t.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 70) || "page";
/**
 * 정리한 글들을 한꺼번에 쓴다. 이미 있는 사람·개념 글에는 새로 알게 된 것을 아래에 덧붙이고, 있던 글은 지우지 않는다.
 * 없는 글을 가리키는 [[링크]]는 보통 글자로 바꾼다 (AI가 지어낸 링크가 남지 않게)
 */
export async function writeIngest(root: string, src: { path: string; old?: Done[string] }, summary: { title: string; body: string }, pages: { kind: "entities" | "concepts"; title: string; body: string }[]) {
  const hash = (t: string) => process.getBuiltinModule("node:crypto").createHash("sha256").update(t).digest("hex");
  const name = path.basename(src.path), today = day(), existing = await pagesOf(root), names = new Map(existing.map((p) => [path.basename(p.path).replace(TEXT, "").toLowerCase(), p.path]));
  const sName = slug(name.replace(/\.[^.]+$/, "")), can = new Set([...names.keys(), sName.toLowerCase(), ...pages.map((p) => slug(p.title).toLowerCase())]);
  const fixLinks = (t: string) => t.replace(/\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g, (m, to: string, as?: string) => (can.has(slug(to).toLowerCase()) ? `[[${slug(to)}${as ? `|${as}` : ""}]]` : as ?? to));
  const trim = (b: string, t: string) => fixLinks(b.replace(/^---\n[\s\S]*?\n---\n/, "").trim().replace(new RegExp(`^#\\s+${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\n`), "").trim());
  const made: string[] = [], grown: string[] = [];
  // 자료 요약: 우리가 썼고 그 뒤로 아무도 고치지 않은 글이면 새로 쓰고, 고친 글이면 새 이름으로 둔다
  const text = `${front({ type: "source", title: summary.title, created: today, sources: [name] })}# ${summary.title}\n\n${trim(summary.body, summary.title)}\n`;
  let rel = `wiki/sources/${sName}.md`;
  const mine = src.old && (await readSome(await inside(root, src.old.page)).catch(() => null));
  if (mine != null && hash(mine) === src.old!.sum) { rel = src.old!.page; await fs.writeFile(await inside(root, rel), text); }
  else { for (let i = 2; await has(path.join(root, rel)); i++) rel = `wiki/sources/${sName} ${i}.md`; const f = await inside(root, rel); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, text, { flag: "wx" }); made.push(rel); }
  const srcLink = `[[${path.basename(rel).replace(TEXT, "")}]]`;
  for (const p of pages) {
    const body = trim(p.body, p.title), n = slug(p.title), at = names.get(n.toLowerCase());
    if (!body) continue;
    if (at && at !== rel) {
      const f = await inside(root, at), old = await fs.readFile(f, "utf8");
      if (!old.includes(srcLink)) { await fs.appendFile(f, `${old.endsWith("\n") ? "" : "\n"}\n## ${tx("{0}에서 더 알게 된 것", [srcLink])} (${today})\n\n${body}\n`); grown.push(at); }
      continue;
    }
    const to = `wiki/${p.kind}/${n}.md`, f = await inside(root, to);
    await fs.mkdir(path.dirname(f), { recursive: true });
    try { await fs.writeFile(f, `${front({ type: p.kind === "entities" ? "entity" : "concept", title: p.title, created: today, sources: [name] })}# ${p.title}\n\n${body}\n\n${tx("출처")}: ${srcLink}\n`, { flag: "wx" }); made.push(to); names.set(n.toLowerCase(), to); } catch { /* 같은 이름을 두 번 준 것 */ }
  }
  const put = async (file: string, line: string) => { const f = path.join(root, "wiki", file); if (await fs.lstat(f).then((s) => s.isSymbolicLink(), () => false)) return; const old = await fs.readFile(f, "utf8").catch(() => ""); await fs.appendFile(f, `${!old || old.endsWith("\n") ? "" : "\n"}${line}\n`); };
  for (const m of made) await put("index.md", `- [[${path.basename(m).replace(TEXT, "")}]]`);
  await put("log.md", `## [${today}] ingest | ${name}\n- ${[...made, ...grown.map((g) => `${g} (+)`)].join(", ")} (Orchestra)`);
  return { page: rel, sum: hash(text), made: made.length, grown: grown.length };
}

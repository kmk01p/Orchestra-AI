// 결과물(마크다운)을 워드·엑셀·PPT·한글 파일로 바꾼다. 브라우저에서만 쓰고,
// 무거운 라이브러리는 버튼을 눌렀을 때만 불러온다 (첫 화면을 가볍게).
import type { Token, Tokens } from "marked";

import { readSite } from "./preview/files";
export type ExportKind = "docx" | "xlsx" | "pptx" | "hwpx" | "md";
export const EXPORT_KINDS: ExportKind[] = ["docx", "xlsx", "pptx", "hwpx", "md"];
const MIME: Record<ExportKind, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  hwpx: "application/hwp+zip",
  md: "text/markdown",
};
const FONT = "Malgun Gothic";

export type Run = { text: string; bold?: boolean; italic?: boolean; code?: boolean };

// 문장 안의 **굵게**, *기울임*, `코드`, [링크](주소)를 조각으로
function runs(tokens: Token[] | undefined, st: Omit<Run, "text"> = {}): Run[] {
  const out: Run[] = [];
  for (const t of tokens ?? []) {
    const tt = t as Tokens.Generic;
    if (t.type === "strong") out.push(...runs(tt.tokens, { ...st, bold: true }));
    else if (t.type === "em") out.push(...runs(tt.tokens, { ...st, italic: true }));
    else if (t.type === "codespan") out.push({ ...st, code: true, text: unesc(String(tt.text)) });
    else if (t.type === "br") out.push({ ...st, text: "\n" });
    else if (t.type === "link") out.push(...runs(tt.tokens, st), ...(tt.href && tt.href !== tt.text ? [{ ...st, text: ` (${tt.href})` }] : []));
    else if (tt.tokens) out.push(...runs(tt.tokens, st));
    else out.push({ ...st, text: unesc(String(tt.text ?? tt.raw ?? "")) });
  }
  return out;
}
const unesc = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
export const plain = (r: Run[]) => r.map((x) => x.text).join("");

// 문서를 단순한 블록 목록으로 (모든 형식이 같은 걸 쓴다)
export type Block =
  | { k: "h"; level: number; runs: Run[] }
  | { k: "p"; runs: Run[] }
  | { k: "li"; runs: Run[]; ordered: boolean; n: number; depth: number }
  | { k: "code"; text: string }
  | { k: "quote"; runs: Run[] }
  | { k: "table"; head: Run[][]; rows: Run[][][] }
  | { k: "hr" };

export async function toBlocks(md: string): Promise<Block[]> {
  const { lexer } = await import("marked");
  const out: Block[] = [];
  const walk = (tokens: Token[], depth = 0) => {
    for (const t of tokens) {
      if (t.type === "heading") out.push({ k: "h", level: (t as Tokens.Heading).depth, runs: runs(t.tokens) });
      else if (t.type === "paragraph" || t.type === "text") out.push({ k: "p", runs: runs((t as Tokens.Paragraph).tokens ?? [{ type: "text", raw: t.raw, text: (t as Tokens.Text).text } as Token]) });
      else if (t.type === "list") {
        const l = t as Tokens.List;
        l.items.forEach((it, i) => {
          const first = it.tokens.filter((x) => x.type === "text" || x.type === "paragraph");
          const rest = it.tokens.filter((x) => x.type !== "text" && x.type !== "paragraph");
          const r = first.flatMap((x) => runs((x as Tokens.Text).tokens ?? [x]));
          if (it.task) r.unshift({ text: it.checked ? "☑ " : "☐ " });
          out.push({ k: "li", runs: r, ordered: l.ordered, n: (Number(l.start) || 1) + i, depth });
          walk(rest, depth + 1);
        });
      } else if (t.type === "code") out.push({ k: "code", text: (t as Tokens.Code).text });
      else if (t.type === "blockquote") out.push({ k: "quote", runs: runs((t as Tokens.Blockquote).tokens.flatMap((x) => (x as Tokens.Paragraph).tokens ?? [x])) });
      else if (t.type === "table") {
        const tb = t as Tokens.Table;
        out.push({ k: "table", head: tb.header.map((c) => runs(c.tokens)), rows: tb.rows.map((row) => row.map((c) => runs(c.tokens))) });
      } else if (t.type === "hr") out.push({ k: "hr" });
      else if (t.type === "html") { const s = t.raw.replace(/<[^>]+>/g, "").trim(); if (s) out.push({ k: "p", runs: [{ text: s }] }); }
    }
  };
  walk(lexer(md));
  return out;
}

// ───────── 워드 ─────────
async function docx(title: string, md: string): Promise<Blob> {
  const D = await import("docx");
  const blocks = await toBlocks(md);
  const tr = (r: Run[], extra: { bold?: boolean; size?: number; color?: string } = {}) =>
    r.flatMap((x) => x.text.split("\n").map((s, i) => new D.TextRun({ text: s, break: i > 0 ? 1 : undefined, bold: x.bold || extra.bold, italics: x.italic, size: extra.size, color: extra.color, font: x.code ? "Consolas" : undefined })));
  const H = [D.HeadingLevel.HEADING_1, D.HeadingLevel.HEADING_2, D.HeadingLevel.HEADING_3, D.HeadingLevel.HEADING_4, D.HeadingLevel.HEADING_5, D.HeadingLevel.HEADING_6];
  const children: (InstanceType<typeof D.Paragraph> | InstanceType<typeof D.Table>)[] = [
    new D.Paragraph({ heading: D.HeadingLevel.TITLE, children: [new D.TextRun({ text: title })] }),
  ];
  const cell = (r: Run[], head = false) => new D.TableCell({
    children: [new D.Paragraph({ children: tr(r, { bold: head }) })],
    shading: head ? { type: D.ShadingType.CLEAR, color: "auto", fill: "E8EEFD" } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
  });
  for (const b of blocks) {
    if (b.k === "h") children.push(new D.Paragraph({ heading: H[Math.min(5, b.level - 1)], children: tr(b.runs) }));
    else if (b.k === "p") children.push(new D.Paragraph({ children: tr(b.runs), spacing: { after: 120 } }));
    else if (b.k === "li") children.push(b.ordered
      ? new D.Paragraph({ children: [new D.TextRun(`${b.n}. `), ...tr(b.runs)], indent: { left: 360 * (b.depth + 1), hanging: 280 } })
      : new D.Paragraph({ children: tr(b.runs), bullet: { level: Math.min(8, b.depth) } }));
    else if (b.k === "code") for (const line of b.text.split("\n")) children.push(new D.Paragraph({ children: [new D.TextRun({ text: line || " ", font: "Consolas", size: 19 })], shading: { type: D.ShadingType.CLEAR, color: "auto", fill: "F3F4F7" } }));
    else if (b.k === "quote") children.push(new D.Paragraph({ children: tr(b.runs, { color: "555555" }), indent: { left: 480 }, border: { left: { style: D.BorderStyle.SINGLE, size: 12, color: "1240E0", space: 8 } } }));
    else if (b.k === "table") {
      children.push(new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE }, rows: [new D.TableRow({ tableHeader: true, children: b.head.map((c) => cell(c, true)) }), ...b.rows.map((row) => new D.TableRow({ children: b.head.map((_, i) => cell(row[i] ?? [])) }))] }));
      children.push(new D.Paragraph({ children: [] }));
    } else if (b.k === "hr") children.push(new D.Paragraph({ children: [], border: { bottom: { style: D.BorderStyle.SINGLE, size: 6, color: "CCCCCC", space: 4 } } }));
  }
  const doc = new D.Document({
    creator: "Orchestra", title,
    styles: { default: { document: { run: { font: FONT, size: 22 } } } },
    sections: [{ children }],
  });
  return D.Packer.toBlob(doc);
}

// ───────── 엑셀 (표마다 시트 하나) ─────────
const xesc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const colName = (i: number) => { let s = ""; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
// 숫자처럼 보이는 칸은 숫자로 (쉼표, %, 원 단위 허용)
export function asNumber(s: string): number | null {
  const t = s.trim();
  if (!/^[-+]?[\d,]*\.?\d+%?$/.test(t) || /^0\d/.test(t) || (t.includes(",") && !/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?%?$/.test(t))) return null;
  const n = Number(t.replace(/[,%]/g, ""));
  return Number.isFinite(n) ? (t.endsWith("%") ? n / 100 : n) : null;
}
export type Sheet = { name: string; rows: { cells: string[]; bold?: boolean }[] };
export function sheetsOf(title: string, blocks: Block[], heading: string): Sheet[] {
  const sheets: Sheet[] = [];
  let lastH = title;
  for (const b of blocks) {
    if (b.k === "h") lastH = plain(b.runs);
    if (b.k === "table") sheets.push({ name: lastH, rows: [{ cells: b.head.map(plain), bold: true }, ...b.rows.map((r) => ({ cells: b.head.map((_, i) => plain(r[i] ?? [])) }))] });
  }
  // 표가 없으면(또는 글도 있으면) 글 전체를 한 시트에
  const text: Sheet["rows"] = [{ cells: [title], bold: true }];
  for (const b of blocks) {
    if (b.k === "h") text.push({ cells: [plain(b.runs)], bold: true });
    else if (b.k === "p" || b.k === "quote") text.push({ cells: [plain(b.runs)] });
    else if (b.k === "li") text.push({ cells: [`${"  ".repeat(b.depth)}${b.ordered ? `${b.n}.` : "•"} ${plain(b.runs)}`] });
    else if (b.k === "code") for (const l of b.text.split("\n")) text.push({ cells: [l] });
  }
  if (!sheets.length || text.length > 1) sheets.unshift({ name: heading, rows: text });
  // 시트 이름: 31자, 금지 문자 빼고, 겹치지 않게
  const used = new Set<string>();
  for (const s of sheets) {
    const base = (s.name.replace(/[\\/?*[\]:]/g, " ").trim() || "Sheet").slice(0, 28);
    let n = base, i = 2;
    while (used.has(n.toLowerCase())) n = `${base} ${i++}`;
    used.add(n.toLowerCase()); s.name = n;
  }
  return sheets;
}
async function xlsx(title: string, md: string, heading: string): Promise<Blob> {
  const { zipSync, strToU8 } = await import("fflate");
  const sheets = sheetsOf(title, await toBlocks(md), heading);
  const files: Record<string, Uint8Array> = {};
  const put = (p: string, s: string) => { files[p] = strToU8(s); };
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  put("[Content_Types].xml", X + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`);
  put("_rels/.rels", X + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  put("docProps/core.xml", X + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xesc(title)}</dc:title><dc:creator>Orchestra</dc:creator></cp:coreProperties>`);
  put("xl/workbook.xml", X + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${xesc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`);
  put("xl/_rels/workbook.xml.rels", X + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  // 0 기본, 1 굵게+연한 파랑 배경(머리글), 2 퍼센트
  put("xl/styles.xml", X + `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.##%"/></numFmts><fonts count="2"><font><sz val="11"/><name val="${FONT}"/></font><font><b/><sz val="11"/><name val="${FONT}"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EEFD"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`);
  sheets.forEach((s, si) => {
    const ncol = Math.max(1, ...s.rows.map((r) => r.cells.length));
    const widths = Array.from({ length: ncol }, (_, c) => Math.min(60, Math.max(8, ...s.rows.map((r) => [...(r.cells[c] ?? "")].reduce((w, ch) => w + (ch.charCodeAt(0) > 0x2e80 ? 2 : 1), 0) + 2))));
    const rows = s.rows.map((r, ri) => `<row r="${ri + 1}">${r.cells.map((v, ci) => {
      const ref = `${colName(ci)}${ri + 1}`;
      const n = r.bold ? null : asNumber(v);
      if (n !== null) return `<c r="${ref}"${v.trim().endsWith("%") ? ' s="2"' : ""}><v>${n}</v></c>`;
      return v ? `<c r="${ref}" t="inlineStr"${r.bold ? ' s="1"' : ""}><is><t xml:space="preserve">${xesc(v)}</t></is></c>` : "";
    }).join("")}</row>`).join("");
    put(`xl/worksheets/sheet${si + 1}.xml`, X + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${s.rows[0]?.bold && s.rows.length > 1 && ncol > 1 ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : ""}<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows}</sheetData></worksheet>`);
  });
  return new Blob([zipSync(files) as BlobPart], { type: MIME.xlsx });
}

// ───────── PPT (큰 제목마다 슬라이드 한 장, 길면 나눈다) ─────────
type Slide = { title: string; lines: { text: string; depth: number; bold?: boolean }[]; table?: string[][] };
export function slidesOf(title: string, blocks: Block[]): Slide[] {
  const top = Math.min(3, ...blocks.filter((b) => b.k === "h").map((b) => (b as { level: number }).level));
  const slides: Slide[] = [];
  let cur: Slide | null = null;
  const open = (t: string) => { cur = { title: t, lines: [] }; slides.push(cur); return cur; };
  const at = () => cur ?? open(title);
  for (const b of blocks) {
    if (b.k === "h" && b.level <= top) { open(plain(b.runs)); continue; }
    const s = at();
    if (b.k === "h") s.lines.push({ text: plain(b.runs), depth: 0, bold: true });
    else if (b.k === "p" || b.k === "quote") s.lines.push({ text: plain(b.runs), depth: 0 });
    else if (b.k === "li") s.lines.push({ text: (b.ordered ? `${b.n}. ` : "") + plain(b.runs), depth: b.depth + (b.ordered ? 0 : 1) });
    else if (b.k === "code") s.lines.push({ text: b.text.split("\n").slice(0, 8).join("\n"), depth: 0 });
    else if (b.k === "table") {
      const t = [b.head.map(plain), ...b.rows.map((r) => b.head.map((_, i) => plain(r[i] ?? [])))];
      if (!s.lines.length) slides.splice(slides.indexOf(s), 1); // 제목만 있던 빈 장은 표 장으로 대신
      for (let i = 1; i < t.length || i === 1; i += 10) slides.push({ title: s.title, lines: [], table: [t[0], ...t.slice(i, i + 10)] });
      cur = null;
      const keep = s.title;
      open(keep); // 표 다음 글은 같은 제목의 새 장에
      if (slides.length) (slides[slides.length - 1] as Slide & { cont?: boolean }).cont = true;
    }
  }
  // 한 장에 글이 너무 많으면 나눈다 (줄 8개 또는 600자)
  const out: Slide[] = [];
  for (const s of slides) {
    if (s.table) { out.push(s); continue; }
    if (!s.lines.length) { if (!(s as { cont?: boolean }).cont) out.push(s); continue; }
    let part: Slide = { title: s.title, lines: [] }, chars = 0, n = 0;
    for (const l of s.lines) {
      if (part.lines.length && (part.lines.length >= 8 || chars + l.text.length > 600)) { out.push(part); part = { title: `${s.title} (${++n + 1})`, lines: [] }; chars = 0; }
      part.lines.push(l); chars += l.text.length;
    }
    out.push(part);
  }
  return out.filter((s) => s.table || s.lines.length || s.title !== title);
}
async function pptx(title: string, md: string, sub: string): Promise<Blob> {
  const P = (await import("pptxgenjs")).default;
  const p = new P();
  p.layout = "LAYOUT_WIDE"; p.title = title; p.author = "Orchestra";
  const INK = "1B1F2A", BLUE = "1240E0";
  const first = p.addSlide();
  first.background = { color: "FFFFFF" };
  first.addShape(p.ShapeType.rect, { x: 0, y: 0, w: 0.25, h: 7.5, fill: { color: BLUE } });
  first.addText(title, { x: 0.9, y: 2.4, w: 11.5, h: 1.6, fontFace: FONT, fontSize: 40, bold: true, color: INK, valign: "bottom" });
  first.addText(sub, { x: 0.9, y: 4.1, w: 11.5, h: 0.6, fontFace: FONT, fontSize: 18, color: "667085" });
  for (const s of slidesOf(title, await toBlocks(md))) {
    const sl = p.addSlide();
    sl.addShape(p.ShapeType.rect, { x: 0.6, y: 0.55, w: 0.12, h: 0.7, fill: { color: BLUE } });
    sl.addText(s.title, { x: 0.9, y: 0.45, w: 11.8, h: 0.9, fontFace: FONT, fontSize: 28, bold: true, color: INK, fit: "shrink" });
    if (s.table) {
      const [head, ...rows] = s.table;
      sl.addTable([
        head.map((t) => ({ text: t, options: { bold: true, fill: { color: "E8EEFD" }, color: INK } })),
        ...rows.map((r) => r.map((t) => ({ text: t }))),
      ], { x: 0.6, y: 1.6, w: 12.1, fontFace: FONT, fontSize: 13, color: INK, border: { type: "solid", pt: 0.5, color: "D0D5DD" }, autoPage: false });
    } else if (s.lines.length) {
      sl.addText(s.lines.map((l) => ({
        text: l.text,
        options: { bullet: l.depth > 0 ? { indent: 18 } : false, indentLevel: Math.max(0, l.depth - 1), bold: l.bold, breakLine: true, paraSpaceAfter: 6 },
      })), { x: 0.9, y: 1.6, w: 11.8, h: 5.4, fontFace: FONT, fontSize: 18, color: INK, valign: "top", fit: "shrink" });
    }
  }
  return (await p.write({ outputType: "blob" })) as Blob;
}

// ───────── 한글 (.hwpx) ─────────
async function hwpx(title: string, md: string): Promise<Blob> {
  const { markdownToHwpx } = await import("hwp-convert");
  const bytes = await markdownToHwpx(`# ${title}\n\n${md}`, { title, creator: "Orchestra" } as never);
  return new Blob([bytes as BlobPart], { type: MIME.hwpx });
}

export const safeName = (s: string) => (s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim() || "document").slice(0, 120);

/** 결과물을 고른 형식의 파일로. labels: 번역된 "본문"·부제 글자 */
export async function exportDoc(kind: ExportKind, title: string, md: string, labels: { sheet: string; sub: string }): Promise<{ filename: string; blob: Blob }> {
  const filename = `${safeName(title)}.${kind}`;
  if (kind === "md") return { filename, blob: new Blob([md], { type: MIME.md }) };
  const blob = kind === "docx" ? await docx(title, md) : kind === "xlsx" ? await xlsx(title, md, labels.sheet) : kind === "pptx" ? await pptx(title, md, labels.sub) : await hwpx(title, md);
  return { filename, blob };
}

/** 코드 결과물 안의 파일들을 묶음 하나로 (폴더 모양 그대로) */
export async function zipFiles(files: { path: string; content: string }[]): Promise<Blob> {
  const { zipSync, strToU8 } = await import("fflate");
  return new Blob([zipSync(Object.fromEntries(files.map((f) => [f.path, strToU8(f.content)]))) as BlobPart], { type: "application/zip" });
}
/** 결과물 여러 개를 종류별 폴더에 담아 묶음 하나로: 글은 워드, 표는 엑셀, 코드는 파일 그대로 */
export async function zipDocs(docs: { title: string; content: string; dir: string; kind: string }[]): Promise<Blob> {
  const { zipSync, strToU8 } = await import("fflate");
  const out: Record<string, Uint8Array> = {};
  const put = (path: string, data: Uint8Array) => { let p = path, i = 2; while (out[p]) p = path.replace(/(\.[^./]+)?$/, ` (${i++})$1`); out[p] = data; };
  for (const d of docs) {
    const base = `${safeName(d.dir)}/${safeName(d.title)}`, files = d.kind === "code" ? readSite(d.content).files : [];
    for (const f of files) put(`${base}/${f.path}`, strToU8(f.content));
    if (d.kind === "code") { put(`${base}/${files.length ? "README" : safeName(d.title)}.md`, strToU8(d.content)); continue; }
    try { const blob = d.kind === "table" ? await xlsx(d.title, d.content, d.title.slice(0, 28)) : await docx(d.title, d.content); put(`${base}.${d.kind === "table" ? "xlsx" : "docx"}`, new Uint8Array(await blob.arrayBuffer())); }
    catch { put(`${base}.md`, strToU8(d.content)); }
  }
  return new Blob([zipSync(out) as BlobPart], { type: "application/zip" });
}

/** 파일 저장: 체험판처럼 따로 처리하는 곳(__orchSave)이 있으면 그쪽으로 */
export async function saveFile(filename: string, data: Blob | string): Promise<void> {
  const save = (globalThis as { __orchSave?: (f: string, d: Blob | string) => Promise<void> | void }).__orchSave;
  if (save) return save(filename, data);
  const a = document.createElement("a");
  const url = URL.createObjectURL(typeof data === "string" ? new Blob([data], { type: "text/plain" }) : data);
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** PDF: 브라우저 인쇄 창을 열어 'PDF로 저장'을 고르게 한다 (글꼴·한글이 깨지지 않는 가장 쉬운 방법) */
export async function printPdf(title: string, md: string) {
  const { marked } = await import("marked");
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const body = await marked.parse(esc(md), { async: true });
  const f = document.createElement("iframe");
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  f.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
body{font-family:-apple-system,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;font-size:11pt;line-height:1.6;color:#1b1f2a;margin:18mm}
h1{font-size:20pt;margin:0 0 12pt}h2{font-size:14pt;margin:16pt 0 6pt;color:#1240e0}h3{font-size:12pt}
table{border-collapse:collapse;width:100%;margin:8pt 0}th,td{border:1px solid #d0d5dd;padding:4pt 6pt;text-align:left}th{background:#e8eefd}
blockquote{border-left:3px solid #1240e0;margin:8pt 0;padding:2pt 10pt;color:#555}pre{background:#f3f4f7;padding:8pt;white-space:pre-wrap}
@page{size:A4}</style></head><body><h1>${esc(title)}</h1>${body}</body></html>`;
  document.body.appendChild(f);
  await new Promise<void>((ok) => { f.onload = () => ok(); });
  f.contentWindow?.focus();
  f.contentWindow?.print();
  setTimeout(() => f.remove(), 60000);
}

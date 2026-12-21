import "server-only";
import type { PoolClient } from "pg";
import { buildFileContext, extractText, joinZip, unpackZip, MAX_TEXT_CHARS, type Extracted, type FileDoc } from "./file-text";
import { textScore } from "./memory-text";

export * from "./file-text";

export const MAX_FILES = 60;                       // 회사당 파일 수
export const MAX_TOTAL_BYTES = 300 * 1024 * 1024;  // 회사당 합계 300MB

/** 팀원의 문서 양식 글 (고른 파일이 있으면 그 파일 글, 없으면 직접 쓴 양식) */
export async function templateOf(db: PoolClient, bot: { doc_template?: string | null; template_file_id?: string | null }): Promise<{ name: string; text: string } | null> {
  if (bot.template_file_id) {
    const f = (await db.query<{ name: string; text: string }>(`SELECT name, text FROM tenant_files WHERE id = $1`, [bot.template_file_id])).rows[0];
    if (f?.text?.trim()) return { name: f.name, text: f.text.slice(0, 8000) };
  }
  const t = bot.doc_template?.trim();
  return t ? { name: "", text: t.slice(0, 8000) } : null;
}

/** 글자 뽑기 (PDF는 unpdf로) */
export async function extract(name: string, mime: string, bytes: Uint8Array): Promise<Extracted> {
  // 옛 한글(.hwp)은 hwp-convert로 읽는다 (서버에서만)
  if (/\.hwp$/i.test(name)) {
    try {
      const { hwpToMarkdown } = await import("hwp-convert");
      const t = String(await hwpToMarkdown(new Uint8Array(bytes))).replace(/\u0000/g, "").trim();
      if (t.length >= 5) return t.length > MAX_TEXT_CHARS ? { text: t.slice(0, MAX_TEXT_CHARS), note: "너무 길어서 앞부분 30만 자만 읽었어요" } : { text: t, note: null };
      return { text: "", note: "글자를 찾지 못했어요 (비어 있거나 그림만 있는 파일일 수 있어요)" };
    } catch {
      return { text: "", note: "한글 파일을 여는 중 문제가 생겼어요 (암호가 걸렸거나 손상된 파일일 수 있어요)" };
    }
  }
  // 압축 안에 PDF·한글이 있으면 서버만 읽을 수 있어서 여기서 하나씩 푼다
  if (/\.zip$/i.test(name)) {
    try {
      const z = unpackZip(bytes);
      const list: { name: string; got: Extracted }[] = [];
      for (const f of z.files) list.push({ name: f.name, got: /\.zip$/i.test(f.name) ? { text: "", note: null } : await extract(f.name, "", f.bytes) });
      return joinZip(list, z.skipped);
    } catch (e) {
      return { text: "", note: (e as Error).message === "too big" ? "압축을 풀면 너무 커서 열지 않았어요. 필요한 파일만 따로 올려 주세요" : "압축 파일을 열지 못했어요 (암호가 걸렸거나 손상된 파일일 수 있어요)" };
    }
  }
  const r = extractText(name, mime, bytes);
  if (r) return r;
  try {
    const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await pdfText(pdf, { mergePages: false });
    const t = (Array.isArray(text) ? text.map((p, i) => `[${i + 1}쪽]\n${p.trim()}`).join("\n\n") : String(text)).replace(/\u0000/g, "").trim();
    if (t.replace(/\[\d+쪽\]/g, "").trim().length < 20) return { text: "", note: "글자를 찾지 못했어요. 스캔한(사진으로 된) PDF는 아직 읽지 못해요" };
    return t.length > MAX_TEXT_CHARS ? { text: t.slice(0, MAX_TEXT_CHARS), note: "너무 길어서 앞부분 30만 자만 읽었어요" } : { text: t, note: null };
  } catch {
    return { text: "", note: "PDF를 여는 중 문제가 생겼어요 (암호가 걸렸거나 손상된 파일일 수 있어요)" };
  }
}

export type FileRow = { id: string; name: string; mime: string; size: number; chars: number; note: string | null; created_at: string; summary: string | null; summary_state: string | null };
export async function listFiles(db: PoolClient) {
  return (await db.query<FileRow>(
    `SELECT id, name, mime, size, length(text)::int AS chars, note, created_at, summary, summary_state FROM tenant_files ORDER BY created_at, id`)).rows;
}

/** 일할 때 넣는 '참고 파일' 글. 파일이 없으면 빈 글 */
export async function fileBlock(db: PoolClient, query: string, focus: string[] = [], budget = fileBudget()) {
  const files = (await db.query<FileDoc>(`SELECT id, name, text, note FROM tenant_files ORDER BY created_at, id`)).rows;
  return buildFileContext(files, query, focus, budget, textScore);
}

/** 팀원이 일할 때 넣을 파일 글자 수 (무료 AI는 한 번에 받는 양이 적어서 기본 24,000자) */
export function fileBudget() {
  const n = Number(process.env.FILE_CONTEXT_CHARS);
  return Number.isFinite(n) && n >= 2000 ? Math.min(n, 400_000) : 24_000;
}

/** 팀장에게는 파일 목록 + 고른 파일의 앞부분만 (일을 나눌 때 무엇이 있는지 알면 충분) */
export async function fileList(db: PoolClient, focus: string[] = []) {
  const files = await listFiles(db);
  if (!files.length) return "";
  const f = new Set(focus);
  return `\n\n## 대표가 올린 참고 파일 (${files.length}개. 팀원이 일할 때 모두 자동으로 받는다)\n${files.map((x) =>
    `- ${x.name}${f.has(x.id) ? " ← 이번 말과 함께 고른 파일" : ""}${x.chars ? ` (${x.chars.toLocaleString()}자)` : ` (${x.note ?? "글자 없음"})`}`).join("\n")}`;
}

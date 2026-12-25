import { trDeep, tx } from "./i18n";
import { readSite } from "./preview/files";
import { isCodeField, parseCode } from "./sandbox";

/** 결과물 보관함: 결과물이 어떤 모양인지 가려서 한눈에 찾게 한다 (서버와 체험판이 같이 쓴다) */
export type LibKind = "doc" | "table" | "copy" | "code" | "meeting";
export type LibItem = {
  id: string; task_id: string; title: string; version: number; created_at: string; status: string; kind: LibKind; snippet: string; chars: number;
  owner: string; field: string | null; avatar: number; project: string; request: string; starred: boolean; group_id: string;
};
export const LIB_LABEL: Record<LibKind, string> = trDeep({ doc: "문서·보고서", table: "표·계산", copy: "글·홍보", code: "코드·화면", meeting: "회의록" });

export function libKind(p: { content: string; field: string | null; title: string; source: string }): LibKind {
  if (p.source === "meeting") return "meeting";
  const lines = p.content.split("\n").filter((l) => l.trim());
  const fence = p.content.match(/```[\s\S]*?```/g)?.join("\n").split("\n").length ?? 0;
  if (parseCode(p.content).files.length || (fence > 3 && readSite(p.content).full) || (isCodeField(p.field) && fence > 3) || fence > lines.length * 0.4) return "code";
  if (lines.length > 4 && lines.filter((l) => l.trim().startsWith("|")).length >= lines.length * 0.5) return "table";
  if (/마케팅|홍보|카피|콘텐츠|디자인|고객|marketing|copy|content|promot|design|customer|social/i.test(p.field ?? "") || /문구|SNS|게시글|답장|카피|홍보\s*글|\bpost|caption|newsletter|\bcopy\b/i.test(p.title)) return "copy";
  return "doc";
}
/** 카드에 보여 줄 앞부분: 제목·표 줄·코드를 빼고 글만 */
export function snippetOf(md: string, n = 150) {
  const body = md.replace(/```[\s\S]*?(```|$)/g, " ").split("\n").filter((l) => l.trim() && !/^\s*(#|\||>|---)/.test(l)).join(" ");
  const s = (body || md).replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`#|]/g, "").replace(/(^|\s)[-•]\s+/g, "$1").replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n)}…` : s;
}
/** 결과물 묶음 이름: 같은 부탁에서 나온 것끼리 */
export const requestTitle = (t: string | null) => (t ?? "").split("\n")[0].slice(0, 80) || tx("맡긴 일");

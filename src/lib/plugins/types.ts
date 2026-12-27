/** 플러그인: 화면과 서버가 함께 쓰는 모양 */
export type PluginTool = { name: string; description: string; schema: Record<string, unknown>; write: boolean; danger?: boolean };
export type PluginKind = "remote" | "local" | "folder";
export type WriteMode = "off" | "ask" | "auto";
export type PluginRow = { id: string; name: string; kind: PluginKind; config: { url?: string; command?: string; args?: string[]; path?: string; /** 위키: 끝난 일을 저절로 저장 */ autosave?: boolean }; tools: PluginTool[];
  write_mode: WriteMode; status: "ready" | "login" | "error"; enabled: boolean; last_error: string | null; used_at: string | null };
export type PluginAction = { plugin: string; tool: string; args: Record<string, unknown>; summary: string };

const words = (name: string) => name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z가-힣]+/).filter(Boolean);
const READS = /^(get|list|search|read|find|query|fetch|ask|lookup|resolve|describe|view|show|retrieve|browse|check|count|export|download|guide|lint)$/;
const WRITES = /^(create|add|update|edit|write|set|send|post|publish|upload|import|insert|move|copy|duplicate|comment|commit|save|append|generate|start|run|execute|perform|resize|merge|invite|share|reply|apply|enable|disable|submit|book|assign|rename|replace|patch|put)$/;
const DANGER = /^(delete|remove|destroy|drop|purge|trash|cancel|pay|purchase|buy|refund|transfer|charge|revoke|archive)$/;
/** 읽기만 하는 도구인가, 바꾸는 도구인가. 알려 주지 않으면 이름으로 짐작하고, 모르겠으면 '바꾸는 것'으로 본다 */
export function toolKind(name: string, hints: { readOnlyHint?: boolean; destructiveHint?: boolean } = {}): { write: boolean; danger: boolean } {
  const w = words(name);
  const danger = w.some((x) => DANGER.test(x));
  if (danger) return { write: true, danger: true };
  if (/^llm_wiki_(status|projects|files|read_file|reviews|search|chat|graph)$/.test(name)) return { write: false, danger: false }; // LLM Wiki 앱: 찾고 읽기만 하는 도구
  if (w.some((x) => WRITES.test(x))) return { write: hints.readOnlyHint !== true, danger: false };
  return { write: !(hints.readOnlyHint ?? w.some((x) => READS.test(x))), danger: false };
}

/** 바로 연결할 수 있게 준비해 둔 것. 나머지는 이름으로 찾거나 주소를 넣는다 */
export type Featured = { id: string; name: string; url: string; what: string; how: "open" | "login" | "token" | "app"; note?: string; help?: string; group: "make" | "know" | "work" | "dev" };
export const FEATURED: Featured[] = [
  { id: "canva", name: "Canva", url: "https://mcp.canva.com/mcp", what: "디자인 찾기, 새 디자인 만들기", how: "app", help: "https://www.canva.dev/docs/connect/", group: "make",
    note: "캔바는 미리 등록한 앱만 로그인할 수 있게 해요. 로그인이 안 되면 캔바 개발자 화면에서 만든 클라이언트 ID가 필요해요." },
  { id: "figma", name: "Figma", url: "https://mcp.figma.com/mcp", what: "디자인 파일 읽기", how: "app", group: "make", note: "피그마는 허락한 앱만 받아서, 등록하지 않으면 로그인이 안 될 수 있어요." },
  { id: "gamma", name: "Gamma", url: "https://mcp.gamma.app/mcp", what: "발표 자료와 웹페이지 만들기", how: "login", group: "make" },
  { id: "wix", name: "Wix", url: "https://mcp.wix.com/mcp", what: "홈페이지와 쇼핑몰 관리", how: "login", group: "make" },
  { id: "notion", name: "Notion", url: "https://mcp.notion.com/mcp", what: "노션 문서 찾기, 읽기, 쓰기", how: "login", group: "know" },
  { id: "deepwiki", name: "DeepWiki", url: "https://mcp.deepwiki.com/mcp", what: "공개 깃허브 프로젝트에 대해 물어보기", how: "open", group: "know" },
  { id: "context7", name: "Context7", url: "https://mcp.context7.com/mcp", what: "개발 도구의 최신 설명서 찾기", how: "open", group: "dev" },
  { id: "linear", name: "Linear", url: "https://mcp.linear.app/mcp", what: "할 일과 이슈 관리", how: "login", group: "work" },
  { id: "atlassian", name: "Jira · Confluence", url: "https://mcp.atlassian.com/v1/mcp", what: "이슈와 위키 문서", how: "login", group: "work" },
  { id: "asana", name: "Asana", url: "https://mcp.asana.com/v2/mcp", what: "프로젝트와 할 일", how: "app", group: "work" },
  { id: "airtable", name: "Airtable", url: "https://mcp.airtable.com/mcp", what: "표와 데이터베이스", how: "login", group: "work" },
  { id: "todoist", name: "Todoist", url: "https://ai.todoist.net/mcp", what: "할 일 목록", how: "login", group: "work" },
  { id: "github", name: "GitHub", url: "https://api.githubcopilot.com/mcp/", what: "코드 저장소와 이슈", how: "token", help: "https://github.com/settings/personal-access-tokens", group: "dev", note: "깃허브에서 만든 토큰(Personal access token)을 붙여 넣어요." },
  { id: "huggingface", name: "Hugging Face", url: "https://huggingface.co/mcp", what: "AI 모델과 자료 찾기", how: "open", group: "dev" },
];

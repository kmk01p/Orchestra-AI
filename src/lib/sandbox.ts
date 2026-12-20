import { tx } from "./i18n";
/**
 * 코드 실행 샌드박스 (Docker) — 웹 서버 쪽 연결부
 *
 * 웹 서버는 Docker를 직접 만지지 않는다. 따로 떠 있는 '샌드박스 실행기'(scripts/sandbox-runner.mjs)에
 * 파일과 명령을 보내면, 실행기가 작업마다 새 컨테이너를 띄워(인터넷 없음, 메모리·CPU·시간 제한, root 아님)
 * 실행하고 결과만 돌려준 뒤 컨테이너를 지운다.
 * SANDBOX_URL / SANDBOX_TOKEN 이 없으면 꺼진 것으로 보고, 코드 작업도 글(설명·코드)로만 만든다.
 */
export type SandboxFile = { path: string; content: string };
export type SandboxResult = {
  exit_code: number | null; timed_out: boolean; duration_ms: number; stdout: string; stderr: string;
  files: SandboxFile[]; container?: string; error?: string;
};

export const sandboxEnabled = () => !!process.env.SANDBOX_URL && (process.env.SANDBOX_TOKEN ?? "").length >= 16;

export async function sandboxHealth(): Promise<"off" | "ok" | "down"> {
  if (!sandboxEnabled()) return "off";
  try {
    const r = await fetch(`${process.env.SANDBOX_URL}/health`, { signal: AbortSignal.timeout(3000), headers: { authorization: `Bearer ${process.env.SANDBOX_TOKEN}` } });
    return r.ok ? "ok" : "down";
  } catch { return "down"; }
}

export async function runInSandbox(files: SandboxFile[], command: string, timeoutS = 20): Promise<SandboxResult> {
  const r = await fetch(`${process.env.SANDBOX_URL}/run`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.SANDBOX_TOKEN}` },
    body: JSON.stringify({ files, command, timeout_s: timeoutS }),
    signal: AbortSignal.timeout((timeoutS + 60) * 1000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? tx("샌드박스 오류 ({0})", [r.status]));
  return j as SandboxResult;
}

/**
 * 결과물(마크다운)에서 실행할 파일과 명령 꺼내기
 *   ```file:src/app.js  …  ```   → 파일
 *   ```run  node test.js  ```    → 실행 명령 (하나)
 */
export function parseCode(md: string) {
  const files: SandboxFile[] = [];
  for (const m of md.matchAll(/```file:([^\n`]+)\n([\s\S]*?)```/g)) {
    const path = m[1].trim();
    if (files.length < 20 && /^[\w.\-/]+$/.test(path) && !path.split("/").includes("..") && !path.startsWith("/")) files.push({ path, content: m[2] });
  }
  const run = md.match(/```run\n([\s\S]*?)```/)?.[1]?.trim() ?? null;
  return { files, command: run && run.length <= 2000 ? run : null };
}

/** 결과물 끝에 붙일 '실행 결과' 문단 */
export function resultMd(command: string, r: SandboxResult) {
  const ok = r.exit_code === 0 && !r.timed_out;
  const cut = (s: string) => (s.length > 3000 ? s.slice(0, 3000) + tx("\n… (잘림)") : s);
  const fence = "```";
  const result = r.error ? tx("실행하지 못함 ({0})", [r.error]) : r.timed_out ? tx("시간 초과로 멈춤") : ok ? tx("통과") : tx("실패 (종료 코드 {0})", [r.exit_code]);
  return `\n\n## ${tx("실행 결과 (샌드박스)")}
- ${tx("명령")}: \`${command.replace(/`/g, "'")}\`
- ${tx("결과")}: ${result} · ${tx("{0}초", [(r.duration_ms / 1000).toFixed(1)])}
- ${tx("환경: 인터넷 없음 · 메모리 512MB · 작업이 끝나면 지워지는 1회용 컨테이너")}
${r.stdout.trim() ? `\n${tx("출력")}\n${fence}\n${cut(r.stdout.trim())}\n${fence}` : ""}${r.stderr.trim() ? `\n${tx("오류 출력")}\n${fence}\n${cut(r.stderr.trim())}\n${fence}` : ""}${r.files.length ? `\n${tx("만들어진 파일")}: ${r.files.map((f) => f.path).join(", ")}` : ""}
`;
}

export const isCodeField = (field: string | null | undefined) => /개발|코딩|코드|엔지니어|프로그래|데이터|백엔드|프론트|자동화|develop|\bdev\b|engineer|cod(e|ing)|program|data|backend|frontend|automation|software/i.test(field ?? "");

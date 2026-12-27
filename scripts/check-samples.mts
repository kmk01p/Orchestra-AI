// 체험 모드 예시 검사: 코드는 Node로, 파이썬 예제는 python3로 실제로 돌리고, 알맞은 예시가 골라지는지 본다
// 실행: npx tsx scripts/check-samples.mts
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setLang } from "../src/lib/i18n";
import { mockCode, mockDeliverable, mockReview, mockRun } from "../src/lib/engine/mock";
import { sampleKey } from "../src/lib/engine/samples";
import { KO } from "../src/lib/engine/samples/ko";
import { EN } from "../src/lib/engine/samples/en";
import { parseCode } from "../src/lib/sandbox";
import { readSite } from "../src/lib/preview/files";

let bad = 0;
const t = (name: string, ok: boolean, more?: unknown) => { if (!ok) bad++; console.log(ok ? "✓" : "✗", name, ok ? "" : more ?? ""); };
const task = (title: string, brief = title) => ({ title, brief, project: "일반", feedback: null, model_tier: "coding" });

for (const lang of ["ko", "en"]) {
  setLang(lang);
  for (const title of ["회의실 중복 예약 버그 고치기", "주문 금액 계산 오류 고치기"]) for (const v of [1, 2]) {
    const { files, command } = parseCode(mockCode(task(title), v)), dir = mkdtempSync(join(tmpdir(), "orch-"));
    for (const f of files) { mkdirSync(dirname(join(dir, f.path)), { recursive: true }); writeFileSync(join(dir, f.path), f.content); }
    const [cmd, ...args] = command!.split(" "), r = spawnSync(cmd, args, { cwd: dir, encoding: "utf8" }), said = mockRun(task(title), v);
    t(`${lang} ${title} v${v}: 실제 실행과 화면이 같다`, r.status === said.exit_code && r.stdout.trim() === said.stdout && r.stderr.includes(said.stderr), [r.status, r.stdout, r.stderr, said]);
  }
  for (const title of ["회사 소개 웹페이지", "학원 소개 웹페이지"]) for (const v of [1, 2]) {
    const md = mockCode(task(title), v), site = readSite(md);
    t(`${lang} ${title} v${v}: 화면으로 열린다`, site.full && site.pages[0]?.path === "index.html" && !parseCode(md).command);
    t(`${lang} ${title} v${v}: 검수 지적이 맞다`, md.includes("<dl>") === (mockReview(task(title), v).verdict === "pass"));
  }
  const set = lang === "ko" ? KO : EN;
  for (const [key, s] of Object.entries(set)) for (const m of s.text.matchAll(/~~~python\n([\s\S]*?)~~~/g)) {
    const r = spawnSync("python3", ["-I", "-c", m[1]], { input: "3\n", encoding: "utf8" });
    t(`${lang} ${key} 파이썬 예제: ${r.stdout.trim().replace(/\n/g, " / ")}`, r.status === 0, r.stderr);
  }
  // 표: 줄마다 칸 수가 같아야 깨지지 않는다
  for (const [key, s] of Object.entries(set)) for (const table of s.text.split(/\n(?!\|)/).map((x) => x.split("\n").filter((l) => l.startsWith("|"))).filter((x) => x.length > 1))
    t(`${lang} ${key} 표`, new Set(table.map((l) => l.split("|").length)).size === 1, table);
}
for (const [title, want] of [
  ["시장·경쟁 상점 조사", "competitor"], ["첫 고객 한 명 그리기", "persona"], ["한 개당 남는 돈 계산", "money"], ["거래처·샘플 비교표", "competitor"], ["상품 페이지 글과 사진", "copy"],
  ["수업 약속 정하기", "checklist"], ["12주 수업 계획", "lesson"], ["홍보 문구 써", "copy"], ["고객 문의 답장 세트", "replies"], ["한 장 기획서", "brief"], ["파이썬 1주차 강의안 만들고", "lesson"],
  ["수료증 발급", "cert"], ["학생 설문 정리", "survey"], ["다음 주 공지문", "notice"], ["유튜브 영상 대본", "script"], ["이번 주 일 요약", "report"], ["경쟁사 조사", "competitor"],
  ["Compare competitors", "competitor"], ["Write promo copy", "copy"], ["Summarize student survey", "survey"], ["Week 1 Python lesson", "lesson"], ["Reply set for customer questions", "replies"],
] as const) t(`${title} → ${want}`, sampleKey(task(title)) === want, sampleKey(task(title)));
t("기억이 결과물에 남는다", mockDeliverable(task("홍보 문구"), 1, ["말투는 존댓말"]).includes("- 말투는 존댓말"));
console.log(bad ? `실패 ${bad}개` : "모두 통과");
process.exit(bad ? 1 : 0);

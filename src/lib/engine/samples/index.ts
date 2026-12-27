// 체험 모드(AI 연결 전)에서 보여 주는 예시 결과물. 일의 종류를 말 속 단어로 짐작해 고른다.
import { lang, tx } from "@/lib/i18n";
import { KO } from "./ko";
import { EN } from "./en";

export type SampleKey = "competitor" | "persona" | "money" | "copy" | "replies" | "notice" | "notice_school" | "report" | "lesson"
  | "quiz" | "survey" | "cert" | "script" | "calendar" | "checklist" | "brief";
/** check: 검수한 팀원이 남기는 한마디 (사실이어야 한다) */
export type SampleSet = Record<SampleKey, { text: string; check: string }>;
type Task = { title: string; brief: string };

const SCHOOL = /학생|수업|강의|학원|스쿨|코딩|과제|student|class|lesson|school|course|homework/i;
const RULES: [RegExp, SampleKey][] = [
  [/수료|졸업|certificate|graduat|diploma/i, "cert"],
  [/설문|survey|poll result/i, "survey"],
  [/대본|영상|유튜브|쇼츠|촬영|script|video|youtube|shorts/i, "script"],
  [/퀴즈|실습 문제|연습 문제|문제 \d|시험|채점|평가표|루브릭|quiz|exercise|practice problem|rubric|\bexam\b/i, "quiz"],
  [/강의안|커리큘럼|수업 (계획|자료)|\d+주 수업|\d+주차|lesson|curricul|syllabus|lecture|week \d/i, "lesson"],
  [/답장|문의 (답|세트)|응대|\bFAQ\b|자주 묻는|reply|replies|customer (question|inquir|support)/i, "replies"],
  [/경쟁|시장|상점 조사|거래처|비교|벤치마크|competit|market (research|scan)|compar|benchmark|supplier/i, "competitor"],
  [/고객 한 명|페르소나|인터뷰|고객 (조사|찾기|그리기)|persona|interview|first customer|target customer/i, "persona"],
  [/남는 돈|가격|원가|수익|예산|견적|손익|매출|비용|pric|margin|budget|profit|revenue|cost|unit econom/i, "money"],
  [/캘린더|콘텐츠 계획|홍보 계획|홍보 일정|한 달|달력|calendar|content plan|marketing plan|launch plan/i, "calendar"],
  [/주간|보고|회의록|요약|브리핑|현황|report|weekly|summar|brief(ing)|status/i, "report"],
  [/공지|안내|메일|뉴스레터|초대|가정통신|notice|announce|e-?mail|newsletter|invit/i, "notice"],
  [/문구|홍보|광고|카피|인스타|블로그|상품 페이지|상세 ?페이지|SNS|\bcopy\b|\bads?\b|promo|instagram|blog|post|caption|product page/i, "copy"],
  [/일정|체크리스트|준비물|할 일|순서|로드맵|약속 정하기|schedule|checklist|to-?do|timeline|roadmap/i, "checklist"],
];

export function sampleKey(task: Task): SampleKey {
  const goal = task.brief.split("\n")[0];
  // 제목이 가장 정확하다. 제목으로 모르겠으면 목표 한 줄, 그래도 모르면 한 장 기획서
  const key = RULES.find(([re]) => re.test(task.title))?.[1] ?? RULES.find(([re]) => re.test(goal))?.[1] ?? "brief";
  return key === "notice" && SCHOOL.test(task.title + task.brief) ? "notice_school" : key;
}

export const isSchool = (task: Task) => SCHOOL.test(task.title + task.brief);

const set = () => (lang() === "ko" ? KO : EN);
export const sampleOf = (task: Task) => { const s = set()[sampleKey(task)]; return { check: s.check, text: s.text.replace(/^~~~/gm, "```") }; };
/** 결과물 맨 위에 붙는 안내: 예시라는 것을 숨기지 않는다 */
export const sampleNote = () => tx("> 예시 결과물이에요. 가게 이름과 숫자는 지어냈어요. AI를 연결하면 실제 요청에 맞춰 써요.");

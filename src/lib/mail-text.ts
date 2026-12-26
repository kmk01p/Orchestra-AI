/**
 * 메일로 보내기 전 글 다듬기 (서버와 화면이 같이 쓴다. AI 없이, 비용 0원)
 * - 결과물 맨 앞의 "제목: …" 줄은 메일 제목으로 옮긴다
 * - [아이 이름], {{날짜}}, OOO 같은 빈칸을 찾아서, 채우지 않은 채 나가지 않게 한다
 */
export type MailDraft = { subject: string; body: string; blanks: string[] };

const SUBJECT = /^(?:[>*-]\s+)?(?:#{1,6}\s*)?(?:\*\*)?\s*(?:메일\s*|이메일\s*)?(?:제목|subject)\s*(?:\*\*)?\s*[:：]\s*(?:\*\*)?\s*(.+?)\s*(?:\*\*)?$/i;
const BODY = /^(?:#{1,6}\s*)?(?:\*\*)?\s*(?:메일\s*|이메일\s*)?(?:본문|내용|body|message)\s*(?:\*\*)?\s*[:：]?\s*(?:\*\*)?$/i;
const BLANK = /\{\{[^{}\n]{1,60}\}\}|\[(?!\s*[xX]?\s*\]|\^|\d+\])[^[\]\n]{1,60}\](?!\s*[(:[])|○{2,}|(?<![A-Za-z])O{2,}(?![A-Za-z])|_{3,}/g;

/** 채워야 할 빈칸 목록 (나온 순서, 겹치지 않게) */
export const findBlanks = (text: string) => [...new Set(text.match(BLANK) ?? [])].slice(0, 30);

/** 빈칸에 적은 값을 넣는다. 비워 둔 빈칸은 그대로 남긴다 */
export function fillBlanks(text: string, fill: Record<string, string> = {}) {
  return text.replace(BLANK, (b) => (Object.hasOwn(fill, b) && fill[b].trim() ? fill[b].trim() : b));
}

const HEADING = /^#{1,3}\s+(.+?)\s*#*$/;
/** 문서 이름일 뿐 메일 제목은 아닌 말 */
const GENERIC = /^(?:(?:이?메일|메일)\s*)?(?:초안|본문|내용|발송|안내문)?(?:\s*(?:v?\d+|\(.*\)))?$|^(?:e-?mail|message)(?:\s*(?:draft|body))?$|^draft$/i;
/** 팀장이 제목을 못 정하면 할 일 제목은 부탁한 말을 40자에서 자른 것이다. 받는 사람에게 보일 제목이 아니다 */
const cutRequest = (title: string) => title.length >= 40 || /@/.test(title);

/** 결과물 → 메일 제목과 본문. known: 이미 아는 이름(회사·학교 이름)이라 빈칸으로 묻지 않을 말 */
export function mailDraft(text: string, title: string, known: string[] = []): MailDraft {
  const names = known.map((k) => k.trim()).filter(Boolean);
  const md = text.replace(BLANK, (b) => names.find((n) => n.toLowerCase() === b.replace(/^[[{]+|[\]}]+$/g, "").trim().toLowerCase()) ?? b);
  const lines = md.replace(/\r/g, "").split("\n");
  let subject = "", heading = "", from = 0, said = 0;
  // 앞쪽에서 '제목:' 줄을 찾는다. 그 앞에는 "초안이에요" 같은 한두 줄까지만 있을 수 있다
  for (let i = 0; i < Math.min(lines.length, 12) && said < 3; i++) {
    const l = lines[i].trim(), m = l.match(SUBJECT);
    if (m) { subject = m[1].replace(/\*\*/g, "").trim(); from = i + 1; break; }
    const h = l.match(HEADING)?.[1].replace(/\*\*/g, "").trim();
    if (h && !said && !heading && !GENERIC.test(h)) heading = h;
    if (l && !h && !/^---+$/.test(l)) said++;
  }
  if (from) while (from < lines.length && (!lines[from].trim() || /^---+$/.test(lines[from].trim()) || BODY.test(lines[from].trim()))) from++;
  const body = lines.slice(from).join("\n").trim() || md.trim();
  subject = (subject || heading || (cutRequest(title) && names[0]) || title).slice(0, 200);
  return { subject, body, blanks: findBlanks(`${subject}\n${body}`) };
}

/** 메일 주소만 보고 어느 메일인지 (모르면 null) */
export function mailService(address: string): "gmail" | "naver" | "outlook" | null {
  const d = address.trim().toLowerCase().split("@")[1] ?? "";
  return /^(gmail|googlemail)\.com$/.test(d) ? "gmail" : d === "naver.com" ? "naver" : /^(outlook|hotmail|live|msn)\.[a-z.]+$/.test(d) ? "outlook" : null;
}
/** 구글 앱 비밀번호는 영문 16자리. 평소 비밀번호를 넣는 실수를 보내기 전에 막는다 */
export const googleAppPassword = (p: string) => /^[a-z]{16}$/i.test(p.replace(/\s+/g, ""));

/** "내 이메일 연결해 줘" 같은 말 */
export const wantsMail = (t: string) => t.length <= 60 && !/(매뉴얼|작성|써\s?줘|만들|정리|write|draft)/i.test(t)
  && (/(메일|지메일|gmail|e-?mail)[^\n]{0,14}(연결|연동|connect|link|set ?up)/i.test(t) || /(connect|link|set ?up)[^\n]{0,14}(gmail|e-?mail|mailbox)/i.test(t));

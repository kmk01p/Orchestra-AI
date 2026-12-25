import { tx } from "./i18n";
/**
 * 기한·반복·분량 계산 (AI 없이, 비용 0원). 서울 시간 기준.
 * - "금요일까지", "3일 안에" → 기한
 * - "매주 월요일 9시에 …" → 반복 업무
 * - "200장 정도로" → 쪽수
 * - 쪽수 + 하루 무료 AI 호출 한도 → 무료로 끝낼 수 있는 날짜
 */
const KST = 540 * 60000;
const DAY = 86400000;
export const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

/** 서울 달력으로 본 날짜 조각 */
export function kst(d: Date) {
  const l = new Date(d.getTime() + KST);
  return { y: l.getUTCFullYear(), m: l.getUTCMonth() + 1, d: l.getUTCDate(), dow: l.getUTCDay(), h: l.getUTCHours(), mi: l.getUTCMinutes() };
}
export const fromKst = (y: number, m: number, d: number, h = 0, mi = 0) => new Date(Date.UTC(y, m - 1, d, h, mi) - KST);
/** 서울 날짜 열쇠 2026-12-24 */
export const dayKey = (d: Date) => { const k = kst(d); return `${k.y}-${String(k.m).padStart(2, "0")}-${String(k.d).padStart(2, "0")}`; };
/** 다음 서울 자정 + 몇 분 (하루 한도가 새로 시작하는 때) */
export function nextMidnight(now = new Date(), min = 5) { const k = kst(now); return new Date(fromKst(k.y, k.m, k.d).getTime() + DAY + min * 60000); }
/** 12월 24일(목) 18:00 */
export function when(d: Date | string, time = true) {
  const k = kst(new Date(d));
  const day = tx("{0}월 {1}일({2})", [k.m, k.d, tx(WEEK[k.dow])]);
  return time ? `${day} ${String(k.h).padStart(2, "0")}:${String(k.mi).padStart(2, "0")}` : day;
}
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const realDate = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m);

/** "오전 9시", "오후 3시 반", "15:30", "아침" → [시, 분] */
export function parseTime(s: string): [number, number] | null {
  const m = s.match(/(오전|오후|아침|점심|저녁|밤|새벽)?\s*(\d{1,2})\s*(?:시\s*(?:(\d{1,2})\s*분|(반))?|:(\d{2}))/);
  if (m) {
    let h = Number(m[2]); const mi = m[3] ? Number(m[3]) : m[4] ? 30 : m[5] ? Number(m[5]) : 0;
    if (/오후|저녁|밤|점심/.test(m[1] ?? "") && h < 12) h = m[1] === "밤" && h === 12 ? 0 : m[1] === "점심" && h >= 10 ? h : h + 12;
    if (/오전|새벽/.test(m[1] ?? "") && h === 12) h = 0;
    if (!m[1] && !m[5] && h >= 1 && h <= 6) h += 12; // "3시까지" = 오후 3시
    return h <= 23 && mi <= 59 ? [h, mi] : null;
  }
  if (/새벽/.test(s)) return [6, 0];
  if (/아침|오전|출근/.test(s)) return [9, 0];
  if (/정오|점심/.test(s)) return [12, 0];
  if (/퇴근|저녁/.test(s)) return [18, 0];
  if (/밤|자정/.test(s)) return [22, 0];
  return null;
}

const DATE = String.raw`(?:(?:20\d{2}\s*[년./-]\s*)?\d{1,2}\s*(?:월|[./-])\s*\d{1,2}\s*일?|오늘|내일모레|내일|모레|글피|(?:이번\s*주|다음\s*주|다다음\s*주|담주)\s*(?:[월화수목금토일]요일|주말|안)?|[월화수목금토일]요일|주말|이번\s*달(?:\s*말)?|이달(?:\s*말)?|다음\s*달\s*(?:말|\d{1,2}일)|월말|연말|올해\s*말|\d{1,2}일(?!\s*(?:동안|간|치|분|정도)))`;
const TIME = String.raw`(?:\s*(?:\([월화수목금토일]\))?\s*(?:오전|오후|아침|점심|저녁|밤|새벽)?\s*(?:\d{1,2}\s*시(?:\s*\d{1,2}\s*분|\s*반)?|\d{1,2}:\d{2})?)`;

/** 날짜 말 하나를 서울 날짜로. end = 시간이 없을 때 쓸 시각 */
export function dateWord(w: string, now = new Date(), end: [number, number] = [18, 0]): Date | null {
  const k = kst(now);
  const today = Date.UTC(k.y, k.m - 1, k.d);
  const at = (ms: number) => { const t = new Date(ms); const [h, mi] = parseTime(rest) ?? end; return fromKst(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate(), h, mi); };
  let rest = w;
  const cut = (m: RegExpMatchArray) => { rest = w.slice((m.index ?? 0) + m[0].length); };
  const full = w.match(/(?:(20\d{2})\s*[년./-]\s*)?(\d{1,2})\s*(?:월|[./-])\s*(\d{1,2})\s*일?/);
  if (full && !/^\s*시/.test(w.slice((full.index ?? 0) + full[0].length))) {
    cut(full);
    let y = full[1] ? Number(full[1]) : k.y; const m = Number(full[2]), d = Number(full[3]);
    if (!realDate(y, m, d)) return null;
    if (!full[1] && Date.UTC(y, m - 1, d) < today) y += 1; // 연도 없이 지난 날짜면 내년
    return at(Date.UTC(y, m - 1, d));
  }
  const rel = w.match(/내일모레|오늘|내일|모레|글피/);
  if (rel) { cut(rel); return at(today + { 오늘: 0, 내일: 1, 내일모레: 2, 모레: 2, 글피: 3 }[rel[0] as "오늘"] * DAY); }
  const week = w.match(/(이번\s*주|다다음\s*주|다음\s*주|담주)?\s*(?:([월화수목금토일])요일|(주말|안))?/);
  if (week && (week[1] || week[2] || week[3] === "주말")) {
    cut(week);
    const mon = today - ((k.dow + 6) % 7) * DAY; // 이번 주 월요일
    const add = /다다음/.test(week[1] ?? "") ? 14 : /다음|담/.test(week[1] ?? "") ? 7 : 0;
    const idx = week[2] ? (WEEK.indexOf(week[2]) + 6) % 7 : week[3] === "주말" ? 6 : 4; // 요일이 없으면 금요일
    let t = mon + (add + idx) * DAY;
    if (!week[1] && t < today) t += 7 * DAY; // "월요일까지"인데 지났으면 다음 주
    return at(Math.max(t, today));
  }
  const month = w.match(/다음\s*달\s*(말|\d{1,2})|이번\s*달|이달|월말|연말|올해\s*말/);
  if (month) {
    cut(month);
    if (/연말|올해/.test(month[0])) return at(Date.UTC(k.y, 11, 31));
    const nm = /다음/.test(month[0]) ? k.m + 1 : k.m, y = nm > 12 ? k.y + 1 : k.y, m = nm > 12 ? 1 : nm;
    const d = month[1] && month[1] !== "말" ? Math.min(Number(month[1]), daysIn(y, m)) : daysIn(y, m);
    return at(Date.UTC(y, m - 1, d));
  }
  const only = w.match(/(\d{1,2})일/);
  if (only) {
    cut(only);
    let y = k.y, m = k.m; const d = Number(only[1]);
    if (d < k.d) { m++; if (m > 12) { m = 1; y++; } }
    return realDate(y, m, d) ? at(Date.UTC(y, m - 1, d)) : null;
  }
  return null;
}

/** "금요일까지 …", "3일 안에 …", "12월 24일 오후 3시까지 …" → 기한. 기한 말이 없으면 null */
export function parseDue(text: string, now = new Date()): string | null {
  const within = text.match(/(\d{1,3}|하루|이틀|사흘|나흘|일주일|보름|한\s*달)\s*(시간|일|주일|주|개월|달)?\s*(?:안에|안으로|이내에|이내로|내로)/);
  if (within) {
    const word: Record<string, number> = { 하루: 1, 이틀: 2, 사흘: 3, 나흘: 4, 일주일: 7, 보름: 15 };
    const w = within[1].replace(/\s/g, "");
    if (within[2] === "시간") return new Date(now.getTime() + Number(w) * 3600000).toISOString();
    const n = w === "한달" ? 30 : word[w] ?? Number(w) * (/주/.test(within[2] ?? "") ? 7 : /달|개월/.test(within[2] ?? "") ? 30 : within[2] ? 1 : NaN);
    if (Number.isFinite(n)) { const k = kst(new Date(now.getTime() + n * DAY)); return fromKst(k.y, k.m, k.d, 18).toISOString(); }
  }
  const m = text.match(new RegExp(`(${DATE}${TIME})\\s*(?:\\([월화수목금토일]\\)\\s*)?(?:까지|전까지|안으로|안에|마감|이\\s*마감)(?!\\s*(?:진행되는|진행하는|열리는|하는|있는|유효|접수|모집|운영|판매|할인|이어지는|남은|의\\s))`))
    ?? text.match(new RegExp(`(?:마감|기한|데드라인)(?:일|은|는|이|을|를|:|\\s)*\\s*(${DATE}${TIME})`));
  if (m) {
    const d = dateWord(m[1], now);
    return d && d.getTime() > now.getTime() ? d.toISOString() : null;
  }
  // "오후 5시까지" 처럼 시각만 있으면 오늘(지났으면 내일)
  const t = text.match(/((?:오전|오후|아침|저녁|밤)?\s*\d{1,2}\s*시(?:\s*\d{1,2}\s*분|\s*반)?|\d{1,2}:\d{2})\s*까지/);
  const hm = t && parseTime(t[1]);
  if (hm) { const k = kst(now); let d = fromKst(k.y, k.m, k.d, hm[0], hm[1]); if (d <= now) d = new Date(d.getTime() + DAY); return d.toISOString(); }
  return null;
}

/** "내일 9시에 시작해 줘", "월요일부터 …" → 시작할 때. 말이 분명할 때만 */
export function parseStart(text: string, now = new Date()): string | null {
  const m = text.match(new RegExp(`(${DATE}${TIME})\\s*(?:에|부터)\\s*시작`)) ?? text.match(new RegExp(`(${DATE}${TIME})\\s*부터\\s`));
  const d = m && dateWord(m[1], now, [9, 0]);
  return d && d.getTime() > now.getTime() + 60000 ? d.toISOString() : null;
}

export type Repeat = { days: number[]; at: string; monthDay: number | null };
/** 반복하라는 말인지 (AI 판단에도 이 말이 있어야 예약한다) */
export const REPEAT_RE = /매일(?!유업|경제|신문|홀딩스)|매주|매달|매월|격주|날마다|주마다|달마다|평일마다|(?:아침|점심|저녁|밤|오전|오후)마다|[월화수목금토일]요일마다|every\s?(day|week|month|morning|monday|tuesday|wednesday|thursday|friday)|daily|weekly|monthly/i;
/** "매주 월요일 오전 9시에 주간업무 보고서 써줘" → 반복 예약. 언제인지 분명할 때만 (애매하면 null) */
export function parseRepeat(text: string): Repeat | null {
  if (!REPEAT_RE.test(text) || /격주/.test(text)) return null;
  // '매주 쓸 양식', '매일 쓰는 앱'처럼 물건을 꾸미는 말은 반복 지시가 아니다
  if (/매[일주월달]\s*(쓸|쓰는|사용할|사용하는|먹는|하는|나오는|발행되는)/.test(text)) return null;
  const tail = text.slice(text.search(REPEAT_RE));
  const time = parseTime(tail.slice(0, 40));
  const hhmm = (d: [number, number] = [9, 0]) => { const [h, m] = time ?? d; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`; };
  if (/매월|매달|달마다|monthly|every month/i.test(text)) {
    const d = tail.match(/(\d{1,2})일/);
    const last = /말일|월말|마지막\s*날/.test(tail);
    return d || last ? { days: [0, 1, 2, 3, 4, 5, 6], at: hhmm(), monthDay: last ? 31 : Math.min(31, Math.max(1, Number(d![1]))) } : null;
  }
  const names = [...tail.slice(0, 40).matchAll(/([월화수목금토일])(?=요일|\s*[,·/]\s*[월화수목금토일](?:요일|\s*[,·/]))|(?<=[,·/]\s*)([월화수목금토일])요일/g)].map((m) => WEEK.indexOf(m[1] ?? m[2]));
  const en = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].flatMap((d, i) => (new RegExp(`every\\s?${d}`, "i").test(text) ? [i] : []));
  const days = [...new Set([...names, ...en])].sort();
  if (days.length) return { days, at: hhmm(), monthDay: null };
  if (/평일마다|평일에?\s*(아침|오전|오후|저녁|\d{1,2}\s*(?:시(?!간)|:))/.test(text)) return { days: [1, 2, 3, 4, 5], at: hhmm(), monthDay: null };
  if (/매일|날마다|(아침|점심|저녁|밤|오전|오후)마다|every\s?(day|morning)|daily/i.test(text) && (time || /자동|알아서|반복|정기|마다/.test(text))) return { days: [0, 1, 2, 3, 4, 5, 6], at: hhmm(), monthDay: null };
  if (/매주|주마다|weekly|every week/i.test(text) && (time || /자동|알아서|반복|정기|마다/.test(text))) return { days: [1], at: hhmm(), monthDay: null }; // 요일이 없으면 월요일
  return null;
}
export function repeatText(r: Repeat) {
  const day = r.monthDay ? (r.monthDay >= 31 ? tx("매월 말일") : tx("매월 {0}일", [r.monthDay])) : r.days.length === 7 ? tx("매일")
    : r.days.join() === "1,2,3,4,5" ? tx("평일") : tx("매주 {0}요일", [r.days.map((d) => tx(WEEK[d])).join("·")]);
  return `${day} ${r.at}`;
}
/** 다음에 돌아오는 때들 (from 이후, to 이전) */
export function occurrences(r: { days: number[]; at: string; monthDay?: number | null }, from: Date, to: Date, max = 40) {
  const out: Date[] = [];
  const [h, mi] = r.at.split(":").map(Number);
  const s = kst(from);
  for (let i = 0, t = Date.UTC(s.y, s.m - 1, s.d); i < 400 && out.length < max; i++, t += DAY) {
    const d = new Date(t), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, dd = d.getUTCDate();
    const at = fromKst(y, m, dd, h, mi);
    if (at > to) break;
    if (at < from) continue;
    if (r.monthDay ? dd === Math.min(r.monthDay, daysIn(y, m)) : r.days.includes(d.getUTCDay())) out.push(at);
  }
  return out;
}

/** "200장 정도", "30쪽", "10페이지", "A4 5매" → 쪽수 */
export function parsePages(text: string): number | null {
  const all = [...text.matchAll(/(\d{1,4})\s*(?:[~\-–]\s*(\d{1,4})\s*)?(장|쪽|페이지|매|pages?|p\b)(?!\s*(?:번|째|씩|에|의|을 보|를 보))/gi)]
    // "이미지 3장", "사진 5장" 같은 그림 수는 쪽수가 아니다
    .filter((m) => !/(이미지|사진|그림|카드|슬라이드|포스터|쿠폰|명함|티켓|아이콘|시안)\s*$/.test(text.slice(Math.max(0, (m.index ?? 0) - 8), m.index)))
    .map((m) => Number(m[2] ?? m[1])).filter((n) => n > 0 && n <= 2000);
  return all.length ? Math.min(300, Math.max(...all)) : null;
}

/** 올린 파일에서 제출 마감 찾기: '제출 마감일시: 2027/1/12 11:00' 같은 줄 */
export function findDeadline(text: string, now = new Date()): { at: string; line: string } | null {
  const KEY = /(제안서|입찰서|신청서|접수|제출|지원|공모|응모)[^\n]{0,20}?(마감|기한|기간)(일시|일자|일)?|마감\s*(일시|일자|일)|submission deadline|due date/gi;
  const D = /(20\d{2})\s*[년./-]\s*(\d{1,2})\s*[월./-]\s*(\d{1,2})\s*일?\s*(?:\([^)]{1,4}\)\s*)?[.,]?\s*(?:(오전|오후)?\s*(\d{1,2})\s*(?::\s*(\d{2})|시\s*(?:(\d{1,2})\s*분)?))?/g;
  let best: { at: string; line: string; s: number } | null = null;
  for (const k of text.matchAll(KEY)) {
    const span = text.slice(k.index, k.index! + k[0].length + 90);
    const dates = [...span.matchAll(D)];
    if (!dates.length) continue;
    // '접수기간: 1/5 ~ 1/12'면 뒤쪽 날짜가 마감
    const range = /기간/.test(k[0]) && dates.length > 1;
    const m = range ? dates[1] : dates[0];
    let h = m[5] ? Number(m[5]) : 18; const mi = Number(m[6] ?? m[7] ?? 0);
    if (m[4] === "오후" && h < 12) h += 12;
    if (!realDate(+m[1], +m[2], +m[3]) || h > 24 || mi > 59) continue;
    const at = fromKst(+m[1], +m[2], +m[3], Math.min(h, 23), h === 24 ? 59 : mi);
    if (at <= now || at.getTime() > now.getTime() + 400 * DAY) continue;
    const s = (/제안서|입찰서|신청서/.test(k[0]) ? 4 : 0) + (/제출|접수/.test(k[0]) ? 2 : 0) + (/마감/.test(k[0]) ? 2 : 0) - Math.min(2, m.index! / 45);
    if (!best || s > best.s || (s === best.s && at.toISOString() < best.at)) best = { at: at.toISOString(), line: span.slice(0, m.index! + m[0].length).replace(/\s+/g, " ").trim().slice(0, 120), s };
  }
  return best && { at: best.at, line: best.line };
}

// ───────── 분량 → AI 호출 수 → 날짜 ─────────
export const PAGE_CHARS = 1100;       // 한글 A4 한 쪽(표·제목 포함) 어림 글자 수
export const SECTION_CHARS = 3000;    // 한 번에 쓰는 절 크기 (무료 AI 한 번 답에 들어가는 크기)
export const LONG_PAGES = 4;          // 이보다 길면 목차를 짜서 나눠 쓴다
export const PROPOSE_PAGES = 10;      // 이보다 크면 기한을 먼저 제시한다

/** 이만큼 쓰려면 AI를 몇 번 부르나 (목차 + 쓰기 + 보태 쓰기 + 검수 + 고치기) */
export function estimateCalls(pages: number, steps = 1, small = false) {
  if (pages < LONG_PAGES) return 4 * steps;
  const sections = Math.max(2, Math.round((pages * PAGE_CHARS) / SECTION_CHARS));
  return Math.ceil(1 + sections / 5 + sections * 1.6 + (small ? sections / 1.6 : pages / 18) + sections * 0.25) + 4 * Math.max(0, steps - 1);
}

export type Plan = { pages: number; calls: number; per_day: number | null; days: number; finish_at: string; due_at: string; asked_due: string | null;
  deadline: string | null; deadline_from: string | null; review_days: number; late: boolean; free: boolean; fit_pages: number | null };

/**
 * 인사팀 계산: 하루에 쓸 수 있는 무료 호출(한도의 saver% 까지, 남겨 두는 몫은 다른 일에)로 언제 끝나는지.
 * 기한 제시 = 예상보다 넉넉히(2배) 잡아 저녁 6시나 아침 9시에 맞춘다. 첨부 자료의 마감이 있으면 검토할 날을 남긴다.
 */
export function makePlan(o: { pages: number; steps: number; cap: number | null; used: number; pct: number; now: Date; askedDue: string | null; deadline: { at: string; from: string } | null; free: boolean; small?: boolean; minPerCall?: number }): Plan {
  const calls = estimateCalls(o.pages, o.steps, o.small);
  // 한 번에 조금씩만 받는 무료 AI(Groq 등)만 있으면 하루에 할 수 있는 양도 적게 잡는다
  const cap = o.small ? Math.min(o.cap ?? 80, 80) : o.cap;
  const perDay = cap ? Math.max(10, Math.floor((cap * o.pct) / 100)) : null;
  const min = o.minPerCall ?? 2;
  const finishOf = (n: number) => {
    let left = n, t = o.now.getTime(), used = o.used, days = 1;
    for (let i = 0; i < 120; i++) {
      const mid = nextMidnight(new Date(t)).getTime();
      const room = Math.min(perDay ? Math.max(0, perDay - used) : Infinity, Math.floor((mid - t) / 60000 / min));
      if (left <= room) { t += left * min * 60000; break; }
      left -= room; t = mid; used = 0; days++;
    }
    return { t, days };
  };
  const { t, days } = finishOf(calls);
  // 넉넉히: 걸리는 시간만큼 한 번 더(아주 큰 일은 반나절도 더) 잡고, 다음 9시/18시에 맞춘다
  const soft = t + Math.max(3600000, t - o.now.getTime()) + (o.pages >= 50 ? 12 * 3600000 : 0);
  const k = kst(new Date(soft));
  const marks = [fromKst(k.y, k.m, k.d, 9), fromKst(k.y, k.m, k.d, 18), fromKst(k.y, k.m, k.d + 1, 9)];
  const own = marks.find((x) => x.getTime() >= soft)!.getTime();
  const hard = o.deadline ? new Date(o.deadline.at).getTime() : null;
  const asked = o.askedDue ? new Date(o.askedDue).getTime() : null;
  let due = own;
  if (asked) due = asked >= t ? asked : own;                        // 말씀하신 날에 맞출 수 있으면 그날
  if (hard && due > hard) due = Math.max(Math.min(own, hard), t);   // 첨부 자료 마감보다 늦지 않게
  const limit = Math.min(asked ?? Infinity, hard ?? Infinity);
  const late = t > limit;
  let fit: number | null = null;
  if (late) { for (let p = o.pages - 1; p >= 1; p -= Math.max(1, Math.floor(o.pages / 40))) if (finishOf(estimateCalls(p, o.steps, o.small)).t <= limit) { fit = p; break; } }
  return { pages: o.pages, calls, per_day: perDay, days, finish_at: new Date(t).toISOString(), due_at: new Date(due).toISOString(), asked_due: o.askedDue,
    deadline: o.deadline?.at ?? null, deadline_from: o.deadline?.from ?? null, review_days: hard ? Math.max(0, Math.floor((hard - due) / DAY)) : 0, late, free: o.free, fit_pages: fit };
}

/** 팀장이 대표에게 보여 줄 기한 제안 글 */
export function planWords(p: Plan, autoMin = 30) {
  const L = [tx("일이 커서 인사팀과 남은 무료 사용량을 확인하고 기한을 먼저 잡아 봤어요.")];
  L.push(tx("• 분량: A4 약 {0}장 (목차를 짜고 절마다 나눠서 써요)", [p.pages]));
  L.push(p.free ? tx("• 비용: 0원 (무료 AI만 사용, 약 {0}번 호출{1})", [p.calls, p.per_day ? tx(" · 하루 {0}번까지", [p.per_day]) : ""]) : tx("• 비용: 무료 AI가 연결돼 있지 않아 연결한 유료 AI 요금이 들어요 (약 {0}번 호출)", [p.calls]));
  L.push(tx("• 완료 기한: {0} (빠르면 {1})", [when(p.due_at), when(p.finish_at)]));
  if (p.deadline) L.push(tx("• 첨부 자료의 마감: {0} ({1})", [when(p.deadline), p.deadline_from ?? ""]) + (p.review_days > 0 ? tx(" → 대표님이 검토할 날 {0}일", [p.review_days]) : ""));
  if (p.late) L.push(tx("⚠️ {0}까지는 무료로 다 끝내기 어려워요.", [when(p.asked_due ?? p.deadline ?? p.due_at)]) + (p.fit_pages ? tx(" {0}장으로 줄이면 맞출 수 있어요.", [p.fit_pages]) : ""));
  L.push(tx("이대로 시작할까요? 답이 없으면 {0}분 뒤 알아서 시작할게요. 기한이나 장수를 바꾸고 싶으면 편하게 말씀해 주세요.", [autoMin]));
  return L.join("\n");
}

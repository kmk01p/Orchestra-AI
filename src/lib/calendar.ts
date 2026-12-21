import { tx } from "./i18n";
// 캘린더 구독(.ics): 구글·아웃룩·애플 캘린더에 '주소로 구독'하면 팀 일정이 보인다 (읽기 전용)
export type CalEvent = { id: string; title: string; starts_at: string; minutes: number; note: string };
export type CalRoutine = { id: string; text: string; at_time: string; days: number[]; month_day?: number | null; tz: string; bot: string };

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const utc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");
const DAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
/** 75바이트 줄 접기 (UTF-8 글자를 자르지 않게) */
function fold(line: string) {
  const out: string[] = [];
  let cur = "", bytes = 0;
  for (const ch of line) {
    const b = new TextEncoder().encode(ch).length;
    if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ""; bytes = 0; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join("\r\n ");
}

export function buildIcs(name: string, events: CalEvent[], routines: CalRoutine[], labels: { routine: string }) {
  const now = utc(new Date());
  const L: string[] = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Orchestra//Team Calendar//KO", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(name)}`, "X-PUBLISHED-TTL:PT1H", "REFRESH-INTERVAL;VALUE=DURATION:PT1H"];
  for (const e of events) {
    const s = new Date(e.starts_at);
    L.push("BEGIN:VEVENT", `UID:${e.id}@orchestra`, `DTSTAMP:${now}`);
    if (e.minutes === 0) { const n = new Date(s.getTime() + 86400000); L.push(`DTSTART;VALUE=DATE:${ymd(s)}`, `DTEND;VALUE=DATE:${ymd(n)}`); }
    else L.push(`DTSTART:${utc(s)}`, `DTEND:${utc(new Date(s.getTime() + e.minutes * 60000))}`);
    L.push(`SUMMARY:${esc(e.title)}`);
    if (e.note) L.push(`DESCRIPTION:${esc(e.note)}`);
    L.push("END:VEVENT");
  }
  for (const r of routines) {
    // 반복 업무: 그 시간대 기준 매주 정한 요일, 15분짜리
    const [h, m] = r.at_time.split(":");
    const start = `20250106T${h.padStart(2, "0")}${m.padStart(2, "0")}00`;
    const endMin = Number(h) * 60 + Number(m) + 15;
    const end = `20250106T${String(Math.floor(endMin / 60) % 24).padStart(2, "0")}${String(endMin % 60).padStart(2, "0")}00`;
    L.push("BEGIN:VEVENT", `UID:routine-${r.id}@orchestra`, `DTSTAMP:${now}`, `DTSTART;TZID=${r.tz}:${start}`, `DTEND;TZID=${r.tz}:${end}`,
      r.month_day ? `RRULE:FREQ=MONTHLY;BYMONTHDAY=${r.month_day >= 31 ? -1 : r.month_day}` : `RRULE:FREQ=WEEKLY;BYDAY=${r.days.map((d) => DAY[d]).join(",")}`, `SUMMARY:${esc(`${labels.routine} ${r.text}`)}`, `DESCRIPTION:${esc(r.bot)}`, "END:VEVENT");
  }
  L.push("END:VCALENDAR");
  return L.map(fold).join("\r\n") + "\r\n";
}

/**
 * "12월 24일 오후 3시 투자자 미팅 일정 잡아줘" 같은 말에서 일정을 뽑는다 (AI 없이, 서울 시간 기준).
 * 일정·캘린더·미팅·약속·회의 같은 말과 날짜가 함께 있어야 일정으로 본다.
 */
export function parseSchedule(text: string, now = new Date(), tzOffsetMin = 540): { title: string; starts_at: string; minutes: number } | null {
  // "내일 회의 자료 만들어줘"처럼 일을 시키는 말은 일정으로 보지 않는다
  if (!/(일정|캘린더|달력|calendar|schedule)/i.test(text) && !/(미팅|약속|회의|마감|meeting).{0,8}(잡아|넣어|추가|등록)/i.test(text)) return null;
  if (/(만들어|써\s?줘|작성|조사|정리해|준비해)/.test(text) && !/(일정|캘린더|달력)(에|으로|로)?\s*(잡|넣|추가|등록)/.test(text)) return null;
  const local = new Date(now.getTime() + tzOffsetMin * 60000); // 현지 날짜 계산용
  let y = local.getUTCFullYear(), mo: number | null = null, d: number | null = null;
  let rest = text;
  const take = (re: RegExp) => { const m = rest.match(re); if (m) rest = rest.replace(m[0], " "); return m; };
  const rel = take(/(오늘|내일|모레|글피)/);
  const full = rel ? null : take(/(?:(\d{4})\s*[년./-]\s*)?(\d{1,2})\s*(?:월|[./-])\s*(\d{1,2})\s*일?/);
  if (rel) { const add = { 오늘: 0, 내일: 1, 모레: 2, 글피: 3 }[rel[1] as "오늘"]; const t = new Date(local.getTime() + add * 86400000); mo = t.getUTCMonth() + 1; d = t.getUTCDate(); y = t.getUTCFullYear(); }
  else if (full) { if (full[1]) y = Number(full[1]); mo = Number(full[2]); d = Number(full[3]); }
  if (!mo || !d || mo > 12 || d > 31) return null;
  // 연도 없이 지난 날짜면 내년
  if (!full?.[1] && !rel && Date.UTC(y, mo - 1, d) < Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate())) y += 1;
  const tm = take(/(오전|오후|아침|저녁|밤)?\s*(\d{1,2})\s*(?:시\s*(?:(\d{1,2})\s*분|(반))?|:(\d{2}))/);
  let minutes = 0, h = 0, mi = 0;
  if (tm) {
    h = Number(tm[2]); mi = tm[3] ? Number(tm[3]) : tm[4] ? 30 : tm[5] ? Number(tm[5]) : 0;
    if (/오후|저녁|밤/.test(tm[1] ?? "") && h < 12) h += 12;
    if (!tm[1] && h >= 1 && h <= 6 && !tm[5]) h += 12; // "3시 미팅" = 오후 3시로 본다
    if (h > 23 || mi > 59) return null;
    minutes = 60;
  }
  const dur = take(/(\d{1,2})\s*시간/); if (dur && tm) minutes = Math.min(1440, Number(dur[1]) * 60);
  const start = new Date(Date.UTC(y, mo - 1, d, h, mi) - (tm ? tzOffsetMin * 60000 : 0));
  const title = rest.replace(/(일정|캘린더|달력)(에|으로|로)?/g, " ").replace(/(잡아|넣어|추가해|등록해|적어|만들어)\s*(줘|주세요|줄래|줄래요|둬|두세요)?[.!?]?/g, " ")
    .replace(/\s+(에|을|를|로|으로)\s/g, " ").replace(/\s+/g, " ").trim().replace(/^(에|은|는)\s*/, "").slice(0, 200);
  return { title: title || tx("일정"), starts_at: start.toISOString(), minutes };
}

/** 일정 날짜를 사람 말로 (서울 시간) */
export function whenText(e: { starts_at: string; minutes: number }, tzOffsetMin = 540) {
  const d = new Date(new Date(e.starts_at).getTime() + (e.minutes === 0 ? 0 : tzOffsetMin * 60000));
  const day = tx("{0}월 {1}일", [d.getUTCMonth() + 1, d.getUTCDate()]);
  return e.minutes === 0 ? tx("{0} 하루 종일", [day]) : `${day} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

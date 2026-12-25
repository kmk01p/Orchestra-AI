import { lang, tx } from "../../i18n";
import type { KindId } from "../kinds";
import company from "./company.json";
import community from "./community.json";
import personal from "./personal.json";
import studio from "./studio.json";
import teamwork from "./teamwork.json";
import university from "./university.json";

/**
 * 전문가 길잡이 자료 (v2.2): 여섯 종류마다 자주 하는 프로젝트를 조사해서 정리한 것.
 * 처음부터 끝까지의 단계, 단계마다 할 일, 놓치기 쉬운 것(점검), 봐야 할 숫자, 물어볼 것, 출처.
 * 글은 [한국어, 영어] 두 가지로 들어 있다. 그 밖의 언어는 영어를 보여 주고, AI가 있으면 AI가 그 언어로 다시 쓴다.
 */
type T = string[];
type Raw = { id: string; name: T; match: string[]; summary: T;
  stages: { name: T; done_when: T; steps: { title: T; why: T; request: T }[] }[];
  checks: { title: T; why: T; stage: number; must: boolean; where?: T; url?: string }[];
  metrics: { name: T; unit: T; better: string; every: string; guide: T; low: T }[];
  know: T[]; questions: { q: T; why: T; c: T[]; pick: number }[]; sources: { title: string; url: string }[] };
export type Stage = { name: string; done_when: string };
export type BookCheckItem = { title: string; why: string; stage: string; must: boolean; where_to: string; url: string };
export type BookMetric = { name: string; unit: string; better: "up" | "down"; every: "week" | "month"; guide: string; low: string };
export type Expert = { id: string; kind: KindId; name: string; summary: string; know: string[]; stages: Stage[]; checks: BookCheckItem[]; metrics: BookMetric[];
  qs: { q: string; why: string; c: string[]; pick: number }[]; steps: { phase: string; title: string; why: string; request: string }[]; sources: { title: string; url: string }[] };
const ALL = { company, university, teamwork, studio, community, personal } as unknown as Record<KindId, { types: Raw[] }>;

/** 분야 고르기(areas.ts)에서 고른 이름 → 가장 가까운 길잡이. "-"는 이름이 비슷해도 다른 일이라 쓰지 않는다 */
const F: Record<string, string> = {
  "company.online-shop": "온라인 쇼핑몰|오픈마켓 판매|정기 구독 상자|중고·리셀|패션 브랜드|뷰티 브랜드|건강 제품", "company.cafe": "카페·디저트|식당·배달|빵집|출장 뷔페", "company.intl-development": "국제개발 사업|국제개발·NGO|국제개발 공모 제안서",
  "company.app-service": "휴대폰 앱|웹 서비스·SaaS|AI 서비스|게임", "company.agency": "외주 개발|마케팅 대행|디자인 스튜디오|경영 컨설팅|번역·통역|영상 제작사", "company.marketplace": "중개 플랫폼", "company.food-brand": "식품 제조·밀키트",
  "university.alternative-school": "대안학교|초·중·고 통합 학교|국제학교", "university.tutoring": "방과후 학교|수학·과학|영어·외국어|입시·논술|코딩·AI|음악|미술|체육·무용|1:1 코칭", "university.bootcamp": "취업 부트캠프|자격증 과정", "university.corporate-training": "직원 교육", "university.online-course": "온라인 강의 판매",
  "teamwork.report": "조별 과제|실험 보고서|설문·통계 과제|사례 분석|졸업 논문|연구 제안서", "teamwork.capstone": "캡스톤 디자인|졸업 작품|졸업 전시", "teamwork.presentation": "토론·모의유엔", "teamwork.startup-contest": "지원금 신청서|창업 경진 대회|정부 지원 사업",
  "studio.short-video": "쇼츠·릴스|틱톡|인스타그램", "studio.youtube": "유튜브 채널|라이브 방송", "studio.newsletter": "뉴스레터|온라인 잡지", "studio.podcast": "팟캐스트|오디오북", "studio.webtoon": "웹툰|이모티콘·캐릭터", "studio.ebook": "전자책|출판사", "studio.blog": "블로그",
  "community.hobby-club": "동아리|운동 모임|입주자·마을 모임", "community.study-group": "책 모임|스터디", "community.reunion-party": "동창회|체육 대회|가족 행사", "community.volunteer": "봉사단체|환경 단체|동물 보호|종교 단체|학부모회", "community.fundraising": "장학회·재단", "community.festival-market": "축제|공연·전시|박람회|공연·전시 기획", "community.online-community": "온라인 커뮤니티|팬클럽|오픈소스 프로젝트",
  "personal.exam": "시험·자격증|대학·유학 준비", "personal.language": "외국어", "personal.job-search": "취업·이직|포트폴리오", "personal.travel": "여행", "personal.moving": "이사·집 구하기", "personal.money": "살림·가계부|은퇴 준비", "personal.wedding": "결혼 준비", "personal.health-habit": "운동 계획|습관 만들기",
  "-": "스터디카페·공유 오피스|수공예 공방|웨딩·파티|이사·청소|여행사·투어",
};
const FIELD = Object.entries(F).flatMap(([id, names]) => names.split("|").map((n) => [n, id] as const));
/** 글 앞이나 "분야: " 뒤에 고른 분야가 있으면 그 길잡이 (가장 긴 이름이 우선) */
const picked = (text: string) => FIELD.filter(([n]) => [n, tx(n)].some((x) => text.startsWith(`${x} `) || text === x || text.includes(`분야: ${x}\n`) || text.endsWith(`분야: ${x}`))).sort((a, b) => b[0].length - a[0].length)[0]?.[1];

const isWord = (s: string) => /^[\x20-\x7e]+$/.test(s);
/** 짧은 영어 낱말이 다른 말 속에 걸리지 않게(app ↔ apply) 낱말 단위로 본다. 한글은 띄어쓰기를 무시한다 */
const hit = (text: string, tight: string, w: string) => (isWord(w) ? new RegExp(`(^|[^a-z0-9])${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(s|es)?($|[^a-z0-9])`, "i").test(text) : tight.includes(w.replace(/\s+/g, "")));
const score = (r: Raw, text: string, tight: string) => r.match.reduce((n, w) => n + (hit(text, tight, w) ? w.replace(/\s/g, "").length : 0), 0);

/** 목표 글에 가장 잘 맞는 전문가 길잡이. 고른 종류에서 먼저 찾고, 없으면 다른 종류에서도 찾는다 */
export function expertFor(text: string, kind?: KindId): Expert | null {
  const tight = text.replace(/\s+/g, "");
  const id = picked(text), chosen = id?.startsWith("university.") && kind && kind !== "university" ? undefined : id;
  if (chosen === "-" || (!chosen && /스터디 ?카페|study caf[eé]/i.test(text))) return null;
  const best = (ks: KindId[]) => ks.flatMap((k) => ALL[k].types.map((r) => ({ k, r, s: score(r, text, tight) + (chosen === `${k}.${r.id}` ? 5 : 0) }))).filter((x) => x.s > 0).sort((a, b) => b.s - a.s)[0];
  const ks = Object.keys(ALL) as KindId[];
  const x = (chosen && best([chosen.split(".")[0] as KindId])) || (kind && best([kind])) || best(kind ? ks.filter((k) => k !== kind) : ks);
  return x ? open(x.r, x.k) : null;
}
export const expertCount = () => Object.values(ALL).reduce((n, k) => n + k.types.length, 0);

function open(r: Raw, kind: KindId): Expert {
  const ko = lang() === "ko", t = (p?: T) => (p ? (ko ? p[0] : p[1] || p[0]) ?? "" : "");
  const stages = r.stages.map((s) => ({ name: t(s.name), done_when: t(s.done_when) }));
  return { id: `${kind}.${r.id}`, kind, name: t(r.name), summary: t(r.summary), know: r.know.map(t), stages,
    steps: r.stages.flatMap((s) => s.steps.map((x) => ({ phase: t(s.name), title: t(x.title), why: t(x.why), request: t(x.request) }))),
    checks: r.checks.map((c) => ({ title: t(c.title), why: t(c.why), stage: stages[c.stage]?.name ?? stages[0]?.name ?? "", must: c.must, where_to: t(c.where), url: c.url && /^https:\/\//.test(c.url) ? c.url : "" })),
    metrics: r.metrics.map((m) => ({ name: t(m.name), unit: t(m.unit), better: m.better === "down" ? "down" : "up", every: m.every === "month" ? "month" : "week", guide: t(m.guide), low: t(m.low) })),
    qs: r.questions.map((q) => ({ q: t(q.q), why: t(q.why), c: q.c.map(t), pick: q.pick })), sources: r.sources ?? [] };
}

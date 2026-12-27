// 체험 모드 웹페이지: 바로 열리고 눌러지는 소개 페이지 한 장. v1에는 배송·환불 안내가 빠져 있고 v2에서 채운다.
import { lang } from "@/lib/i18n";

type Item = { name: string; need: number; price: string; note: string };
type T = {
  brand: string; title: string; lead: string; cta: string; try: string;
  ask: string; unit: string; min: number; max: number; start: number; step: number;
  fit: string; none: string; spare: string; tight: string; items: Item[];
  gains: string; gain: [string, string][]; steps: string; step3: [string, string][];
  faqT: string; faq: [string, string][]; more: [string, string]; terms: string; term: [string, string][];
  end: string; endP: string; mail: string; send: string; done: string; bad: string; foot: string;
};

const SHOP_KO: T = {
  brand: "룸레인", title: "좁은 방에도, 자리는 있어요.", lead: "놓을 자리의 너비만 알려 주세요. 들어가는 물건만 보여 드려요.", cta: "여는 날 알림 받기", try: "우리 집 틈 재 보기",
  ask: "세탁기 옆 틈은 몇 cm인가요?", unit: "cm", min: 10, max: 40, start: 19, step: 1,
  fit: "{n}개가 들어가요", none: "아직 맞는 상품이 없어요. 가장 가까운 것은 {x}, {d}cm가 더 필요해요.", spare: "{d}cm 남아요", tight: "딱 맞아요",
  items: [{ name: "접이식 빨래건조대", need: 16, price: "24,900원", note: "셔츠 14벌" }, { name: "틈새 수납함 3단", need: 18, price: "15,900원", note: "바퀴 달림" }, { name: "슬림 휴지통", need: 21, price: "18,900원", note: "발로 열기" }, { name: "한 잔 전기포트", need: 24, price: "29,900원", note: "0.8리터" }],
  gains: "크기 때문에 망설이지 않게", gain: [["재 보고 적은 크기", "접은 너비를 두 사람이 따로 재서 적어요. 다르면 다시 재요."], ["도착하는 요일까지", "주문 화면에서 도착 예정일을 먼저 보여 드려요."], ["안 맞으면 돌려주세요", "크기가 이유라면 돌려보내는 배송비는 저희가 내요."]],
  steps: "줄자 하나면 충분해요", step3: [["틈을 재요", "가장 좁은 곳의 너비를 재 주세요."], ["숫자를 넣어요", "들어가는 상품만 바로 골라 드려요."], ["문 앞에서 받아요", "펴기만 하면 돼요. 공구가 필요 없어요."]],
  faqT: "자주 묻는 질문", faq: [["너비만 재면 되나요?", "네. 높이는 모든 상품이 90cm 아래라 세탁기 옆이면 들어가요."], ["조립이 어렵나요?", "건조대와 휴지통은 조립이 없어요. 수납함은 끼우기만 하면 돼요."], ["언제 문을 여나요?", "다음 달에 열어요. 알림을 신청하면 여는 날 아침에 알려 드려요."], ["사무실에서도 살 수 있나요?", "네. 10개가 넘으면 메일로 문의해 주세요."]],
  more: ["안 맞으면 어떻게 하나요?", "받은 날부터 7일 안에 알려 주세요. 문 앞에 두시면 가져갈게요."],
  terms: "배송과 환불", term: [["배송비", "3,000원 · 3만 원부터 무료"], ["도착", "주문하고 이틀 뒤"], ["환불", "받은 날부터 7일 안"]],
  end: "여는 날, 가장 먼저 알려 드릴게요.", endP: "광고 메일은 보내지 않아요. 한 번만 알려 드려요.", mail: "이메일 주소", send: "알림 받기", done: "신청됐어요. 여는 날 아침에 알려 드릴게요.", bad: "이메일 주소를 다시 확인해 주세요.", foot: "룸레인 · 예시로 만든 페이지예요",
};
const SHOP_EN: T = {
  brand: "RoomLane", title: "Small room. There's still a spot.", lead: "Tell us how wide your gap is. We'll show only what fits.", cta: "Tell me when you open", try: "Check my gap",
  ask: "How wide is the gap next to your washer?", unit: "cm", min: 10, max: 40, start: 19, step: 1,
  fit: "{n} products fit", none: "Nothing fits yet. The closest is the {x}, which needs {d} cm more.", spare: "{d} cm to spare", tight: "Just fits",
  items: [{ name: "Folding laundry rack", need: 16, price: "$24.90", note: "14 shirts" }, { name: "Slim storage tower", need: 18, price: "$15.90", note: "On wheels" }, { name: "Narrow bin", need: 21, price: "$18.90", note: "Foot pedal" }, { name: "One-cup kettle", need: 24, price: "$29.90", note: "0.8 litres" }],
  gains: "Size is no longer a guess", gain: [["Measured twice", "Two people measure each folded width separately. If they differ, we start over."], ["The day it arrives", "You see the arrival date before you pay."], ["Doesn't fit? Send it back", "If size is the reason, we pay the return shipping."]],
  steps: "All you need is a tape measure", step3: [["Measure the gap", "Use the narrowest point."], ["Enter the number", "We pick out what fits."], ["Collect it at your door", "Just unfold it. No tools needed."]],
  faqT: "Good to know", faq: [["Is the width enough?", "Yes. Everything is under 90 cm tall, so it fits beside a washer."], ["Is it hard to assemble?", "The rack and bin need no assembly. The tower clicks together."], ["When do you open?", "Next month. Sign up and we'll tell you that morning."], ["Can I order for an office?", "Yes. For more than 10 items, send us an email."]],
  more: ["What if it doesn't fit?", "Tell us within 7 days of delivery. Leave it at your door and we'll collect it."],
  terms: "Shipping and returns", term: [["Shipping", "$3 · free from $30"], ["Arrival", "Two days after you order"], ["Returns", "Within 7 days of delivery"]],
  end: "Be the first to know when we open.", endP: "No newsletters. We'll write to you once.", mail: "Email address", send: "Notify me", done: "You're on the list. We'll write on opening morning.", bad: "Please check the email address.", foot: "RoomLane · an example page",
};
const SCHOOL_KO: T = {
  ...SHOP_KO, brand: "별빛 코딩스쿨", title: "첫 수업에, 내 프로그램 하나.", lead: "일주일에 낼 수 있는 시간만 알려 주세요. 무리 없는 반을 골라 드려요.", cta: "무료 체험 수업 신청", try: "나에게 맞는 반 찾기",
  ask: "일주일에 몇 시간 낼 수 있나요?", unit: "시간", min: 1, max: 8, start: 4,
  fit: "{n}개 반이 맞아요", none: "아직 맞는 반이 없어요. 가장 가까운 것은 {x}, {d}시간이 더 필요해요.", spare: "{d}시간 남아요", tight: "딱 맞아요",
  items: [{ name: "하루 체험", need: 2, price: "무료", note: "음료값 계산기 만들기" }, { name: "파이썬 첫걸음", need: 3, price: "8주", note: "정원 20명" }, { name: "나만의 웹페이지", need: 5, price: "8주", note: "직접 열어 보기" }, { name: "작품 완성반", need: 7, price: "12주", note: "발표까지" }],
  gains: "듣기만 하는 수업이 아니에요", gain: [["절반은 직접 해 봐요", "90분 가운데 45분은 스스로 만드는 시간이에요."], ["막히면 바로 물어요", "수업이 끝나고 20분 동안 질문만 받아요."], ["한 장으로 복습해요", "그날 배운 것을 한 장으로 정리해 드려요."]],
  steps: "시작은 이렇게 해요", step3: [["시간을 골라요", "학교와 학원 시간을 빼고 정해 주세요."], ["한 번 들어 봐요", "체험 수업은 무료예요."], ["반을 정해요", "수업 뒤에 어울리는 반을 말씀드려요."]],
  faq: [["코딩이 처음인데 괜찮나요?", "네. 첫 반은 처음 배우는 학생만 받아요."], ["노트북이 꼭 필요한가요?", "네. 문서를 쓸 수 있는 노트북이면 충분해요."], ["결석하면 어떻게 하나요?", "녹화 영상과 짧은 과제를 보내 드려요."], ["수료증이 있나요?", "출석, 과제, 작품 기준을 채우면 드려요."]],
  more: ["그만두면 돌려받나요?", "남은 수업만큼 관련 법에 맞춰 돌려드려요."], terms: "수업과 환불", term: [["수업 시간", "화·목 19:30, 90분"], ["한 반", "20명까지"], ["환불", "남은 수업을 관련 법 기준으로"]],
  end: "한 번 들어 보고 정하세요.", endP: "신청하면 체험 수업 날짜를 메일로 보내 드려요.", send: "체험 신청", done: "신청됐어요. 날짜를 메일로 보내 드릴게요.", foot: "별빛 코딩스쿨 · 예시로 만든 페이지예요",
};
const SCHOOL_EN: T = {
  ...SHOP_EN, brand: "Starlight Coding School", title: "Your own program, on day one.", lead: "Tell us how many hours a week you have. We'll suggest a class that fits.", cta: "Book a free trial class", try: "Find my class",
  ask: "How many hours a week do you have?", unit: "h", min: 1, max: 8, start: 4,
  fit: "{n} classes fit", none: "Nothing fits yet. The closest is {x}, which needs {d} h more.", spare: "{d} h to spare", tight: "Just fits",
  items: [{ name: "One-day trial", need: 2, price: "Free", note: "Build a drink calculator" }, { name: "First steps in Python", need: 3, price: "8 weeks", note: "Up to 20 students" }, { name: "My own web page", need: 5, price: "8 weeks", note: "Put it online" }, { name: "Finish a project", need: 7, price: "12 weeks", note: "With a final show" }],
  gains: "More than listening", gain: [["Half is hands-on", "45 of 90 minutes are for building things yourself."], ["Ask when you're stuck", "We stay 20 minutes after class just for questions."], ["Review on one page", "Each class comes with a one-page summary."]],
  steps: "How to start", step3: [["Pick your hours", "Leave out school and other classes."], ["Try one class", "The trial is free."], ["Choose your class", "We'll suggest one after the trial."]],
  faq: [["I've never coded. Is that OK?", "Yes. The first class is only for beginners."], ["Do I need a laptop?", "Yes. If it can write documents, it's good enough."], ["What if I miss a class?", "We send the recording and a short task."], ["Do I get a certificate?", "Yes, once you meet the attendance, homework and project goals."]],
  more: ["Can I get my money back?", "Yes, for the classes that remain, following local rules."], terms: "Classes and refunds", term: [["Time", "Tue and Thu 7:30 pm, 90 min"], ["Class size", "Up to 20"], ["Refunds", "Remaining classes, by local rules"]],
  end: "Try one class, then decide.", endP: "We'll email you a date for your trial.", send: "Book a trial", done: "Booked. We'll email you the date.", foot: "Starlight Coding School · an example page",
};

export function webPage(school: boolean, full: boolean) {
  const ko = lang() === "ko", t = school ? (ko ? SCHOOL_KO : SCHOOL_EN) : ko ? SHOP_KO : SHOP_EN;
  const faq = full ? [...t.faq.slice(0, 3), t.more] : t.faq;
  return `<!doctype html>
<html lang="${ko ? "ko" : "en"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t.brand}</title>
<meta name="description" content="${t.lead}">
<style>
:root { --ink:#16302b; --sub:#56706a; --line:#dbe5e1; --soft:#f1f6f4; --acc:#0b7a5c; }
* { box-sizing:border-box; margin:0; }
html { scroll-behavior:smooth; }
body { font:17px/1.65 "Pretendard Variable",Pretendard,"Apple SD Gothic Neo","Noto Sans KR","Segoe UI",system-ui,sans-serif; color:var(--ink); background:#fff; word-break:keep-all; }
.in { max-width:1080px; margin:0 auto; padding:0 24px; }
header { position:sticky; top:0; z-index:2; background:#fff; border-bottom:1px solid var(--line); }
header .in { display:flex; align-items:center; justify-content:space-between; gap:12px; height:64px; }
header b { font-size:19px; letter-spacing:-.02em; }
h1 { font-size:clamp(36px,5.6vw,62px); line-height:1.14; letter-spacing:-.035em; text-wrap:balance; }
h2 { font-size:clamp(26px,3.4vw,38px); line-height:1.25; letter-spacing:-.025em; margin-bottom:28px; text-wrap:balance; }
h3 { font-size:19px; margin-bottom:4px; }
p { color:var(--sub); }
.btn { display:inline-flex; align-items:center; min-height:48px; padding:0 22px; border:0; border-radius:10px; background:var(--acc); color:#fff; font:inherit; font-weight:650; text-decoration:none; cursor:pointer; }
.btn:hover { background:#096349; }
.btn.s { min-height:40px; padding:0 16px; font-size:15px; }
:focus-visible { outline:3px solid #f0b429; outline-offset:3px; }
.hero { display:grid; grid-template-columns:1.02fr 1fr; gap:56px; align-items:center; padding-top:72px; padding-bottom:88px; }
.hero > div > p { font-size:19px; margin:20px 0 30px; max-width:30em; }
.tool { background:var(--soft); border-radius:20px; padding:26px; }
.tool label { display:flex; justify-content:space-between; align-items:baseline; gap:16px; font-weight:650; }
.tool output { font-size:34px; letter-spacing:-.03em; white-space:nowrap; color:var(--acc); }
input[type=range] { width:100%; margin:14px 0 16px; accent-color:var(--acc); height:28px; }
.found { font-weight:650; color:var(--ink); margin-bottom:10px; min-height:1.65em; }
.items { list-style:none; padding:0; display:grid; gap:8px; }
.items li { display:grid; grid-template-columns:1fr auto; gap:0 12px; padding:12px 16px; background:#fff; border-radius:12px; transition:opacity .2s; }
.items li.off { opacity:.38; }
.items small { color:var(--sub); font-size:14px; }
.items span { text-align:right; font-weight:650; }
.items li small:last-child { text-align:right; }
section.b { padding:80px 0; border-top:1px solid var(--line); }
.three { display:grid; grid-template-columns:repeat(3,1fr); gap:36px; }
ol.three { list-style:none; padding:0; counter-reset:n; }
ol.three li { counter-increment:n; }
ol.three li::before { content:counter(n); display:block; font-size:44px; line-height:1; font-weight:700; color:var(--acc); margin-bottom:14px; }
details { border-bottom:1px solid var(--line); padding:18px 0; }
summary { cursor:pointer; font-weight:650; font-size:18px; }
details p { margin-top:8px; max-width:40em; }
dl { display:grid; grid-template-columns:repeat(3,1fr); gap:36px; }
dt { color:var(--sub); font-size:15px; } dd { margin:0; font-weight:650; font-size:18px; }
.end { background:var(--ink); color:#fff; }
.end p { color:#b9cdc6; margin-bottom:24px; } .end h2 { margin-bottom:8px; }
form { display:flex; gap:10px; flex-wrap:wrap; }
form input { flex:1 1 240px; max-width:380px; min-height:48px; padding:0 16px; border:0; border-radius:10px; font:inherit; }
.msg { min-height:1.65em; margin:12px 0 0!important; }
footer { padding:28px 0; font-size:14px; color:var(--sub); }
@media (max-width:820px) { .hero,.three,dl { grid-template-columns:1fr; } .hero { gap:36px; padding-top:40px; padding-bottom:56px; } .three,dl { gap:24px; } section.b { padding:56px 0; } }
@media (prefers-reduced-motion:reduce) { * { transition:none!important; scroll-behavior:auto!important; } }
</style>
</head>
<body>
<header><div class="in"><b>${t.brand}</b><a class="btn s" href="#join">${t.cta}</a></div></header>
<main>
  <div class="in hero">
    <div><h1>${t.title}</h1><p>${t.lead}</p><a class="btn" href="#tool">${t.try}</a></div>
    <div class="tool" id="tool">
      <label for="gap"><span>${t.ask}</span><output id="num" for="gap"></output></label>
      <input id="gap" type="range" min="${t.min}" max="${t.max}" step="${t.step}" value="${t.start}">
      <p class="found" id="found" aria-live="polite"></p>
      <ul class="items" id="items"></ul>
    </div>
  </div>
  <section class="b"><div class="in"><h2>${t.gains}</h2><div class="three">${t.gain.map(([h, p]) => `<div><h3>${h}</h3><p>${p}</p></div>`).join("")}</div></div></section>
  <section class="b"><div class="in"><h2>${t.steps}</h2><ol class="three">${t.step3.map(([h, p]) => `<li><h3>${h}</h3><p>${p}</p></li>`).join("")}</ol></div></section>
${full ? `  <section class="b"><div class="in"><h2>${t.terms}</h2><dl>${t.term.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl></div></section>\n` : ""}  <section class="b"><div class="in"><h2>${t.faqT}</h2>${faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join("")}</div></section>
  <section class="b end" id="join"><div class="in"><h2>${t.end}</h2><p>${t.endP}</p>
    <form id="form" novalidate><input id="mail" type="email" autocomplete="email" placeholder="${t.mail}" aria-label="${t.mail}"><button class="btn">${t.send}</button></form>
    <p class="msg" id="msg" role="status"></p></div></section>
</main>
<footer><div class="in">${t.foot}</div></footer>
<script>
const items = ${JSON.stringify(t.items)};
const text = ${JSON.stringify({ unit: t.unit, fit: t.fit, none: t.none, spare: t.spare, tight: t.tight, done: t.done, bad: t.bad, need: ko ? "{d}" + t.unit + "부터" : "from {d} " + t.unit })};
const $ = (id) => document.getElementById(id);
const fill = (s, v) => s.replace(/\\{(\\w)\\}/g, (_, k) => v[k]);
function show() {
  const gap = Number($("gap").value), fits = items.filter((x) => x.need <= gap);
  $("num").textContent = gap + (text.unit.length > 1 ? " " : "") + text.unit;
  $("found").textContent = fits.length ? fill(text.fit, { n: fits.length }) : fill(text.none, { x: items[0].name, d: items[0].need - gap });
  $("items").innerHTML = items.map((x) => {
    const left = gap - x.need, note = left < 0 ? fill(text.need, { d: x.need }) : left ? fill(text.spare, { d: left }) : text.tight;
    return '<li class="' + (left < 0 ? "off" : "") + '"><b>' + x.name + "</b><span>" + x.price + "</span><small>" + x.note + "</small><small>" + note + "</small></li>";
  }).join("");
}
$("gap").addEventListener("input", show);
$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  $("msg").textContent = /^\\S+@\\S+\\.\\S+$/.test($("mail").value.trim()) ? text.done : text.bad;
});
show();
</script>
</body>
</html>
`;
}

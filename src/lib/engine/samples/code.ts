// 체험 모드 코드 작업: 진짜로 실행되는 작은 코드와 테스트. v1에는 실제 버그가 하나 있어 테스트가 실패하고, v2에서 고친다.
import { tx } from "@/lib/i18n";

export type CodeSample = {
  files: Record<string, string>;
  changes: string[]; how: string[];
  /** 같은 코드를 실제로 돌렸을 때 나오는 말 (체험판 화면에서 쓴다. scripts/check-samples.mts가 실제 실행과 맞춰 본다) */
  out: string;
  fail: string;
  review: { bad: string; issues: string[]; good: string };
};

const j = (...l: (string | false)[]) => l.filter((x) => x !== false).join("\n") + "\n";
const tester = [
  'const assert = require("assert");',
  "const check = (name, got, want) => {",
  "  assert.deepStrictEqual(got, want, name);",
  '  console.log("ok  " + name);',
  "};",
];
const names = (list: string[]) => list.map((n) => `ok  ${n}`).join("\n");

/** 회의실 중복 예약 막기 */
function booking(fixed: boolean): CodeSample {
  const t = [tx("비어 있는 방은 예약돼요"), tx("겹치는 시간은 막고, 누구 예약인지 알려 줘요"), tx("앞 예약이 끝나는 시각에 바로 시작할 수 있어요"), tx("다른 방은 같은 시간에도 돼요"), tx("끝나는 시각이 시작보다 빠르면 막아요")];
  const files = {
    "src/booking.js": j(
      tx("// 회의실 예약 검사. 시간은 \"HH:MM\" 글자로 받는다."),
      "const toMinutes = (hhmm) => {",
      '  const [h, m] = hhmm.split(":").map(Number);',
      "  return h * 60 + m;",
      "};",
      "",
      tx("// 끝나는 시각과 다음 시작 시각이 같으면 겹치지 않는다."),
      "const overlaps = (a, b) =>",
      "  toMinutes(a.start) < toMinutes(b.end) && toMinutes(b.start) < toMinutes(a.end);",
      "",
      "function book(bookings, wanted) {",
      fixed && "  if (toMinutes(wanted.start) >= toMinutes(wanted.end)) {",
      fixed && '    return { ok: false, reason: "bad_time" };',
      fixed && "  }",
      "  const taken = bookings.find((b) => b.room === wanted.room && overlaps(b, wanted));",
      '  if (taken) return { ok: false, reason: "taken", by: taken.by };',
      "  return { ok: true, bookings: [...bookings, wanted] };",
      "}",
      "",
      "module.exports = { book };",
    ),
    "test.js": j(
      ...tester, "",
      'const { book } = require("./src/booking");',
      'const now = [{ room: "A", start: "10:00", end: "11:00", by: "Mina" }];',
      'const ask = (room, start, end) => book(now, { room, start, end, by: "Jun" });',
      "",
      `check(${JSON.stringify(t[0])}, ask("A", "13:00", "14:00").ok, true);`,
      `check(${JSON.stringify(t[1])}, ask("A", "10:30", "11:30"), { ok: false, reason: "taken", by: "Mina" });`,
      `check(${JSON.stringify(t[2])}, ask("A", "11:00", "12:00").ok, true);`,
      `check(${JSON.stringify(t[3])}, ask("B", "10:00", "11:00").ok, true);`,
      `check(${JSON.stringify(t[4])}, ask("A", "15:00", "14:00"), { ok: false, reason: "bad_time" });`,
    ),
  };
  return {
    files, out: names(t), fail: t[4],
    changes: [tx("**원인:** 저장하기 전에 다른 예약과 시간을 비교하지 않았어요."), tx("**고친 것:** 저장 직전에 같은 방의 예약과 시간을 비교해요. 막을 때는 누가 먼저 잡았는지도 돌려줘요."),
      ...(fixed ? [tx("**더 막은 것:** 끝나는 시각이 시작보다 빠르거나 같은 예약도 받지 않아요.")] : [])],
    how: [tx("예약을 저장하는 곳에서 `book(예약 목록, 새 예약)`을 불러요."), tx("`ok`가 false면 저장하지 말고, `by`에 적힌 사람을 화면에 보여 줘요."),
      tx("두 사람이 정확히 동시에 누르는 경우는 데이터베이스에도 같은 규칙을 걸어야 완전히 막혀요.")],
    review: { bad: tx("코드를 돌려 보니 거꾸로 된 시간(15시 시작, 14시 끝)이 그대로 예약돼요."), issues: [tx("끝나는 시각이 시작보다 빠르거나 같으면 막기")],
      good: tx("겹치는 예약과 거꾸로 된 시간을 모두 막는 것을 확인했어요.") },
  };
}

/** 주문 금액 계산: 묶음 할인과 무료 배송 */
function order(fixed: boolean): CodeSample {
  const t = [tx("하나만 사면 배송비가 붙어요"), tx("건조대와 수납함을 같이 사면 2,900원 싸져요"), tx("할인한 뒤 30,000원이 넘으면 배송비가 없어요"), tx("묶음은 짝이 맞는 만큼만 할인돼요"), tx("0개나 소수 개수는 받지 않아요")];
  const files = {
    "src/order.js": j(
      tx("// 주문 금액 계산. 돈은 모두 원 단위 정수로 다룬다."),
      "const PRICE = { rack: 24900, box: 15900, kettle: 29900 };",
      "const BUNDLE_OFF = 2900, FREE_FROM = 30000, SHIPPING = 3000;",
      "",
      "function total(cart) {",
      fixed && "  for (const [item, count] of Object.entries(cart)) {",
      fixed && "    if (!PRICE[item] || !Number.isInteger(count) || count < 1) {",
      fixed && '      return { ok: false, reason: "bad_item", item };',
      fixed && "    }",
      fixed && "  }",
      "  const goods = Object.entries(cart).reduce((sum, [item, count]) => sum + PRICE[item] * count, 0);",
      "  const pairs = Math.min(cart.rack ?? 0, cart.box ?? 0);",
      "  const off = pairs * BUNDLE_OFF;",
      "  const shipping = goods - off >= FREE_FROM ? 0 : SHIPPING;",
      "  return { ok: true, goods, off, shipping, pay: goods - off + shipping };",
      "}",
      "",
      "module.exports = { total };",
    ),
    "test.js": j(
      ...tester, "",
      'const { total } = require("./src/order");',
      "",
      `check(${JSON.stringify(t[0])}, total({ rack: 1 }).pay, 27900);`,
      `check(${JSON.stringify(t[1])}, total({ rack: 1, box: 1 }).off, 2900);`,
      `check(${JSON.stringify(t[2])}, total({ rack: 1, box: 1 }).pay, 37900);`,
      `check(${JSON.stringify(t[3])}, total({ rack: 2, box: 1 }).off, 2900);`,
      `check(${JSON.stringify(t[4])}, total({ rack: 0 }), { ok: false, reason: "bad_item", item: "rack" });`,
    ),
  };
  return {
    files, out: names(t), fail: t[4],
    changes: [tx("**만든 것:** 장바구니를 넣으면 물건값, 묶음 할인, 배송비, 낼 돈을 돌려주는 함수예요."), tx("**순서:** 먼저 할인하고, 할인한 금액으로 무료 배송을 정해요."),
      ...(fixed ? [tx("**더 막은 것:** 0개, 소수, 없는 상품은 계산하지 않고 이유를 알려 줘요.")] : [])],
    how: [tx("결제 화면에서 `total({ rack: 1, box: 1 })`처럼 불러요."), tx("값과 할인 규칙은 맨 위 두 줄만 고치면 돼요."), tx("실제 결제 금액은 화면이 아니라 서버에서 이 함수로 다시 계산해야 안전해요.")],
    review: { bad: tx("코드를 돌려 보니 0개를 담아도 배송비 3,000원이 청구돼요."), issues: [tx("0개, 소수, 없는 상품이 들어오면 계산하지 않고 이유 알려 주기")],
      good: tx("할인, 무료 배송, 잘못된 개수까지 다섯 경우를 모두 확인했어요.") },
  };
}

export const codeSample = (kind: "booking" | "order", fixed: boolean) => (kind === "booking" ? booking : order)(fixed);

// 도구에 넣을 값 맞춰 보기, 도구 줄이기, 코드 문법 검사 (AI 없이)
// 실행: npx tsx scripts/check-tools.mts
import { brokenCode } from "../src/lib/engine/checks";
import { fits, trimTools } from "../src/lib/plugins/args";

let ok = 0, bad = 0;
const t = (name: string, cond: boolean, extra: unknown = "") => { if (cond) ok++; else bad++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : ` ${JSON.stringify(extra)}`}`); };
const F = "```", file = (name: string, code: string) => `${F}file:${name}\n${code}\n${F}`;

const tool = { schema: { type: "object", properties: { title: { type: "string" }, count: { type: "integer" }, kind: { enum: ["a", "b"] } }, required: ["title"] } };
t("맞는 값은 통과", fits(tool, { title: "x", count: 2, kind: "a" }) === "");
t("빠진 값은 이름을 짚어 알린다", fits(tool, { count: 2 }).includes("title"));
t("종류가 틀린 값도 알린다", fits(tool, { title: "x", count: "둘" }).includes("count") && fits(tool, { title: "x", kind: "z" }).includes("kind"));
t("읽을 수 없는 설명서는 막지 않는다", fits({ schema: { $ref: "https://x.example/none" } as never }, {}) === "");
const many = [...Array.from({ length: 20 }, (_, i) => ({ name: `misc_${i}`, description: "other" })), { name: "create_invoice", description: "Create an invoice" }, { name: "get_page", description: "Read" }];
const few = trimTools(many, "make an invoice for March", 5);
t("도구가 많으면 일과 맞는 것을 남긴다", few.length === 5 && few.some((x) => x.name === "create_invoice") && few.some((x) => x.name === "get_page"), few.map((x) => x.name));
t("도구가 적으면 그대로", trimTools(many.slice(0, 4), "x", 5).length === 4);

t("바른 코드는 말이 없다", !brokenCode([file("app.js", "const a = 1;\nconsole.log(a);"), file("data.json", "{\"a\":1}"), file("index.html", "<html><body><script>let b = 2;</script></body></html>")].join("\n\n")).length);
t("자바스크립트 문법 오류를 찾는다", brokenCode(file("app.js", "function x( {\n return 1;"))[0]?.includes("app.js"));
t("JSON 오류를 찾는다", brokenCode(file("data.json", "{a:1,}"))[0]?.includes("data.json"));
t("끝까지 쓰지 않은 HTML을 찾는다", brokenCode(file("index.html", "<html><body><p>안녕"))[0]?.includes("</html>"));
t("HTML 안의 스크립트 오류를 찾는다", brokenCode(file("index.html", "<html><script>if (a { }</script></html>")).length === 1);
t("모듈, 바깥 주소, 이름 없는 조각은 판단하지 않는다", !brokenCode([file("m.js", "import a from 'a';\nexport default a;"), file("i.html", "<html><script type=\"module\">import x from 'y'</script><script src=\"a.js\"></script></html>"), `${F}js\nconst a = \n${F}`].join("\n\n")).length);
console.log(`\n${ok}개 통과, ${bad}개 실패`);
process.exit(bad ? 1 : 0);

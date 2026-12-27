// LLM 위키와 팀원 통화 검사 (v1.0.1): 새 위키 만들기, 자료 넣고 정리하기, 끝난 일 남기기, 팀원에게 묻기
//   앱은 새 자료 폴더(ORCH_DATA_DIR)와 ORCH_DEFAULT_LANG=ko ALLOW_PRIVATE_AI_URLS=1 로 켠다. 앱과 같은 사용자로 돌린다
//   node scripts/e2e-wiki.mjs http://localhost:3240 http://localhost:4555/v1
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync, appendFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const BASE = process.argv[2] ?? "http://localhost:3240", AI = process.argv[3] ?? "http://localhost:4555/v1";
let ok = 0, bad = 0;
const t = (name, cond, extra = "") => { cond ? ok++ : bad++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : ` ${typeof extra === "string" ? extra : JSON.stringify(extra)}`}`); };
const raw = async (path, method = "GET", body) => { const r = await fetch(BASE + path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const api = async (...a) => { const r = await raw(...a); if (r.status >= 400) throw new Error(`${a[0]} ${r.status} ${r.body.error}`); return r.body; };
const until = async (fn, ms = 60000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) return null; await new Promise((r) => setTimeout(r, 400)); } };
const next = (x) => fetch(`${AI}/_next`, { method: "POST", body: JSON.stringify(x) });
const state = () => api("/api/office/state");
const tmp = realpathSync(mkdtempSync(join(tmpdir(), "orch-wiki-")));

await api("/api/projects", "POST");
const ob = await api("/api/onboarding", "POST", { kind: "university", name: "위키 학교", goal: "온라인 코딩 학교" });
const { org } = await api("/api/onboarding/preset", "POST", { sessionId: ob.sessionId });
await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org });
await until(async () => (await state()).bots.every((b) => b.activity !== "arriving"), 30000);
await api("/api/ai", "POST", { provider: "custom", base_url: AI, key: "", model: "fake-small" });
const st = await state(), member = st.bots.find((b) => b.role === "member" && !/채점|검수|평가/.test(b.field)), lead = st.bots.find((b) => b.role === "lead");

// 1) 만들기
await api("/api/plugins", "POST", { kind: "folder", name: "학교위키", path: tmp, create: "학교위키", autosave: true });
const root = join(tmp, "학교위키"), rd = (p) => readFileSync(join(root, p), "utf8");
t("새 위키 폴더에 목적, 규칙, 차례, 기록, 자료 자리가 생긴다", ["purpose.md", "schema.md", "wiki/index.md", "wiki/log.md", "raw/sources", "wiki/entities", "wiki/concepts", "wiki/sources", "wiki/queries"].every((p) => existsSync(join(root, p))));
const again = await raw("/api/plugins", "POST", { kind: "folder", name: "학교위키", path: tmp, create: "학교위키" });
t("같은 이름의 폴더가 있으면 건드리지 않고 알린다", again.status === 400 && /이미 있어요/.test(again.body.error), again);
const view = async () => (await api("/api/wiki")).wikis[0];
let w = await view();
t("위키 화면에 보인다", w.name === "학교위키" && w.shaped && w.autosave && !w.pages.length && !w.error, w);

// 2) 자료 넣고 정리하기
const up = async (name, bytes) => { const r = await fetch(`${BASE}/api/wiki?id=${w.id}&name=${encodeURIComponent(name)}`, { method: "POST", body: bytes }); return { status: r.status, body: await r.json() }; };
t("자료를 넣으면 raw/sources 에 그대로 들어간다", (await up("보조금 안내.md", "초록고래재단은 2027년 3월에 코딩 교육 보조금 300만 원을 준다.")).status === 200 && rd("raw/sources/보조금 안내.md").includes("300만 원"));
t("같은 이름은 덮어쓰지 않는다", (await up("보조금 안내.md", "다른 글")).body.name === "보조금 안내 2.md");
rmSync(join(root, "raw/sources/보조금 안내 2.md"));
const evil = await up("../../밖.md", "x");
t("이름에 넣은 상위 폴더 경로는 통하지 않는다", !existsSync(join(tmp, "밖.md")) && !existsSync(join(root, "밖.md")), evil);
for (const f of readdirSync(join(root, "raw/sources"))) if (f !== "보조금 안내.md") rmSync(join(root, "raw/sources", f));
t("실행 파일 같은 것은 받지 않는다", (await up("a.exe", "x")).status === 400);
const facts = (title, topics) => next({ match: "위키에 남길 핵심을 뽑는다", answer: { title, points: ["보조금은 300만 원"], topics } });
const pages = (summary, list) => next({ match: "위키 편집자다", answer: { summary, pages: list } });
await facts("코딩 교육 보조금", [{ name: "초록고래재단", kind: "entities" }, { name: "교육 보조금", kind: "concepts" }]);
await pages("[[초록고래재단]]이 300만 원을 준다. [[없는 글]]은 참고.", [{ title: "초록고래재단", body: "[[교육 보조금]]을 주는 곳이다." }, { title: "교육 보조금", body: "2027년 3월에 준다." }, { title: "부탁하지 않은 주제", body: "x" }]);
await api("/api/wiki", "POST", { id: w.id, op: "ingest" });
w = await until(async () => { const v = await view(); return v.ingest?.state !== "running" && v.pages.length && v; });
t("자료 하나가 요약, 개념, 사람과 회사 글로 나뉜다", !!w && ["wiki/sources/보조금 안내.md", "wiki/entities/초록고래재단.md", "wiki/concepts/교육 보조금.md"].every((p) => w.pages.some((x) => x.path === p)) && w.pages.length === 3, w ?? await view());
const sum = rd("wiki/sources/보조금 안내.md");
t("있는 글만 링크로 남고, 지어낸 링크는 글자로 바뀐다", sum.includes("[[초록고래재단]]") && !sum.includes("[[없는 글]]") && sum.includes("없는 글"), sum);
t("차례와 기록에 남는다", rd("wiki/index.md").includes("[[초록고래재단]]") && /ingest \| 보조금 안내\.md/.test(rd("wiki/log.md")));
t("정리한 자료는 다시 정리하지 않는다", w.fresh === 0 && w.sources === 1 && w.ingest.state === "done", w);
// 사람이 고친 글 + 자료 하나 더
appendFileSync(join(root, "wiki/entities/초록고래재단.md"), "\n내가 손으로 적은 줄\n");
await up("재단 소식.txt", "초록고래재단이 이사했다.");
await facts("재단 소식", [{ name: "초록고래재단", kind: "entities" }]); await pages("이사 소식", [{ title: "초록고래재단", body: "부산으로 옮겼다." }]);
await api("/api/wiki", "POST", { id: w.id, op: "ingest" });
await until(async () => { const v = await view(); return v.ingest?.state === "done" && v.fresh === 0; });
const ent = rd("wiki/entities/초록고래재단.md");
t("있던 글은 지우지 않고 아래에 보탠다", ent.includes("내가 손으로 적은 줄") && ent.includes("부산으로 옮겼다") && ent.includes("[[재단 소식]]"), ent);

// 3) 찾기와 읽기
t("위키에서 찾는다", (await api(`/api/wiki?id=${w.id}&q=${encodeURIComponent("초록고래재단")}`)).hits.some((h) => h.path === "wiki/entities/초록고래재단.md"));
t("글을 읽는다", (await api(`/api/wiki?id=${w.id}&path=${encodeURIComponent("wiki/concepts/교육 보조금.md")}`)).text.includes("2027년 3월"));
mkdirSync(join(tmp, "비밀")); writeFileSync(join(tmp, "비밀/a.md"), "비밀번호"); symlinkSync(join(tmp, "비밀"), join(root, "wiki/queries/link"));
const outside = await Promise.all(["../비밀/a.md", "wiki/queries/link/a.md", ".orchestra/ingest.json", "/etc/hostname"].map((p) => raw(`/api/wiki?id=${w.id}&path=${encodeURIComponent(p)}`)));
t("위키 폴더 밖과 숨은 파일은 읽지 못한다", outside.every((r) => r.status === 404), outside);

// 4) 팀이 일할 때 읽고, 끝난 일을 남긴다
const task = (title, brief) => api("/api/tasks", "POST", { title, brief, ownerId: member.id, start: true });
const { id } = await task("초록고래재단 소개 글", "초록고래재단을 소개하는 글을 한 단락으로 쓰기");
const saved = await until(async () => existsSync(join(root, "wiki/queries/초록고래재단 소개 글.md")), 60000);
t("끝난 일이 위키에 저절로 남는다", !!saved, (await state()).tasks?.find?.((x) => x.id === id));
if (saved) { const q = rd("wiki/queries/초록고래재단 소개 글.md"); t("누가 만들었는지와 관련 글이 붙는다", q.includes(member.name) && /\[\[초록고래재단/.test(q), q); }
const sys = (await (await fetch(`${AI}/_systems`)).json()).systems.join("\n") + (await (await fetch(`${AI}/_users`)).json()).users.join("\n");
t("일할 때 위키 글을 읽고 한다", sys.includes("부산으로 옮겼다"));
await api(`/api/plugins/${w.id}`, "PATCH", { autosave: false });
t("저절로 남기기를 끌 수 있다", (await view()).autosave === false);

// 5) 팀원과 통화
await next({ match: "화상통화 중이다", answer: { say: "소개 글을 끝냈어요.", task: "" } });
const c1 = await api(`/api/bots/${member.id}/call`, "POST", { text: "지금 뭐 하고 있어요?", said: [] });
t("팀원이 하는 일을 말해 준다", c1.say === "소개 글을 끝냈어요." && !c1.passed, c1);
const last = (await (await fetch(`${AI}/_last`)).json()).system;
t("팀원은 자기 일과 결과물을 알고 답한다", last.includes("초록고래재단 소개 글") && last.includes(member.name));
await next({ match: "화상통화 중이다", answer: { say: "팀장님께 전할게요.", task: "소개 글을 두 단락으로 늘려 주세요" } });
const c2 = await api(`/api/bots/${member.id}/call`, "POST", { text: "두 단락으로 늘려 줘요", said: [{ who: "me", text: "안녕" }, { who: "bot", text: "네" }] });
t("통화로 부탁한 일은 팀장 대화방에 전해진다", c2.passed && !!(await until(async () => (await api(`/api/bots/${lead.id}/messages`)).messages.some((m) => m.author === "user" && m.content.includes("두 단락으로")), 10000)), c2);
t("팀장이나 없는 팀원에게는 이 길을 쓰지 않는다", (await raw(`/api/bots/${lead.id}/call`, "POST", { text: "x" })).status === 400 && (await raw("/api/bots/11111111-1111-4111-8111-111111111111/call", "POST", { text: "x" })).status === 404);
t("웹 서버판에는 앱 안의 음성 인식이 없다고 알려 준다", (await api("/api/voice")).available === false && (await raw("/api/voice", "POST", { op: "start" })).status === 404);
rmSync(tmp, { recursive: true, force: true });
console.log(`\n${ok}개 통과, ${bad}개 실패`);
process.exit(bad ? 1 : 0);

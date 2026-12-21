// v1.6 점검: 붙여넣기, xlsm·zip, 미리보기·요약, 규칙 고치기, 큰 일 나눠서 하기(무료 한도 흉내), 제미나이 기본 주소
// 사용법: node scripts/fake-ai.mjs 를 켜고, 서버를 GROQ_BASE_URL=…/groq GEMINI_BASE_URL=…/gemini ALLOW_PRIVATE_AI_URLS=1 로 켠 뒤
//         node scripts/e2e-v16.mjs http://localhost:3100 http://localhost:4555
import { zipSync, strToU8 } from "fflate";
const BASE = process.argv[2] ?? "http://localhost:3000";
const FAKE = (process.argv[3] ?? "http://localhost:4555").replace(/\/v1$/, "");
let cookie = "";
async function api(path, method = "GET", body, ok = true) {
  const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
  const j = await r.json().catch(() => ({}));
  if (ok && !r.ok) throw new Error(`${method} ${path} → ${r.status} ${j.error}`);
  return ok ? j : { status: r.status, ...j };
}
const up = async (name, bytes) => (await (await fetch(`${BASE}/api/files?name=${encodeURIComponent(name)}`, { method: "POST", headers: { cookie, "content-type": "application/octet-stream" }, body: bytes })).json()).file;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : fail++; console.log(`${ok ? "✅" : "❌"} ${name}${extra ? "  — " + extra : ""}`); };
async function until(name, fn, timeout = 90000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const v = await fn(); if (v) { check(name, true); return v; } await sleep(700); }
  check(name, false); throw new Error("timeout: " + name);
}
const rulesIn = { max_round_trips: 2, session_token_budget: 120000, auto_offduty_minutes: null, daily_call_cap: 1000, approval_kinds: ["payment"], custom_rules: ["모든 글 끝에 감사 인사를 넣는다"] };
async function team(tag, goal = "작은 카페") {
  cookie = "";
  await api("/api/auth/signup", "POST", { email: `${tag}-${Date.now()}@test.local`, password: "password123", name: "테스터" });
  const ob = await api("/api/onboarding", "POST", { kind: "company", name: "카페", goal });
  const { org } = await api("/api/onboarding/preset", "POST", { sessionId: ob.sessionId });
  org.members[0].role = "가".repeat(120); // 긴 '하는 일'도 저장
  await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org, rules: rulesIn });
  return (await api("/api/office/state")).bots.find((b) => b.role === "lead");
}

// ── 1) 붙여넣기 ──
let lead = await team("v16", "카페\u0000 운영 \ud800");
check("보이지 않는 글자가 섞인 목표로도 팀을 만듦", !!lead);
const table = "이름\t가격\r\n커피\u0000\t4,500\r\n라떼\t5,000\ud83d";
const sent = await api(`/api/bots/${lead.id}/messages`, "POST", { text: table }, false);
check("널 문자가 섞인 표 붙여넣기", sent.status === 200, sent.error);
const m0 = (await api(`/api/bots/${lead.id}/messages?after=0`)).messages.find((m) => m.author === "user");
check("표의 탭·줄바꿈은 그대로", m0.content === "이름\t가격\n커피\t4,500\n라떼\t5,000", JSON.stringify(m0.content));
const long = await api(`/api/bots/${lead.id}/messages`, "POST", { text: "가".repeat(20001) }, false);
check("너무 길면 이유를 알려 줌", long.status === 400 && long.error.includes("20,000"), long.error);

// ── 2) 규칙 ──
const set = await api("/api/settings");
check("확정 화면에서 고친 규칙이 저장됨", Object.entries(rulesIn).every(([k, v]) => JSON.stringify(set[k]) === JSON.stringify(v)), JSON.stringify(set.custom_rules));
await api("/api/settings", "PATCH", { custom_rules: ["규칙 하나", "규칙 둘"], max_round_trips: 5 });
const set2 = await api("/api/settings");
check("나중에도 규칙을 고칠 수 있음", set2.custom_rules.length === 2 && set2.max_round_trips === 5);
check("이상한 규칙은 거절", (await api("/api/settings", "PATCH", { max_round_trips: 99 }, false)).status === 400);

// ── 3) 파일 ──
const sheet = (rows) => zipSync({ "xl/workbook.xml": strToU8(`<workbook><sheets><sheet name="매출" sheetId="1"/></sheets></workbook>`),
  "xl/worksheets/sheet1.xml": strToU8(`<worksheet><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((c, j) => c === null ? "" : `<c r="${String.fromCharCode(65 + j)}${i + 1}" t="inlineStr"><is><t>${c}</t></is></c>`).join("")}</row>`).join("")}</sheetData></worksheet>`),
  "xl/vbaProject.bin": strToU8("macro") });
const x = await up("매크로 매출.xlsm", sheet([["월", "매출", "비고"], ["1월", null, "휴무"]]));
check("xlsm 읽기", x?.chars > 0 && !x.note, JSON.stringify(x));
const pv = await api(`/api/files/${x.id}/preview`);
check("빈칸이 있어도 표 자리가 맞음", pv.file.text.includes("1월\t\t휴무"), JSON.stringify(pv.file.text));
const z = await up("자료.zip", zipSync({ "안내.txt": strToU8("마감일은 12월 31일"), "폴더/매출.xlsx": sheet([["합계", "900"]]), "그림.png": new Uint8Array([1, 2, 3]), "__MACOSX/x": strToU8("x") }));
const zt = (await api(`/api/files/${z.id}/preview`)).file;
check("zip 안의 글·엑셀 읽기", zt.text.includes("12월 31일") && zt.text.includes("합계\t900") && !!zt.note, zt.note);
const broken = await up("깨진.zip", strToU8("not a zip"));
check("깨진 zip은 이유만 남김", broken.chars === 0 && !!broken.note, broken.note);
const bomb = await up("폭탄.zip", zipSync({ "a.txt": new Uint8Array(90 * 1024 * 1024) }));
check("압축 폭탄은 열지 않음", bomb.chars === 0 && bomb.note.includes("너무 커서"), bomb.note);
await api(`/api/files/${z.id}/summary`, "POST");
const sum = await until("요약 (체험 모드)", async () => { const f = (await api(`/api/files/${z.id}/preview`)).file; return f.summary && f; }, 20000);
check("요약 내용", sum.summary.includes("12월 31일"));
const mine = cookie; await team("other");
check("다른 회사 파일은 못 봄", (await api(`/api/files/${z.id}/preview`, "GET", undefined, false)).status === 404 && (await api(`/api/files/${z.id}/summary`, "POST", undefined, false)).status === 404);
cookie = mine;

// ── 4) 제미나이 기본 주소 ──
const badKey = await api("/api/ai", "POST", { provider: "gemini", key: "AQ.BADxxxxxxxxxxxxxxxxxxxxxxxxxxxx" }, false);
check("틀린 제미나이 키는 쉬운 말로 거절", badKey.status === 400 && badKey.error.includes("키가 맞지 않아요"), badKey.error);
for (const key of ["AIzaGOODxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", "AQ.GOODxxxxxxxxxxxxxxxxxxxxxxxxxxxx"]) {
  const g = await api("/api/ai", "POST", { provider: "gemini", key }, false);
  check(`제미나이 연결 (${key.slice(0, 4)}…)`, g.ok === true, JSON.stringify(g.models ?? g.error));
}
const gid = (await api("/api/ai")).connections[0].id;
const t = await api(`/api/ai/${gid}`, "POST", undefined, false);
check("[되는지 확인]", t.ok === true && /flash/.test(t.model), t.model ?? t.error);
await api(`/api/files/${x.id}/summary`, "POST");
const gs = await until("제미나이로 요약", async () => { const f = (await api(`/api/files/${x.id}/preview`)).file; return f.summary_state !== "running" && f; }, 30000);
check("제미나이 답에서 '생각'은 빼고 본문만", gs.summary === "제미나이 기본 주소로 답했어요", gs.summary ?? gs.summary_state);

// ── 5) 큰 일 나눠서 하기: Groq만 연결, 한 번에 8,000토큰까지 ──
lead = await team("split");
await api("/api/ai", "POST", { provider: "groq", key: "gsk_" + "a".repeat(40) });
const rows = Array.from({ length: 420 }, (_, i) => `상품 ${i}\t설명이 조금 긴 상품 소개 글입니다 ${i}\t${i * 100}${i === 5 ? "\t비밀숫자-111" : i === 410 ? "\t비밀숫자-999" : ""}`).join("\n");
await until("팀 출근", async () => (await api("/api/office/state")).bots.every((b) => b.activity === "idle"));
check("긴 표도 보낼 수 있음", (await api(`/api/bots/${lead.id}/messages`, "POST", { text: `이 표를 정리해서 아주긴글 보고서를 써줘\n${rows}`.slice(0, 20000) }, false)).status === 200);
const done = await until("큰 일이 끝까지 완료됨", async () => { const l = (await api("/api/office/state")).tasks; if (l.some((x) => x.status === "failed")) { console.log(JSON.stringify((await api(`/api/bots/${lead.id}/messages?after=0`)).messages.slice(-2))); throw new Error("failed"); } return l.find((x) => x.status === "done"); }, 150000);
const det = await api(`/api/bots/${done.owner_id}`);
const doc = (await api(`/api/deliverables/${det.deliverables[0].id}`)).content;
check("앞 조각과 뒤 조각의 내용이 모두 들어감", doc.includes("비밀숫자-111") && doc.includes("비밀숫자-999"), doc.slice(0, 120));
check("끊긴 글을 이어서 씀", doc.includes("여기서 끊긴 부분이에요") && doc.includes("끝까지 썼어요"), doc.slice(-60));
const { limited } = await (await fetch(`${FAKE}/groq/_log`)).json();
const n = (f) => limited.filter(f).length;
check("여러 모델이 번갈아 조각을 읽음", new Set(limited.filter((l) => l.piece && l.status === 200).map((l) => l.model)).size === 2, `조각 ${n((l) => l.piece && l.status === 200)}번, 413 ${n((l) => l.status === 413)}번, 429 ${n((l) => l.status === 429)}번`);
check("너무 큰 요청(413)은 거의 안 보냄", n((l) => l.status === 413) <= 2);
const hr = await api("/api/hr");
check("코인 0", hr.coins === 0, `${hr.calls}번 호출`);
const ai = (await api("/api/ai")).connections[0];
check("AI 연결 화면에 빨간 오류가 남지 않음", !ai.last_error, ai.last_error ?? "");

console.log(`\n${pass} 통과, ${fail} 실패`);
process.exit(fail ? 1 : 0);

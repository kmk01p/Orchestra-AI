// 참고 파일 점검 (v1.3): 올리기·글자 뽑기·회사 격리·대화에서 고르기·일할 때 모든 파일 참고
// 사용법: node scripts/fake-ai.mjs 를 켜고  node scripts/e2e-files.mjs http://localhost:3100 http://localhost:4555/v1
import { strToU8, zipSync } from "fflate";
const BASE = process.argv[2] ?? "http://localhost:3000";
const FAKE = process.argv[3] ?? "http://localhost:4555/v1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : fail++; console.log(`${ok ? "✅" : "❌"} ${name}${extra ? "  — " + extra : ""}`); };
function client() {
  let cookie = "";
  const api = async (path, method = "GET", body, ok = true) => {
    const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined });
    const set = r.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
    const j = await r.json().catch(() => ({}));
    if (ok && !r.ok) throw new Error(`${method} ${path} → ${r.status} ${j.error}`);
    return ok ? j : { status: r.status, ...j };
  };
  const up = async (name, bytes, type = "application/octet-stream") => {
    const r = await fetch(`${BASE}/api/files?name=${encodeURIComponent(name)}`, { method: "POST", headers: { "content-type": type, cookie }, body: bytes });
    return { status: r.status, ...(await r.json().catch(() => ({}))) };
  };
  const raw = (path, init = {}) => fetch(BASE + path, { ...init, headers: { ...(init.headers ?? {}), cookie } });
  return { api, up, raw };
}
async function until(name, fn, timeout = 120000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const v = await fn(); if (v) { check(name, true); return v; } await sleep(1000); }
  check(name, false); throw new Error("timeout: " + name);
}

// ── 시험용 파일 만들기 ──
const docx = zipSync({ "word/document.xml": strToU8(`<w:document><w:body><w:p><w:r><w:t>사업 목표: 청년 녹색 일자리 3천 개</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">예산 &amp; 일정 </w:t></w:r><w:r><w:t>12개월</w:t></w:r></w:p></w:body></w:document>`) });
const xlsx = zipSync({
  "xl/workbook.xml": strToU8(`<workbook><sheets><sheet name="예산표" sheetId="1"/></sheets></workbook>`),
  "xl/sharedStrings.xml": strToU8(`<sst><si><t>항목</t></si><si><t>금액</t></si><si><t>인건비</t></si></sst>`),
  "xl/worksheets/sheet1.xml": strToU8(`<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>4500000</v></c></row></sheetData></worksheet>`),
});
const pptx = zipSync({ "ppt/slides/slide1.xml": strToU8(`<p:sld><a:p><a:r><a:t>성과관리 체계</a:t></a:r></a:p></p:sld>`), "ppt/slides/slide2.xml": strToU8(`<p:sld><a:p><a:r><a:t>모니터링 지표 5개</a:t></a:r></a:p></p:sld>`) });
const hwpx = zipSync({ "Contents/section0.xml": strToU8(`<hs:sec><hp:p><hp:run><hp:t>KOICA 공고문: 나이지리아 사업</hp:t></hp:run></hp:p></hs:sec>`) });
function pdf(text) { // 글자 한 줄짜리 아주 작은 PDF
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    null, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const stream = `BT /F1 18 Tf 20 80 Td (${text}) Tj ET`;
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let out = "%PDF-1.4\n"; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

const A = client(), B = client();
await A.api("/api/auth/signup", "POST", { email: `fa-${Date.now()}@test.local`, password: "password123", name: "A" });
await A.api("/api/workspace", "POST");
await B.api("/api/auth/signup", "POST", { email: `fb-${Date.now()}@test.local`, password: "password123", name: "B" });
await B.api("/api/workspace", "POST");

// 1) 형식별 글자 뽑기
const t1 = await A.up("메모.txt", Buffer.from("대표 메모: 제안서는 존댓말로, 표를 많이 써 주세요."), "text/plain");
check("글 파일 올리기", t1.status === 200 && t1.file.chars > 10);
const euc = Buffer.from([0xc7, 0xd1, 0xb1, 0xdb, 0x20, 0xc6, 0xc4, 0xc0, 0xcf]); // '한글 파일' (EUC-KR)
const t2 = await A.up("옛날.csv", Buffer.concat(Array(30).fill(euc)), "text/csv");
check("EUC-KR 글 파일도 읽음", t2.status === 200 && t2.file.chars > 0);
const f = {};
for (const [name, bytes, want] of [["계획.docx", docx, "청년 녹색 일자리"], ["예산.xlsx", xlsx, "인건비"], ["발표.pptx", pptx, "모니터링 지표"], ["공고.hwpx", hwpx, "KOICA 공고문"], ["요약.pdf", pdf("Green jobs target 3000"), "Green jobs"]]) {
  const r = await A.up(name, bytes);
  f[name] = r.file;
  check(`${name} 글자 뽑기`, r.status === 200 && r.file.chars > 0 && !r.file.note, r.file?.note ?? "");
}
const old = await A.up("옛문서.hwp", Buffer.from("HWP Document File"));
check("망가진 hwp는 이유를 알려 줌", old.status === 200 && old.file.chars === 0 && /한글 파일을 여는 중/.test(old.file.note));
const oldDoc = await A.up("옛문서.doc", Buffer.from("old word"));
check("옛 doc는 이유를 알려 줌", oldDoc.status === 200 && oldDoc.file.chars === 0 && /옛 형식/.test(oldDoc.file.note));
const empty = await A.up("빈.txt", Buffer.alloc(0));
check("빈 파일 거절", empty.status === 400);
const big = await A.up("큰.txt", Buffer.alloc(20 * 1024 * 1024 + 10, 65));
check("20MB 넘으면 거절", big.status === 413, String(big.status));
const bad = await fetch(`${BASE}/api/files?name=x.txt`, { method: "POST", headers: { origin: "https://evil.example" }, body: "x" });
check("다른 사이트에서 올리기 막힘", bad.status === 403);

// 2) 목록·내려받기·회사 격리
const list = (await A.api("/api/files")).files;
check(`목록 ${list.length}개`, list.length === 9);
const dl = await A.raw(`/api/files/${t1.file.id}`);
const dlText = await dl.text();
check("원본 내려받기 (첨부로)", dl.ok && dlText.includes("대표 메모") && /attachment/.test(dl.headers.get("content-disposition") ?? ""));
check("B는 A 파일 목록을 못 봄", (await B.api("/api/files")).files.length === 0);
check("B는 A 파일을 못 받음", (await B.raw(`/api/files/${t1.file.id}`)).status === 404);
check("B는 A 파일을 못 지움", (await B.api(`/api/files/${t1.file.id}`, "DELETE", undefined, false)).status === 404);
check("A는 지울 수 있음", (await A.api(`/api/files/${old.file.id}`, "DELETE")).ok === true);

// 3) 팀 만들기 (아틀라스가 파일을 읽는지) — 가짜 AI 연결 후
await A.api("/api/ai", "POST", { provider: "custom", key: "test-key-abcd1234", base_url: FAKE, model: "fake-model" });
const sys = async () => (await fetch(FAKE.replace(/\/v1$/, "") + "/v1/_systems").then((r) => r.json())).systems;
const ob = await A.api("/api/onboarding", "POST", { kind: "company", name: "파일 컴퍼니", goal: "KOICA 제안서 쓰기" });
check("아틀라스 질문에 참고 파일이 들어감", (await sys()).some((s) => s.includes("## 참고 파일") && s.includes("KOICA 공고문")));
let r = ob;
for (let i = 0; i < 6 && !r.org; i++) r = await A.api("/api/onboarding/answer", "POST", { sessionId: ob.sessionId, text: r.choices?.[0] ?? "좋아요" });
check("조직도 설계에도 참고 파일", (await sys()).some((s) => s.includes("팀을 설계") && s.includes("## 참고 파일")));
await A.api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org: r.org });
await until("모두 자리에 앉음", async () => (await A.api("/api/office/state")).bots.every((b) => b.activity === "idle"));

// 4) 대화에서 파일 고르기 → 일할 때 모든 파일 참고
const st = await A.api("/api/office/state");
const lead = st.bots.find((b) => b.role === "lead");
const bFile = (await B.up("남의것.txt", Buffer.from("B 회사 비밀"), "text/plain")).file;
await A.api(`/api/bots/${lead.id}/messages`, "POST", { text: "예산표 보고 사업 계획 요약해줘", file_ids: [f["예산.xlsx"].id, bFile.id] });
const msgs = (await A.api(`/api/bots/${lead.id}/messages?after=0`)).messages;
const mine = msgs.find((m) => m.author === "user");
check("고른 파일이 대화에 남음 (남의 파일은 빠짐)", mine.file_ids.length === 1 && mine.file_ids[0] === f["예산.xlsx"].id);
await until("팀장이 파일 목록을 봄", async () => (await sys()).some((s) => s.includes("대표가 올린 참고 파일") && s.includes("예산.xlsx ← 이번 말과 함께 고른 파일")), 60000);
await until("팀원 작업 끝", async () => (await A.api("/api/office/state")).tasks.find((t) => t.status === "done"), 150000);
const all = await sys();
const worker = all.find((s) => s.startsWith("당신은 실무 워커") && s.includes("## 참고 파일"));
check("팀원 프롬프트에 참고 파일", !!worker);
check("모든 파일이 들어감 (글 파일 7개 중 읽을 수 있는 것 모두)", !!worker && ["메모.txt", "계획.docx", "예산.xlsx", "발표.pptx", "공고.hwpx", "요약.pdf", "옛날.csv"].every((n) => worker.includes(`### 파일: ${n}`)));
check("고른 파일 표시", !!worker && worker.includes("### 파일: 예산.xlsx (대표가 이번에 고른 파일)"));
check("남의 회사 파일은 없음", !all.some((s) => s.includes("B 회사 비밀")));
check("검수에도 참고 파일", all.some((s) => s.startsWith("당신은 독립 검수자") && s.includes("## 참고 파일")));
const ev = await A.api(`/api/bots/${(await A.api("/api/office/state")).tasks.find((t) => t.status === "done").owner_id}`);
check("작업 기록에 '참고 파일 n개를 읽음'", JSON.stringify(ev).includes("참고 파일 8개를 읽음") || JSON.stringify(ev).includes("Read 8 reference"));

console.log(`\n${pass} 통과 · ${fail} 실패`);
process.exit(fail ? 1 : 0);

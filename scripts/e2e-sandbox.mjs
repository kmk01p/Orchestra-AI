// 샌드박스 실행기 점검: 격리(인터넷 없음, root 아님, 읽기 전용), 시간 제한, 파일 주고받기, 토큰, 나쁜 경로
// 사용법: SANDBOX_TOKEN=... node scripts/e2e-sandbox.mjs [http://localhost:4600]
const BASE = process.argv[2] ?? "http://localhost:4600";
const TOKEN = process.env.SANDBOX_TOKEN ?? "";
let pass = 0, fail = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : fail++; console.log(`${ok ? "✅" : "❌"} ${name}${extra ? `  — ${extra}` : ""}`); };
const run = async (body, token = TOKEN) => {
  const r = await fetch(BASE + "/run", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};

const h = await fetch(BASE + "/health", { headers: { authorization: `Bearer ${TOKEN}` } }).then((r) => r.json());
check(`실행기 준비 (docker ${h.docker}, 이미지 ${h.image})`, h.ok === true);
check("토큰이 틀리면 거절 (401)", (await run({ command: "echo hi" }, "wrong-token-wrong-token")).status === 401);

const a = await run({ files: [{ path: "src/add.js", content: "module.exports = (a, b) => a + b;\n" }, { path: "test.js", content: "const add = require('./src/add');\nif (add(2, 3) !== 5) { console.error('틀림'); process.exit(1); }\nconsole.log('테스트 통과');\n" }], command: "node test.js" });
check("파일을 넣고 실행 → 통과", a.json.exit_code === 0 && /테스트 통과/.test(a.json.stdout), `${a.json.duration_ms}ms`);

const b = await run({ files: [{ path: "t.js", content: "console.error('실패했어요'); process.exit(3);" }], command: "node t.js" });
check("실패한 코드 → 종료 코드와 오류 출력", b.json.exit_code === 3 && /실패했어요/.test(b.json.stderr));

const c = await run({ command: "id -u" });
check("root가 아님 (uid 1000)", c.json.stdout.trim() === "1000", c.json.stdout.trim());

const d = await run({ command: "node -e \"fetch('https://example.com').then(()=>{console.log('NET-OK')}).catch(e=>{console.log('NET-BLOCKED');process.exit(2)})\"", timeout_s: 15 });
check("인터넷 막힘", d.json.stdout.includes("NET-BLOCKED") && !d.json.stdout.includes("NET-OK"));

const e = await run({ command: "touch /etc/x 2>&1 || echo RO; touch /usr/local/x 2>&1 || echo RO2" });
check("바닥 파일 시스템은 읽기 전용", /RO/.test(e.json.stdout) && /RO2/.test(e.json.stdout));

const f = await run({ command: "sleep 30", timeout_s: 2 });
check("시간 제한 넘으면 강제 종료", f.json.timed_out === true && f.json.duration_ms < 15000, `${f.json.duration_ms}ms`);

const g = await run({ command: "mkdir -p out && echo '# 보고서' > out/report.md && echo done" });
check("out/ 폴더 파일을 돌려받음", g.json.files?.some((x) => x.path === "out/report.md" && /보고서/.test(x.content)));

const i = await run({ command: "node -e \"const a=[];while(true)a.push('x'.repeat(1e6))\"", timeout_s: 20 });
check("메모리 한도 넘으면 멈춤", i.json.exit_code !== 0, `exit ${i.json.exit_code}`);

const j = await run({ command: "for i in $(seq 1 300); do sleep 5 & done; wait", timeout_s: 5 });
check("프로세스 수 제한", /Resource|fork|retry|Cannot/i.test(j.json.stderr) || j.json.exit_code !== 0, (j.json.stderr || "").split("\n")[0].slice(0, 60));

check("나쁜 경로(..) 거절", (await run({ files: [{ path: "../etc/passwd", content: "x" }], command: "ls" })).status === 400);
check("절대 경로 거절", (await run({ files: [{ path: "/etc/passwd", content: "x" }], command: "ls" })).status === 400);
check("명령이 없으면 거절", (await run({ files: [] })).status === 400);

const k = await run({ command: "echo first > /work/mark.txt; cat /proc/sys/kernel/hostname" });
const l = await run({ command: "cat /proc/sys/kernel/hostname; ls /work/mark.txt 2>/dev/null || echo CLEAN" });
check("실행마다 새 컨테이너 (앞 실행의 파일이 남지 않음)", k.json.stdout.trim() !== l.json.stdout.split("\n")[0].trim() && /CLEAN/.test(l.json.stdout));
const left = await import("node:child_process").then((cp) => cp.execSync("docker ps -aq --filter label=orchestra.sandbox=1").toString().trim());
check("끝난 컨테이너는 자동으로 지워짐", left === "", left);

console.log(`\n결과: ${pass}개 통과, ${fail}개 실패`);
process.exit(fail ? 1 : 0);

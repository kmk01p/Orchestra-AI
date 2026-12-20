// 코드 실행 샌드박스 실행기 (Docker)
//
// 웹 서버가 보낸 파일과 명령을 '작업마다 새 컨테이너'에서 실행하고 결과만 돌려준 뒤 컨테이너를 지운다.
//   - 인터넷 없음(--network none), root 아님(uid 1000), 모든 권한 제거, 읽기 전용 바닥 + 작업 폴더만 메모리 디스크
//   - 메모리 512MB, CPU 1개, 프로세스 128개, 시간 제한(기본 20초, 최대 60초), 파일 크기 제한
//   - 정해진 이미지 하나만 쓴다(요청으로 이미지나 Docker 옵션을 바꿀 수 없음)
// 이 실행기만 Docker에 접근하고(웹 서버는 접근 못 함), 같은 내부망에서 비밀 토큰을 가진 요청만 받는다.
//
// 실행: SANDBOX_TOKEN=긴비밀값 node scripts/sandbox-runner.mjs
// 환경 변수: SANDBOX_TOKEN(필수), SANDBOX_PORT(4600), SANDBOX_IMAGE(orchestra-sandbox:latest),
//            SANDBOX_MAX(동시 실행 2), SANDBOX_RUNTIME(예: runsc — gVisor가 깔려 있으면 더 강한 격리)
import http from "node:http";
import { spawn, execFile } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";

const TOKEN = process.env.SANDBOX_TOKEN ?? "";
const PORT = Number(process.env.SANDBOX_PORT ?? 4600);
const IMAGE = process.env.SANDBOX_IMAGE ?? "orchestra-sandbox:latest";
const MAX = Math.max(1, Number(process.env.SANDBOX_MAX ?? 2));
const RUNTIME = process.env.SANDBOX_RUNTIME ?? "";
if (TOKEN === "") {
  // 운영 설정에서 샌드박스를 안 쓰기로 한 경우: 아무것도 열지 않고 조용히 대기 (재시작 반복 방지)
  console.log("[sandbox] SANDBOX_TOKEN 이 비어 있어 꺼 둔 상태로 대기해요.");
  setInterval(() => {}, 1 << 30);
} else if (TOKEN.length < 16) { console.error("[sandbox] SANDBOX_TOKEN 을 16자 이상으로 정해 주세요."); process.exit(1); }

const LIMIT = { files: 20, bytes: 512 * 1024, command: 2000, outFile: 100 * 1024, outFiles: 20, stream: 20_000, tar: 6 * 1024 * 1024 };

// ───────── tar 만들기 / 읽기 (ustar, 외부 패키지 없이) ─────────
function header(name, size, type) {
  const h = Buffer.alloc(512);
  let prefix = "";
  if (Buffer.byteLength(name) > 100) { const i = name.lastIndexOf("/", 154); prefix = name.slice(0, i); name = name.slice(i + 1); }
  h.write(name, 0, 100, "utf8");
  h.write(type === "5" ? "0000755\0" : "0000644\0", 100);
  h.write("0001750\0", 108); h.write("0001750\0", 116); // uid/gid 1000
  h.write(size.toString(8).padStart(11, "0") + "\0", 124);
  h.write(Math.floor(Date.now() / 1000).toString(8).padStart(11, "0") + "\0", 136);
  h.write("        ", 148);
  h.write(type, 156);
  h.write("ustar\0", 257); h.write("00", 263);
  h.write(prefix, 345, 155, "utf8");
  let sum = 0; for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
  return h;
}
function makeTar(files) {
  const parts = [], dirs = new Set();
  for (const f of files) {
    const segs = f.path.split("/");
    for (let i = 1; i < segs.length; i++) {
      const d = segs.slice(0, i).join("/") + "/";
      if (!dirs.has(d)) { dirs.add(d); parts.push(header(d, 0, "5")); }
    }
    const data = Buffer.from(f.content, "utf8");
    parts.push(header(f.path, data.length, "0"), data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024));
  return Buffer.concat(parts);
}
function readTar(buf) {
  const out = [];
  for (let off = 0; off + 512 <= buf.length;) {
    const h = buf.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break;
    const str = (a, b) => h.subarray(a, b).toString("utf8").replace(/\0.*$/s, "");
    const name = [str(345, 500), str(0, 100)].filter(Boolean).join("/").replace(/^\.\//, "");
    const size = parseInt(str(124, 136).trim() || "0", 8);
    const type = String.fromCharCode(h[156] || 48);
    off += 512;
    if (type === "0") out.push({ path: name, data: buf.subarray(off, off + size) });
    off += Math.ceil(size / 512) * 512;
  }
  return out;
}

// ───────── 컨테이너 한 번 실행 ─────────
const SCRIPT = `
mkdir -p /work/.orch && cd /work && tar -xf - 2>/work/.orch/untar.txt
timeout -s KILL "$T" sh -c "$CMD" </dev/null >/work/.orch/stdout.txt 2>/work/.orch/stderr.txt
echo $? > /work/.orch/code
head -c ${LIMIT.stream} /work/.orch/stdout.txt > /work/.orch/o; head -c ${LIMIT.stream} /work/.orch/stderr.txt > /work/.orch/e
rm -f /work/.orch/stdout.txt /work/.orch/stderr.txt
cd /work && if [ -d out ]; then tar -cf - .orch out; else tar -cf - .orch; fi`;

const docker = (args, timeout = 15000) => new Promise((res) => execFile("docker", args, { timeout }, (e, so, se) => res({ ok: !e, out: String(so).trim(), err: String(se).trim() })));

async function runOnce({ files, command, timeout_s }) {
  const T = Math.min(60, Math.max(1, Math.floor(timeout_s ?? 20)));
  const name = `orch-sbx-${randomBytes(6).toString("hex")}`;
  const args = ["run", "--rm", "-i", "--name", name, "--label", "orchestra.sandbox=1",
    "--network", "none", "--read-only", "--user", "1000:1000", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
    "--memory", "512m", "--memory-swap", "512m", "--cpus", "1", "--pids-limit", "128",
    "--ulimit", "nofile=256:256", "--ulimit", "fsize=33554432",
    "--tmpfs", "/work:rw,exec,nosuid,size=64m,mode=1777", "--tmpfs", "/tmp:rw,nosuid,size=16m,mode=1777",
    "-w", "/work", "-e", `T=${T}`, "-e", `CMD=${command}`,
    ...(RUNTIME ? ["--runtime", RUNTIME] : []), IMAGE, "sh", "-c", SCRIPT];
  const t0 = Date.now();
  const p = spawn("docker", args, { stdio: ["pipe", "pipe", "pipe"] });
  const chunks = []; let size = 0, err = "", tooBig = false;
  p.stdout.on("data", (c) => { size += c.length; if (size > LIMIT.tar) { tooBig = true; p.kill("SIGKILL"); } else chunks.push(c); });
  p.stderr.on("data", (c) => { if (err.length < 4000) err += c; });
  p.stdin.on("error", () => {});
  p.stdin.end(makeTar(Array.isArray(files) ? files : []));
  // 안쪽 timeout 이 못 멈추는 경우(컨테이너가 굳음)를 대비한 바깥쪽 강제 종료
  const guard = setTimeout(() => { docker(["kill", name]); }, (T + 20) * 1000);
  const code = await new Promise((r) => p.on("close", r));
  clearTimeout(guard);
  const duration_ms = Date.now() - t0;
  if (tooBig) { await docker(["rm", "-f", name]); return { exit_code: null, timed_out: false, duration_ms, stdout: "", stderr: "", files: [], container: name, error: "출력이 너무 커요 (6MB 초과)" }; }
  const entries = readTar(Buffer.concat(chunks));
  const get = (n) => entries.find((e) => e.path === `.orch/${n}`)?.data.toString("utf8") ?? "";
  if (!entries.length) return { exit_code: null, timed_out: false, duration_ms, stdout: "", stderr: "", files: [], container: name, error: (err || `docker 종료 코드 ${code}`).slice(0, 500) };
  const exit = parseInt(get("code").trim(), 10);
  const outFiles = entries.filter((e) => e.path.startsWith("out/")).slice(0, LIMIT.outFiles)
    .map((e) => ({ path: e.path, content: e.data.includes(0) ? "(바이너리 파일)" : e.data.subarray(0, LIMIT.outFile).toString("utf8") }));
  return {
    exit_code: Number.isNaN(exit) ? null : exit,
    timed_out: (exit === 137 || exit === 124) && duration_ms >= T * 1000 - 200,
    duration_ms, stdout: get("o"), stderr: get("e"), files: outFiles, container: name,
  };
}

// ───────── 요청 검사 ─────────
function validate(b) {
  if (!b || typeof b.command !== "string" || !b.command.trim()) return "실행할 명령(command)이 없어요.";
  if (b.command.length > LIMIT.command) return "명령이 너무 길어요.";
  const files = Array.isArray(b.files) ? b.files : [];
  if (files.length > LIMIT.files) return `파일은 ${LIMIT.files}개까지예요.`;
  let total = 0;
  for (const f of files) {
    if (typeof f?.path !== "string" || typeof f?.content !== "string") return "파일 형식이 틀렸어요.";
    if (!/^[\w.\-/]{1,200}$/.test(f.path) || f.path.startsWith("/") || f.path.split("/").some((s) => s === ".." || s === "") || f.path.startsWith(".orch")) return `쓸 수 없는 파일 경로예요: ${f.path}`;
    total += Buffer.byteLength(f.content);
  }
  if (total > LIMIT.bytes) return "파일이 너무 커요 (합계 512KB).";
  return null;
}

let running = 0;
const waiting = [];
async function slot() {
  if (running < MAX) { running++; return; }
  if (waiting.length >= 20) throw Object.assign(new Error("샌드박스가 바빠요. 잠시 뒤 다시 시도해 주세요."), { status: 503 });
  await new Promise((r) => waiting.push(r));
  running++;
}
const release = () => { running--; waiting.shift()?.(); };

function authed(req) {
  const got = Buffer.from((req.headers.authorization ?? "").replace(/^Bearer /, ""));
  const want = Buffer.from(TOKEN);
  return got.length === want.length && timingSafeEqual(got, want);
}
const send = (res, status, obj) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };

const server = http.createServer(async (req, res) => {
  try {
    if (!authed(req)) return send(res, 401, { error: "토큰이 맞지 않아요." });
    if (req.method === "GET" && req.url === "/health") {
      const v = await docker(["version", "--format", "{{.Server.Version}}"]);
      const img = await docker(["image", "inspect", IMAGE, "--format", "{{.Id}}"]);
      return send(res, v.ok && img.ok ? 200 : 503, { ok: v.ok && img.ok, docker: v.out || v.err, image: IMAGE, image_ready: img.ok, running, max: MAX, runtime: RUNTIME || "runc" });
    }
    if (req.method !== "POST" || req.url !== "/run") return send(res, 404, { error: "없는 기능이에요." });
    let raw = "";
    for await (const c of req) { raw += c; if (raw.length > LIMIT.bytes * 2 + 10_000) return send(res, 413, { error: "요청이 너무 커요." }); }
    let b; try { b = JSON.parse(raw); } catch { return send(res, 400, { error: "JSON 형식이 틀렸어요." }); }
    const bad = validate(b);
    if (bad) return send(res, 400, { error: bad });
    await slot();
    try {
      const r = await runOnce(b);
      console.log(new Date().toISOString(), r.container, `exit=${r.exit_code}`, `${r.duration_ms}ms`, r.timed_out ? "TIMEOUT" : "", r.error ?? "");
      return send(res, 200, r);
    } finally { release(); }
  } catch (e) {
    return send(res, e.status ?? 500, { error: String(e.message ?? e) });
  }
});
if (TOKEN) server.listen(PORT, async () => {
  // 지난번에 꺼지면서 남은 샌드박스 컨테이너 정리
  const left = await docker(["ps", "-aq", "--filter", "label=orchestra.sandbox=1"]);
  if (left.out) await docker(["rm", "-f", ...left.out.split(/\s+/)]);
  console.log(`[sandbox] 실행기 준비 (port ${PORT}, image ${IMAGE}, 동시 ${MAX}${RUNTIME ? `, runtime ${RUNTIME}` : ""})`);
});

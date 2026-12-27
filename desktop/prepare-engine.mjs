// 내 컴퓨터에서 AI를 돌리는 엔진 묶음 만들기: 컴퓨터 종류마다 그에 맞는 파일만 받아 desktop/build/engine-<종류>-<칩> 에 둔다
// 쓰는 법: node prepare-engine.mjs darwin-arm64 darwin-x64 win32-x64  (비우면 지금 컴퓨터)
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), src = join(here, "engine");
// 엔진은 Electron 이 아니라 진짜 Node 로 돌린다. Electron 안에서는 한 번에 2GB 넘게 메모리를 잡으면 프로그램이 멈춰서 큰 모델을 못 연다
const NODE = "v26.15.1", SUMS = {
  "darwin-arm64": "61736b6519adcc3142aba5a7cffe0763cd750f96b58a27ea4c95f109d9fe6515", "darwin-x64": "e03baed9ebdf74d98987bff133984d3546458ace517fe6669c6e995ff0c61a32",
  "win32-x64": "b1ace379282a421fdd144e7b4b6870bec23daba268f8919e3405b307d7c5500e", "linux-x64": "1866b4e5a0116e006cdffd40c32980429760613406df18fa5e8900efd0a662cd",
};
async function nodeProgram(t, to) {
  const win = t.startsWith("win32"), name = `node-${NODE}-${t}`, url = `https://nodejs.org/dist/${NODE}/${win ? "win-x64/node.exe" : `${name}.tar.gz`}`;
  const cache = join(here, "build", win ? `${name}.exe` : `${name}.tar.gz`), sum = (b) => createHash("sha256").update(b).digest("hex");
  if (!SUMS[t]) throw new Error(`No Node build pinned for ${t}`);
  if (!existsSync(cache) || sum(readFileSync(cache)) !== SUMS[t]) {
    const b = Buffer.from(await (await fetch(url)).arrayBuffer());
    if (sum(b) !== SUMS[t]) throw new Error(`Checksum mismatch: ${url}`);
    writeFileSync(cache, b);
  }
  if (win) return cpSync(cache, join(to, "node.exe"));
  execFileSync("tar", ["-xzf", cache, "-C", to, `${name}/bin/node`]);
  renameSync(join(to, name, "bin", "node"), join(to, "node"));
  rmSync(join(to, name), { recursive: true }); chmodSync(join(to, "node"), 0o755);
}
const all = process.argv.slice(2);
for (const t of all.length ? all : [`${process.platform}-${process.arch}`]) {
  const [os, cpu] = t.split("-"), to = join(here, "build", `engine-${t}`);
  rmSync(to, { recursive: true, force: true }); mkdirSync(to, { recursive: true });
  for (const f of ["package.json", "package-lock.json", "engine.mjs", "ears.cjs", "NODE-LICENSE"]) cpSync(join(src, f), join(to, f));
  await nodeProgram(t, to);
  // 리눅스: Node 가 쓰는 libatomic 이 없는 컴퓨터가 많아서 함께 넣는다 (local-ai.cjs 가 이 폴더를 알려 준다)
  if (os === "linux") {
    const lib = ["/usr/lib/x86_64-linux-gnu", "/usr/lib64", "/usr/lib"].map((d) => join(d, "libatomic.so.1")).find((f) => existsSync(f));
    if (process.platform !== "linux" || !lib) throw new Error("Build the Linux app on Linux with libatomic installed (Ubuntu: apt install libatomic1).");
    mkdirSync(join(to, "lib")); copyFileSync(lib, join(to, "lib", "libatomic.so.1"));
  }
  // 설치 때 딸려 오는 프로그램은 실행하지 않는다 (--ignore-scripts). 판 번호와 지문은 package-lock.json 에 고정
  execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", ["ci", "--ignore-scripts", "--omit=dev", "--omit=peer", "--no-audit", "--no-fund", `--os=${os}`, `--cpu=${cpu}`], { cwd: to, stdio: "inherit", shell: process.platform === "win32" });
  const bin = join(to, "node_modules", "@node-llama-cpp");
  // 엔비디아 전용 묶음은 너무 커서 뺀다 (엔비디아도 vulkan 으로 돈다). 소스 묶음도 쓰지 않는다
  for (const f of readdirSync(bin)) if (/cuda/.test(f) || !f.startsWith(`${{ darwin: "mac", win32: "win" }[os] ?? os}-${cpu}`)) rmSync(join(bin, f), { recursive: true, force: true });
  rmSync(join(to, "node_modules", "node-llama-cpp", "llama", "gitRelease.bundle"), { force: true });
  // 소스에서 새로 만들 때만 쓰는 도구도 뺀다
  for (const m of ["cmake-js", "tar"]) rmSync(join(to, "node_modules", m), { recursive: true, force: true });
  // 말 알아듣기(whisper): 만드는 데만 쓰는 소스와 그래픽카드 전용 묶음은 빼고, 이 컴퓨터용 하나만 남긴다
  const ear = join(to, "node_modules", "@fugood");
  for (const f of readdirSync(ear)) if (f !== "whisper.node" && f !== `node-whisper-${os}-${cpu}`) rmSync(join(ear, f), { recursive: true, force: true });
  for (const f of ["src", "scripts", "CMakeLists.txt"]) rmSync(join(ear, "whisper.node", f), { recursive: true, force: true });
  if (!existsSync(join(ear, `node-whisper-${os}-${cpu}`))) throw new Error(`No speech engine for ${t}`);
  rmSync(join(to, "node_modules", ".bin"), { recursive: true, force: true });
  rmSync(join(to, "package-lock.json"), { force: true });
  if (!readdirSync(bin).length || !existsSync(join(to, "node_modules", "node-llama-cpp", "dist", "index.js"))) throw new Error(`No engine for ${t}`);
  console.log(`desktop/build/engine-${t} ready (${readdirSync(bin).join(", ")})`);
}

// 포장 마무리: 빠진 파일 확인 + 맥 서명
// 맥 앱에 "임시 서명"을 붙인다. 애플 개발자 등록(유료) 없이도 앱이 "손상됨"으로 막히지 않게 하는 최소한의 서명이다.
// 맥에서 만들 때는 codesign, 리눅스에서 만들 때는 rcodesign(RCODESIGN=경로)을 쓴다.
const { execFileSync } = require("node:child_process");
const { existsSync } = require("node:fs");
const { join } = require("node:path");
exports.default = async (ctx) => {
  // 서버 묶음이 빠진 채로 포장되면 앱이 켜지지 않으므로 여기서 멈춘다
  const res = ctx.electronPlatformName === "darwin" ? join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`, "Contents", "Resources") : join(ctx.appOutDir, "resources");
  for (const f of ["server.js", ".next/static", "node_modules/next", "node_modules/@electric-sql/pglite", "db/migrations"])
    if (!existsSync(join(res, "server", f))) throw new Error(`Missing from the package: server/${f}`);
  // 내 컴퓨터 AI 엔진: 이 컴퓨터 종류에 맞는 것이 들어갔는지
  const bins = join(res, "engine", "node_modules", "@node-llama-cpp"), want = ctx.electronPlatformName === "darwin" ? (ctx.arch === 3 ? "mac-arm64-metal" : "mac-x64") : ctx.electronPlatformName === "linux" ? "linux-x64" : "win-x64";
  for (const f of [join(res, "engine", ctx.electronPlatformName === "win32" ? "node.exe" : "node"), join(res, "engine", "engine.mjs"), join(bins, want), join(res, "engine", "node_modules", "node-llama-cpp", "dist", "index.js")])
    if (!existsSync(f)) throw new Error(`Missing from the package: ${f}`);
  if (ctx.electronPlatformName === "linux" && !existsSync(join(res, "engine", "lib", "libatomic.so.1"))) throw new Error("Missing from the package: engine/lib/libatomic.so.1");
  if (ctx.electronPlatformName !== "darwin") return;
  const app = join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`);
  if (process.platform === "darwin") execFileSync("codesign", ["--force", "--deep", "--sign", "-", app], { stdio: "inherit" });
  else if (process.env.RCODESIGN) execFileSync(process.env.RCODESIGN, ["sign", app], { stdio: "ignore" });
  else throw new Error("Set RCODESIGN to the rcodesign program to build the Mac app outside macOS.");
};

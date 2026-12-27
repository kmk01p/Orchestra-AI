// 오케스트라 실행파일 (맥·윈도우)
// 앱을 켜면: 내 컴퓨터 안에서만 도는 서버(화면 + 일하는 엔진 + 내장 DB)를 켜고, 창에 띄운다. 로그인도 도커도 필요 없다.
const { app, BrowserWindow, Menu, dialog, shell, utilityProcess, session, systemPreferences } = require("electron");
const { randomBytes } = require("node:crypto");
const { existsSync, mkdirSync, readFileSync, writeFileSync, createWriteStream } = require("node:fs");
const { join } = require("node:path");
const net = require("node:net");
const look = require("./look.cjs");
const localAI = require("./local-ai.cjs");

// 자료는 늘 같은 곳에: 맥 ~/Library/Application Support/Orchestra, 윈도우 %APPDATA%\Orchestra
app.setName("Orchestra");
if (process.env.ORCH_DESKTOP_DIR) app.setPath("userData", process.env.ORCH_DESKTOP_DIR);
const home = app.getPath("userData"), dataDir = join(home, "data");
const serverDir = app.isPackaged ? join(process.resourcesPath, "server") : join(__dirname, "build", "server");

let win = null, server = null, local = null, port = 0, quitting = false, stopped = false;

/** 창을 두 번 열면 DB를 동시에 건드리게 되므로 하나만 켠다 */
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.whenReady().then(start).catch(fail);
}

/** 연결한 AI 키를 잠그는 비밀값: 처음 켤 때 한 번 만들어 이 컴퓨터에만 둔다 */
function secret() {
  const f = join(dataDir, "secret.key");
  if (!existsSync(f)) writeFileSync(f, randomBytes(32).toString("hex"), { mode: 0o600 });
  return readFileSync(f, "utf8").trim();
}

/** 늘 같은 번호(3210)를 먼저 써 본다. 화면 설정(언어 등)이 주소마다 따로 저장되기 때문. 다른 앱이 쓰고 있으면 다음 번호 */
function freePort(first) {
  const tryOne = (p) => new Promise((ok) => { const s = net.createServer(); s.once("error", () => ok(false)); s.listen(p, "127.0.0.1", () => s.close(() => ok(true))); });
  return (async () => { for (let p = first; p < first + 20; p++) if (await tryOne(p)) return p; throw new Error("No free port"); })();
}

async function start() {
  mkdirSync(dataDir, { recursive: true });
  menu();
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 380, minHeight: 560, title: "Orchestra", backgroundColor: "#f4f5f7", show: true,
    icon: process.platform === "linux" ? join(__dirname, "icon.png") : undefined,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.on("closed", () => { win = null; });
  await win.loadFile(join(__dirname, "loading.html"));
  port = await freePort(Number(process.env.ORCH_PORT) || 3210);
  await runServer();
  if (!win) return;
  guard(win.webContents);
  await win.loadURL(`http://localhost:${port}/`);
}

async function runServer() {
  const log = createWriteStream(join(home, "server.log"), { flags: "w" });
  server = utilityProcess.fork(join(serverDir, "server.js"), [], {
    cwd: serverDir, serviceName: "Orchestra server", stdio: "pipe",
    env: { ...process.env, NODE_ENV: "production", HOSTNAME: "127.0.0.1", PORT: String(port), AUTH_MODE: "local", ORCH_DATA_DIR: dataDir,
      ORCH_MIGRATIONS_DIR: join(serverDir, "db", "migrations"), APP_SECRET: secret(), APP_URL: `http://localhost:${port}`, ORCH_CAN_LOOK: "1", ORCH_LOCAL_AI: "1", NEXT_TELEMETRY_DISABLED: "1" },
  });
  server.stdout?.pipe(log); server.stderr?.pipe(log);
  // 팀원이 참고 사이트를 구경해 달라고 하면 보이지 않는 창으로 열어 재 준다 (src/lib/look.ts)
  const mine = server;
  local ??= localAI({ home, tell: (x) => server?.postMessage(x) });
  server.on("message", (m) => {
    if (m && typeof m === "object" && local.message(m, (x) => { if (server === mine) mine.postMessage(x); })) return;
    if (!m || typeof m.look !== "string" || !/^https?:\/\//.test(m.look)) return;
    const back = (x) => { if (server === mine) mine.postMessage({ looked: m.id, ...x }); };
    look(m.look).then((data) => back({ data }), (e) => back({ error: String(e.message).slice(0, 200) }));
  });
  let exited = null;
  server.on("exit", (code) => { exited = code; server = null; stopped = true; if (!quitting) fail(new Error(`The Orchestra server stopped (${code}).`)); });
  for (const end = Date.now() + 90_000; Date.now() < end;) {
    if (exited !== null) throw new Error("The Orchestra server could not start.");
    const ok = await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.ok).catch(() => false);
    if (ok) return;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("The Orchestra server took too long to start.");
}

/** 우리 앱 밖의 주소는 창 안에서 열지 않고 평소 쓰는 브라우저로 보낸다 */
function guard(web) {
  const inside = (u) => { try { return new URL(u).origin === `http://localhost:${port}`; } catch { return false; } };
  const outside = (u) => { if (/^(https?|mailto):/i.test(u)) shell.openExternal(u); };
  web.setWindowOpenHandler(({ url }) => { if (url === "about:blank" || inside(url)) return { action: "allow" }; outside(url); return { action: "deny" }; });
  web.on("will-navigate", (e, url) => { if (!inside(url)) { e.preventDefault(); outside(url); } });
  // 마이크와 카메라(팀원과 통화)만 허락한다. 맥에서는 시스템에도 물어본다
  session.defaultSession.setPermissionRequestHandler(async (wc, p, cb, d) => {
    if (!inside(wc.getURL()) || !["media", "clipboard-sanitized-write", "fullscreen"].includes(p)) return cb(false);
    if (p !== "media" || process.platform !== "darwin") return cb(true);
    const ok = await Promise.all((d.mediaTypes ?? []).map((t) => systemPreferences.askForMediaAccess(t === "video" ? "camera" : "microphone").catch(() => false)));
    cb(ok.every(Boolean));
  });
}

function menu() {
  const mac = process.platform === "darwin";
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ role: "appMenu" }] : []),
    { label: "File", submenu: [
      { label: "Projects", accelerator: "CmdOrCtrl+Shift+P", click: () => port && win?.loadURL(`http://localhost:${port}/`) },
      { label: "Open Data Folder", click: () => shell.openPath(home) },
      { type: "separator" }, { role: mac ? "close" : "quit" }] },
    { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" },
  ]));
}

function fail(e) {
  if (quitting) return;
  quitting = true;
  console.error(e);
  dialog.showErrorBox("Orchestra could not start", `${e.message}\n\nDetails: ${join(home, "server.log")}`);
  app.exit(1);
}

// 맥에서는 창을 닫아도 팀이 계속 일한다 (독의 아이콘을 누르면 다시 열림). 윈도우는 창을 닫으면 끝난다
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("activate", async () => {
  if (win || !port || !server) return;
  win = new BrowserWindow({ width: 1320, height: 860, minWidth: 380, minHeight: 560, title: "Orchestra", backgroundColor: "#f4f5f7", webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.on("closed", () => { win = null; });
  guard(win.webContents);
  win.loadURL(`http://localhost:${port}/`);
});
// 끌 때: 서버에 신호를 보내 DB를 안전하게 닫고 나서 끝낸다 (최대 5초)
app.on("before-quit", (e) => {
  quitting = true;
  local?.close();
  if (!server || stopped) return;
  e.preventDefault();
  stopped = true;
  const done = () => app.exit(0);
  server.once("exit", done);
  server.postMessage("close");
  setTimeout(() => { server?.kill(); setTimeout(done, 500); }, 5000);
});

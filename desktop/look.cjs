// 참고 사이트 구경하기: 보이지 않는 창으로 바깥 사이트를 진짜로 열어 색·글꼴·배치를 재 온다.
// - 앱 화면·쿠키와 완전히 떨어진 임시 저장 칸을 쓰고, 끝나면 지운다. 아무것도 누르거나 보내지 않는다.
// - 내 컴퓨터·집 안 주소로 가는 요청은 막는다 (바깥 사이트가 우리 앱을 건드리지 못하게)
const { BrowserWindow, session } = require("electron");
const { isIP } = require("node:net");
const MEASURE = require("./measure.cjs");

const local = () => process.env.ORCH_LOOK_LOCAL === "1"; // 검사용
function privateIp(ip) {
  const a = ip.toLowerCase().replace(/^\[|\]$/g, ""), m = a.match(/^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) { const x = +m[1], y = +m[2]; return x === 0 || x === 10 || x === 127 || x >= 224 || (x === 100 && y >= 64 && y <= 127) || (x === 169 && y === 254) || (x === 172 && y >= 16 && y <= 31) || (x === 192 && (y === 168 || y === 0)) || (x === 198 && (y === 18 || y === 19)); }
  return a === "::" || a === "::1" || /^f[cd]/.test(a) || /^fe[89ab]/.test(a) || a.startsWith("::ffff:");
}

let n = 0;
async function look(url) {
  const ses = session.fromPartition(`look-${++n}`, { cache: false }); // persist: 가 없으면 메모리에만 남는다
  const known = new Map();
  const blocked = async (u) => {
    let h; try { const x = new URL(u); if (/^(data|blob|about):$/.test(x.protocol)) return false; if (!/^(https?|wss?):$/.test(x.protocol)) return true; h = x.hostname.replace(/^\[|\]$/g, ""); } catch { return true; }
    if (local()) return false;
    if (isIP(h)) return privateIp(h);
    if (/^localhost$|\.localhost$|\.local$|\.internal$/i.test(h)) return true;
    if (!known.has(h)) known.set(h, ses.resolveHost(h).then((r) => r.endpoints.some((e) => privateIp(e.address)), () => false));
    return known.get(h);
  };
  ses.webRequest.onBeforeRequest((d, cb) => { if (d.resourceType === "media") return cb({ cancel: true }); blocked(d.url).then((b) => cb({ cancel: b }), () => cb({ cancel: true })); });
  ses.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  ses.on("will-download", (e) => e.preventDefault());
  const win = new BrowserWindow({ show: false, width: 1440, height: 900, webPreferences: { session: ses, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } });
  const web = win.webContents;
  web.setAudioMuted(true);
  web.setWindowOpenHandler(() => ({ action: "deny" }));
  web.on("will-prevent-unload", (e) => e.preventDefault());
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const open = async (u) => {
    let status = 0; const seen = (_e, _u, code) => { status = code; };
    web.on("did-navigate", seen);
    // 광고·분석 스크립트가 끝나지 않는 사이트가 많아서, 다 불러오지 못해도 12초면 그때까지 보인 화면을 잰다
    await Promise.race([web.loadURL(u).catch((e) => { if (!/ERR_ABORTED/.test(e.message)) throw e; }), wait(12000)]);
    if (status >= 400) throw new Error(`HTTP ${status}`);
    await wait(1500);
    const measure = () => Promise.race([web.executeJavaScriptInIsolatedWorld(999, [{ code: `(${MEASURE})()` }]), wait(12000).then(() => { throw new Error("timeout"); })]);
    // 나라별 페이지로 한 번 더 넘어가는 사이트가 있다: 재는 중에 바뀌면 새 페이지에서 다시 잰다
    try { return await measure(); } catch (e) { if (/timeout/.test(e.message)) throw e; await wait(4000); if (status >= 400) throw new Error(`HTTP ${status}`); return measure(); }
  };
  try {
    const home = await open(url);
    let list = null;
    // 상품 카드는 목록 페이지에서 가장 잘 보인다
    if (home && !home.blocked && home.list && !(home.cards && home.cards.price)) list = await open(home.list).catch(() => null);
    return { home, list: list && !list.blocked ? list : null };
  } finally {
    if (!win.isDestroyed()) win.destroy();
    ses.clearStorageData().catch(() => {});
  }
}

/** 한 번에 둘까지만 연다 */
let running = 0; const line = [];
module.exports = (url) => new Promise((ok, no) => {
  const go = () => { running++; look(url).then(ok, no).finally(() => { running--; line.shift()?.(); }); };
  running < 2 ? go() : line.push(go);
});

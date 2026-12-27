// 내 컴퓨터에서 도는 AI 담당 (앱 쪽): 사양 살펴보기 → 모델 받기(멈춤·이어받기·지문 확인) → 켜고 끄기 → 일 순서 정하기
// 모델을 실제로 돌리는 일은 따로 띄운 프로그램(engine/engine.mjs)이 한다.
const { app, net, powerSaveBlocker } = require("electron");
const { spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, statfsSync, writeFileSync, promises: fsp } = require("node:fs");
const os = require("node:os");
const { join } = require("node:path");
const { MODELS, urlOf, contextOf, recommend, nameOf, GB } = require("./local-models.cjs");
const makeEars = require("./ears.cjs");

const IDLE = 10 * 60_000; // 이만큼 쓰지 않으면 메모리를 돌려준다
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = function localAI({ home, tell }) {
  const dir = join(home, "models"), file = join(home, "local-ai.json");
  mkdirSync(dir, { recursive: true });
  const engineFile = join(app.isPackaged ? join(process.resourcesPath, "engine") : join(__dirname, "build", `engine-${process.platform}-${process.arch}`), "engine.mjs");
  const node = join(engineFile, "..", process.platform === "win32" ? "node.exe" : "node");
  let kept = { model: null, want: null, paused: false, enabled: true, speed: null };
  try { kept = { ...kept, ...JSON.parse(readFileSync(file, "utf8")) }; } catch { /* 처음 */ }
  const save = () => { writeFileSync(`${file}.new`, JSON.stringify(kept)); renameSync(`${file}.new`, file); };
  const byId = (id) => MODELS.find((m) => m.id === id);
  const full = (m) => join(dir, m.file), part = (m) => `${full(m)}.part`;
  const sizeOf = (p) => { try { return statSync(p).size; } catch { return 0; } };
  if (kept.model && (!byId(kept.model) || sizeOf(full(byId(kept.model))) !== byId(kept.model).size)) { kept.model = null; save(); }

  // ───────── 지금 상태 (화면에 보여 줄 것) ─────────
  // phase: idle · downloading · checking(파일 확인) · trying(시험 삼아 돌려 보기) · paused
  let phase = "idle", error = null, got = 0, rate = 0, sent = 0, timer = null;
  const state = () => {
    const w = kept.want && byId(kept.want), m = kept.model && byId(kept.model);
    return { phase, error, enabled: kept.enabled, speed: kept.speed, awake: !!engine?.ready, context: m ? contextOf(os.totalmem()) : 0,
      model: m ? { id: m.id, name: nameOf(m), size: m.size } : null, want: w ? { id: w.id, name: nameOf(w), size: w.size, got, rate } : null };
  };
  /** 서버에 바뀐 상태를 알린다 (받는 동안은 0.5초에 한 번만) */
  const push = (now = true) => {
    if (now || Date.now() - sent > 500) { clearTimeout(timer); timer = null; sent = Date.now(); tell({ localState: state() }); }
    else timer ??= setTimeout(() => { timer = null; push(); }, 500);
  };

  // ───────── 사양 ─────────
  let gfx = null;
  async function specs() {
    gfx ??= probe().catch(() => { gfx = null; return { gpu: null, vram: 0, shared: false, names: [] }; });
    const g = await gfx, fsinfo = statfsSync(dir);
    const spec = { ram: os.totalmem(), cores: os.cpus().length, disk: Number(fsinfo.bavail) * Number(fsinfo.bsize), chip: (os.cpus()[0]?.model ?? "").trim(), os: process.platform, arch: process.arch, gpu: g.gpu || null, vram: g.vram, shared: g.shared, gpuName: g.names[0] ?? null };
    // 받다 만 파일은 이미 자리를 차지하고 있다
    return { spec, ...recommend(spec, MODELS.reduce((n, m) => n + sizeOf(part(m)), 0)) };
  }
  async function probe() {
    if (engine) return engine.ask({ job: "probe" }, 20_000);
    const e = launch();
    try { return await e.ask({ job: "probe" }, 20_000); } finally { if (engine !== e) e.kill(); }
  }

  // ───────── 받기 ─────────
  let run = null; // 지금 받는 일 { stop }
  let ended = Promise.resolve();
  function download(id) {
    const m = byId(id);
    if (!m) throw new Error("unknown");
    if (run) { if (kept.want === id && !run.signal.aborted) return; run.abort(); }
    const mine = (run = new AbortController());
    // 앞의 받기가 완전히 멈춘 뒤에 시작한다 (한 파일에 두 곳이 쓰지 않게)
    ended = ended.then(() => (mine.signal.aborted ? undefined : work(m, mine))).catch((e) => console.error("local AI:", e));
  }
  async function work(m, mine) {
    const id = m.id;
    // 다른 모델을 받다 말았으면 그 조각은 지운다
    for (const o of MODELS) if (o !== m) rmSync(part(o), { force: true });
    kept.want = id; kept.paused = false; save();
    error = null; got = sizeOf(part(m)); rate = 0; phase = "downloading"; push();
    const awake = powerSaveBlocker.start("prevent-app-suspension"); // 받는 동안 컴퓨터가 잠들지 않게
    try {
      if (statDisk() < m.size - got + 1 * GB) throw Object.assign(new Error("disk"), { why: "disk" });
      await fetchAll(m, mine.signal);
      phase = "checking"; push();
      if ((await fingerprint(part(m), mine.signal)) !== m.sha256) { rmSync(part(m), { force: true }); throw Object.assign(new Error("broken"), { why: "broken" }); }
      if (mine.signal.aborted) return;
      stopEngine();
      renameSync(part(m), full(m));
      phase = "trying"; push();
      const old = kept.model;
      const speed = await tryOut(m);
      kept = { ...kept, model: id, want: null, enabled: true, speed }; save();
      if (old && old !== id) rmSync(full(byId(old)), { force: true }); // 새것이 잘 도는 것을 본 뒤에 옛것을 지운다
      phase = "idle";
    } catch (e) {
      if (mine.signal.aborted) return; // 사용자가 멈춤·취소
      console.error("local AI:", e);
      if (phase === "trying") { stopEngine(); rmSync(full(m), { force: true }); if (kept.model === id) kept.model = null; kept.want = null; error = "engine"; phase = "idle"; }
      else { error = e.code === "ENOSPC" ? "disk" : e.why ?? "net"; kept.paused = true; phase = "paused"; }
      save();
    } finally {
      powerSaveBlocker.stop(awake);
      if (run === mine) { run = null; push(); }
    }
  }
  const statDisk = () => { const s = statfsSync(dir); return Number(s.bavail) * Number(s.bsize); };
  async function fetchAll(m, signal) {
    let fails = 0;
    while (got < m.size) {
      const from = got;
      try { await fetchSome(m, signal); }
      catch (e) {
        if (signal.aborted || e.code === "ENOSPC" || e.why) throw e;
        fails = got > from ? 1 : fails + 1; // 조금이라도 받았으면 다시 세기
        if (fails > 6) throw e;
        await sleep(Math.min(20_000, 1000 * 2 ** fails));
        if (signal.aborted) throw e;
      }
    }
  }
  /** 받다 만 곳부터 이어서 받는다 */
  async function fetchSome(m, signal) {
    const stuck = new AbortController();
    let quiet = setTimeout(() => stuck.abort(), 45_000);
    const both = AbortSignal.any([signal, stuck.signal]);
    const out = await fsp.open(part(m), "a");
    try {
      const r = await net.fetch(urlOf(m, process.env.ORCH_MODELS_BASE || undefined), { headers: got ? { range: `bytes=${got}-` } : {}, signal: both, cache: "no-store" });
      if (got && r.status !== 206) { await r.body?.cancel(); await out.truncate(0); got = 0; throw new Error(`no resume ${r.status}`); }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      let t = Date.now(), n = 0;
      for await (const b of r.body) {
        if (both.aborted) throw new Error("stopped");
        clearTimeout(quiet); quiet = setTimeout(() => stuck.abort(), 45_000);
        if (got + b.length > m.size) { await out.truncate(0); got = 0; throw Object.assign(new Error("size"), { why: "broken" }); }
        await out.write(b); got += b.length; n += b.length;
        const dt = Date.now() - t;
        if (dt > 1000) { rate = Math.round(rate ? rate * 0.7 + (n / dt) * 300 : (n / dt) * 1000); t = Date.now(); n = 0; }
        push(false);
      }
    } finally { clearTimeout(quiet); await out.close(); }
  }
  async function fingerprint(p, signal) {
    const h = createHash("sha256");
    for await (const b of createReadStream(p, { highWaterMark: 4 << 20 })) { if (signal.aborted) return ""; h.update(b); }
    return h.digest("hex");
  }
  async function tryOut(m) {
    await wake(m);
    const r = await queue({ messages: [{ role: "user", content: "꽃집을 소개하는 글을 다섯 문장으로 써 주세요." }], maxTokens: 160 }, true, m);
    if (!r.text.trim()) throw new Error("empty answer");
    return r.speed ? Math.round(r.speed * 10) / 10 : null;
  }

  // ───────── 돌리기 ─────────
  let engine = null, idle = null;
  function launch(program = "engine.mjs") {
    if (!existsSync(engineFile) || !existsSync(node)) throw new Error("The local AI engine is missing from this app.");
    const env = { ...process.env }; delete env.NODE_OPTIONS;
    if (process.platform === "linux") env.LD_LIBRARY_PATH = [join(engineFile, "..", "lib"), env.LD_LIBRARY_PATH].filter(Boolean).join(":");
    // 쪽지는 글자(JSON)로만: Electron과 Node의 V8 판이 달라 "advanced" 방식은 서로 읽지 못한다. 소리는 base64로 보낸다
    const p = spawn(node, [join(engineFile, "..", program)], { env, stdio: ["ignore", "pipe", "pipe", "ipc"], windowsHide: true });
    const wait = new Map(); let n = 0, dead = false;
    p.stdout?.on("data", (d) => process.stdout.write(d)); p.stderr?.on("data", (d) => process.stderr.write(d));
    const e = {
      ready: null,
      ask: (msg, ms, signal) => new Promise((ok, no) => {
        if (dead) return no(new Error("engine stopped"));
        const id = ++n, t = ms ? setTimeout(() => { wait.delete(id); no(new Error("engine timeout")); }, ms) : null;
        const end = (f) => (v) => { clearTimeout(t); wait.delete(id); f(v); };
        wait.set(id, { ok: end(ok), no: end(no) });
        p.send({ ...msg, id });
        signal?.addEventListener("abort", () => { if (!dead) p.send({ stop: id }); }, { once: true });
      }),
      dead: () => dead,
      kill: () => { dead = true; p.kill(); },
    };
    p.on("message", (r) => { const w = wait.get(r.id); if (w) (r.error ? w.no(new Error(r.error)) : w.ok(r.data)); });
    p.on("error", (err) => { console.error("local AI:", err); p.emit("exit"); });
    p.on("exit", () => { if (dead && !wait.size && engine !== e) return; dead = true; for (const w of [...wait.values()]) w.no(new Error("engine stopped")); if (engine === e) { engine = null; push(); } });
    return e;
  }
  function stopEngine() { clearTimeout(idle); const e = engine; engine = null; e?.kill(); }
  async function wake(m) {
    if (!engine) {
      const e = (engine = launch());
      e.model = m.id;
      e.loading = e.ask({ job: "load", path: full(m), context: contextOf(os.totalmem()) }, 180_000).then((r) => { e.ready = r; push(); }, (err) => { if (engine === e) stopEngine(); throw err; });
    }
    await engine.loading;
  }
  // 한 번에 하나씩: 사용자가 기다리는 대화가 팀원의 긴 일보다 먼저
  const line = []; let busy = false;
  function queue(job, urgent, m) {
    return new Promise((ok, no) => {
      const x = { job, ok, no, m, urgent }, at = urgent ? line.findIndex((y) => !y.urgent) : -1;
      if (at < 0) line.push(x); else line.splice(at, 0, x);
      next();
    });
  }
  async function next() {
    if (busy || !line.length) return;
    busy = true; clearTimeout(idle);
    const { job, ok, no, m } = line.shift();
    try {
      if (job.signal?.aborted) throw new Error("aborted");
      const target = m ?? byId(kept.model);
      if (!target || (!m && !kept.enabled)) throw new Error("no model");
      await wake(target);
      const { signal, ...rest } = job;
      ok(await engine.ask({ job: "chat", ...rest }, 0, signal));
    } catch (e) { no(e); }
    busy = false;
    if (line.length) next(); else idle = setTimeout(() => { stopEngine(); push(); }, IDLE);
  }

  // ───────── 서버가 부탁하는 일 ─────────
  const chats = new Map(), ears = makeEars({ home, launch });
  const ops = {
    ...ears.ops,
    state: async () => state(),
    specs,
    start: async ({ model }) => { if (kept.model === model) return state(); download(model); await sleep(100); return state(); },
    pause: async () => { if (phase !== "downloading" || !run) return state(); run.abort(); await ended; kept.paused = true; save(); phase = "paused"; rate = 0; push(); return state(); },
    cancel: async () => { if (phase === "trying") return state(); run?.abort(); await ended; for (const m of MODELS) rmSync(part(m), { force: true }); kept.want = null; kept.paused = false; save(); phase = "idle"; error = null; got = 0; push(); return state(); },
    remove: async () => { if (run) return state(); stopEngine(); for (const f of readdirSync(dir)) if (MODELS.some((m) => m.file === f)) rmSync(join(dir, f), { force: true }); kept.model = null; kept.speed = null; save(); push(); return state(); },
    enable: async ({ on }) => { kept.enabled = !!on; save(); if (!on) stopEngine(); push(); return state(); },
    chat: async ({ messages, maxTokens, schema, urgent }, key) => {
      const c = new AbortController(); chats.set(key, c);
      try { const r = await queue({ messages, maxTokens, schema, signal: c.signal }, urgent); if (r.speed && r.speed !== kept.speed) kept.speed = Math.round((kept.speed ? kept.speed * 0.8 + r.speed * 0.2 : r.speed) * 10) / 10; return r; }
      finally { chats.delete(key); }
    },
  };
  // 켤 때: 받던 중에 앱을 껐으면 이어서 받는다. 사용자가 멈춘 것은 멈춘 채로 둔다
  if (kept.want && byId(kept.want)) {
    if (kept.paused) { phase = "paused"; got = sizeOf(part(byId(kept.want))); }
    else setTimeout(() => { if (kept.want && !run) download(kept.want); }, 3000);
  }
  return {
    push,
    /** 서버에서 온 쪽지. 우리 것이면 true */
    message(m, reply) {
      if (m.localStop) { chats.get(m.localStop)?.abort(); return true; }
      if (!m.local) return false;
      const op = Object.hasOwn(ops, m.op) ? ops[m.op] : null;
      Promise.resolve().then(() => { if (!op) throw new Error("unknown"); return op(m, m.local); }).then((data) => reply({ localed: m.local, data }), (e) => reply({ localed: m.local, error: String(e.message).slice(0, 400) }));
      return true;
    },
    close() { run?.abort(); stopEngine(); ears.close(); },
  };
};

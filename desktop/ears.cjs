// 통화할 때 말 알아듣기 담당 (앱 쪽): 음성 파일 한 번 받기(이어받기·지문 확인) → 필요할 때 켜고, 안 쓰면 끄기
// 앱 창(Electron)에는 브라우저의 음성 인식이 없어서, 공개된 Whisper 모델을 이 컴퓨터 안에서 돌린다.
const { net } = require("electron");
const { createHash } = require("node:crypto");
const { createReadStream, mkdirSync, renameSync, rmSync, statSync, statfsSync, promises: fsp } = require("node:fs");
const os = require("node:os");
const { join } = require("node:path");

const MODEL = { file: "ggml-small-q5_1.bin", size: 190085487, sha256: "ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb", rev: "5359861c739e955e79d9a303bcbc70fb988958b1" };
const URL_OF = (base = "https://huggingface.co") => `${base}/ggerganov/whisper.cpp/resolve/${MODEL.rev}/${MODEL.file}`;
const IDLE = 5 * 60_000;

module.exports = function ears({ home, launch }) {
  const dir = join(home, "models"), full = join(dir, MODEL.file), part = `${full}.part`;
  mkdirSync(dir, { recursive: true });
  const sizeOf = (p) => { try { return statSync(p).size; } catch { return 0; } };
  let run = null, error = null, engine = null, idle = null;
  const state = () => ({ ready: sizeOf(full) === MODEL.size, loading: !!run, error, got: run ? sizeOf(part) : 0, size: MODEL.size });

  async function get(signal) {
    const disk = statfsSync(dir);
    if (Number(disk.bavail) * Number(disk.bsize) < MODEL.size + 5e8) throw Object.assign(new Error("disk"), { why: "disk" });
    for (let fails = 0; sizeOf(part) < MODEL.size;) {
      const from = sizeOf(part), quiet = new AbortController(); // 45초 동안 아무것도 안 오면 끊고 다시 잇는다
      let t = setTimeout(() => quiet.abort(), 45_000);
      const out = await fsp.open(part, "a");
      try {
        const r = await net.fetch(URL_OF(process.env.ORCH_MODELS_BASE || undefined), { headers: from ? { range: `bytes=${from}-` } : {}, signal: AbortSignal.any([signal, quiet.signal]), cache: "no-store" });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        if (from && r.status !== 206) await out.truncate(0);
        let n = from && r.status === 206 ? from : 0;
        for await (const b of r.body) {
          clearTimeout(t); t = setTimeout(() => quiet.abort(), 45_000);
          if ((n += b.length) > MODEL.size) { await out.truncate(0); throw Object.assign(new Error("size"), { why: "broken" }); }
          await out.write(b);
        }
        fails = 0;
      } catch (e) {
        if (signal.aborted || e.why || e.code === "ENOSPC" || ++fails > 5) throw e;
        await new Promise((ok) => setTimeout(ok, 1000 * 2 ** fails));
      } finally { clearTimeout(t); await out.close(); }
    }
    const h = createHash("sha256");
    for await (const b of createReadStream(part, { highWaterMark: 4 << 20 })) h.update(b);
    if (h.digest("hex") !== MODEL.sha256) { rmSync(part, { force: true }); throw Object.assign(new Error("broken"), { why: "broken" }); }
    if (!signal.aborted) renameSync(part, full);
  }
  const stop = () => { clearTimeout(idle); const e = engine; engine = null; e?.kill(); };
  const ops = {
    earState: async () => state(),
    earStart: async () => {
      if (run || state().ready) return state();
      const mine = (run = new AbortController()); error = null;
      get(mine.signal).catch((e) => { if (!mine.signal.aborted) { console.error("ears:", e); error = e.code === "ENOSPC" ? "disk" : e.why ?? "net"; } }).finally(() => { if (run === mine) run = null; });
      return state();
    },
    earRemove: async () => { run?.abort(); run = null; stop(); for (const f of [full, part]) rmSync(f, { force: true }); return state(); },
    hear: async ({ pcm, language }) => {
      if (!state().ready) throw new Error("not ready");
      if (!engine || engine.dead()) { engine = launch("ears.cjs"); engine.loading = engine.ask({ job: "load", path: full }, 60_000); }
      clearTimeout(idle);
      const e = engine;
      try { await e.loading; return await e.ask({ job: "hear", pcm: Buffer.from(pcm).toString("base64"), language, threads: Math.max(2, Math.min(8, Math.floor(os.cpus().length / 2))) }, 120_000); }
      catch (x) { if (engine === e) stop(); throw x; }
      finally { clearTimeout(idle); idle = setTimeout(stop, IDLE); }
    },
  };
  return { ops, close: () => { run?.abort(); stop(); } };
};

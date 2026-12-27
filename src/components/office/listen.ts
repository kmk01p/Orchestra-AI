"use client";
/**
 * 통화할 때 듣기: 마이크 소리를 모으다가 말이 끝나면(잠깐 조용하면) 한 덩어리로 돌려준다.
 * 설치해서 쓰는 앱에서만 쓴다. 소리는 이 컴퓨터 안의 음성 인식(/api/voice)으로만 가고 저장하지 않는다.
 */
const QUIET = 1100, WAIT = 12_000, LONG = 45_000;

/** 16kHz 모노 16비트로 바꾼다 */
async function to16k(blob: Blob): Promise<ArrayBuffer> {
  const ctx = new OfflineAudioContext(1, 16_000, 16_000);
  const raw = await ctx.decodeAudioData(await blob.arrayBuffer()); // 이때 16kHz로 바뀐다
  const out = new Int16Array(raw.length), n = raw.numberOfChannels, chans = Array.from({ length: n }, (_, i) => raw.getChannelData(i));
  for (let i = 0; i < out.length; i++) { let v = 0; for (const c of chans) v += c[i] / n; out[i] = Math.max(-1, Math.min(1, v)) * 32767; }
  return out.buffer;
}

export type Heard = { stop: () => void; cancel: () => void; done: Promise<ArrayBuffer | null> };
/** level: 말소리 크기 0~1 (화면의 물결). 아무 말이 없으면 null */
export function record(stream: MediaStream, level: (v: number) => void): Heard {
  const ctx = new AudioContext(), an = ctx.createAnalyser(), buf = new Float32Array(1024);
  an.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(an);
  const rec = new MediaRecorder(stream), parts: Blob[] = [];
  let spoke = 0, quiet = 0, floor = 0.01, keep = true;
  const t0 = Date.now();
  const end = () => { if (rec.state !== "inactive") rec.stop(); };
  const timer = setInterval(() => {
    an.getFloatTimeDomainData(buf);
    const rms = Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length), now = Date.now();
    level(Math.min(1, rms * 8));
    if (rms > Math.max(0.012, floor * 2.5)) { spoke ||= now; quiet = 0; }
    else { floor = floor * 0.95 + rms * 0.05; if (spoke) { quiet ||= now; if (now - quiet > QUIET) end(); } } // 방 안의 소음에 맞춰 기준을 바꾼다
    if ((!spoke && now - t0 > WAIT) || now - t0 > LONG) end();
  }, 80);
  const done = new Promise<ArrayBuffer | null>((ok) => {
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    rec.onstop = async () => {
      clearInterval(timer); level(0); ctx.close().catch(() => {});
      ok(keep && spoke && parts.length ? await to16k(new Blob(parts, { type: rec.mimeType })).catch(() => null) : null);
    };
  });
  rec.start();
  return { stop: () => { spoke ||= Date.now(); end(); }, cancel: () => { keep = false; end(); }, done };
}

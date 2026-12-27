// 통화할 때 말소리를 글로 바꾸는 곳 (실행파일판, whisper.cpp). engine.mjs 와 따로 돌아서 AI가 글을 쓰는 중에도 바로 알아듣는다.
// 앱(desktop/ears.cjs)과 쪽지로만 이야기한다. 소리는 이 컴퓨터 밖으로 나가지 않고 어디에도 저장하지 않는다.
const { initWhisper } = require("@fugood/whisper.node");
const say = (m) => process.connected && process.send(m);
process.on("disconnect", () => process.exit(0));
let ear = null, last = Promise.resolve();

const jobs = {
  async load({ path }) {
    ear = await initWhisper({ filePath: path, useGpu: true }).catch(() => initWhisper({ filePath: path, useGpu: false }));
    return {};
  },
  async hear({ pcm, language, threads }) {
    const r = await ear.transcribeData(Buffer.from(pcm, "base64"), { language: language || "auto", temperature: 0, audioCtx: "auto", maxThreads: threads }).promise;
    // 아무 말도 없는 소리에서 지어낸 글은 버린다
    return { text: r.segments.filter((s) => !(s.noSpeechProb > 0.6 && s.avgLogprob < -1)).map((s) => s.text).join("").replace(/\[[^\]]*\]|\([^)]*\)|♪/g, " ").replace(/\s+/g, " ").trim() };
  },
};
process.on("message", (m) => {
  if (!Object.hasOwn(jobs, m.job)) return;
  last = last.then(() => jobs[m.job](m)).then((data) => say({ id: m.id, data }), (e) => say({ id: m.id, error: String(e?.message ?? e).slice(0, 400) }));
});

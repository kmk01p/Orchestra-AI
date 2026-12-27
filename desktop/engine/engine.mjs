// 내 컴퓨터에서 AI 모델을 돌리는 곳 (실행파일판). 앱과 따로 떨어진 프로그램이라, 여기서 문제가 생겨도 앱은 멈추지 않는다.
// 앱(desktop/local-ai.cjs)과 쪽지로만 이야기한다. 네트워크 주소를 열지 않으므로 다른 프로그램이나 다른 컴퓨터는 쓸 수 없다.
import { Gemma4ChatWrapper, getLlama, LlamaChatSession, LlamaLogLevel, QwenChatWrapper } from "node-llama-cpp";

const say = (m) => process.connected && process.send(m);
process.on("disconnect", () => process.exit(0)); // 앱이 갑자기 꺼지면 혼자 남아 메모리를 차지하지 않는다
let llama = null, model = null, context = null, sequence = null, grammars = new Map();
let last = Promise.resolve();
const stops = new Map();

async function engine() {
  // build "never": 이 컴퓨터에서 무언가를 내려받거나 새로 만들지 않고, 함께 넣어 둔 것만 쓴다
  return (llama ??= await getLlama({ build: "never", skipDownload: true, progressLogs: false, logLevel: LlamaLogLevel.error }));
}
/** 그래픽 장치 살펴보기 */
async function probe() {
  const l = await engine();
  if (!l.gpu) return { gpu: null, vram: 0, shared: false, names: [] };
  const v = await l.getVramState();
  return { gpu: l.gpu, vram: v.total, shared: v.unifiedSize > v.total / 2, names: await l.getGpuDeviceNames().catch(() => []) };
}
async function load({ path, context: max }) {
  const l = await engine();
  model = await l.loadModel({ modelPath: path });
  // 대화를 기억하는 자리(KV 캐시)는 줄여 담지 않는다: 재 보니 이 모델들은 원래 작아서 0.1GB쯤밖에 안 줄고 답은 나아지지 않았다 (32문제 중 24개 → 19개)
  context = await model.createContext({ sequences: 1, contextSize: { min: 2048, max } });
  sequence = context.getSequence(); // 하나를 계속 쓴다: 앞의 일과 같은 머리말은 다시 읽지 않아 빨라진다
  return { context: context.contextSize, onGpu: model.gpuLayers > 0 };
}
/** 정해진 모양의 JSON만 나오게 하는 규칙. 모르는 모양이면 'JSON이기만 하면 됨'으로 */
async function grammar(schema) {
  const k = JSON.stringify(schema);
  if (!grammars.has(k)) {
    if (grammars.size > 40) grammars.clear();
    grammars.set(k, await llama.createGrammarForJsonSchema(schema).catch(() => llama.getGrammarFor("json")));
  }
  return grammars.get(k);
}
/** 혼자 길게 생각하지 않고 바로 답하게 (느린 컴퓨터에서 몇 분씩 답이 안 오는 일을 막는다) */
const plainTalk = () => (model.fileInfo.metadata.general.architecture.startsWith("gemma") ? new Gemma4ChatWrapper({ reasoning: false }) : new QwenChatWrapper({ thoughts: "discourage", variation: "3.5" }));
/** 작은 모델은 가끔 같은 말만 끝없이 되풀이한다. 끝부분이 같은 조각의 반복이면 그 시작 자리를 알려 준다 */
function loopAt(s) {
  const tail = s.slice(-600);
  for (let n = 1; n <= 150; n++) {
    const piece = tail.slice(-n), times = Math.max(4, Math.ceil(120 / n));
    if (tail.length < n * times || !tail.endsWith(piece.repeat(times))) continue;
    let at = s.length - n * times;
    while (at >= n && s.slice(at - n, at) === piece) at -= n;
    return at + n;
  }
  return -1;
}
async function chat({ id, messages, maxTokens, schema }) {
  const stop = stops.get(id);
  if (stop.signal.aborted) throw new Error("aborted");
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const talk = messages.filter((m) => m.role !== "system");
  const ask = talk.at(-1)?.role === "user" ? talk.pop().content : "계속하세요.";
  const input = model.tokenize([system, ...talk.map((m) => m.content), ask].join("\n")).length + 16 * (talk.length + 2);
  const room = context.contextSize - input - 32;
  if (room < Math.min(256, maxTokens)) throw new Error(`too large: maximum context length is ${context.contextSize}, Requested ${input + maxTokens}`);
  const rule = schema ? await grammar(schema) : undefined;
  let read = 0, wrote = 0;
  for (let turn = 0; ; turn++) {
    const session = new LlamaChatSession({ contextSequence: sequence, chatWrapper: plainTalk() });
    const halt = new AbortController(), on = AbortSignal.any([stop.signal, halt.signal]);
    try {
      session.setChatHistory([...(system ? [{ type: "system", text: system }] : []), ...talk.map((m) => (m.role === "user" ? { type: "user", text: m.content } : { type: "model", response: [m.content] }))]);
      const before = sequence.tokenMeter.getState(), began = Date.now();
      let first = 0, n = 0, text = "", loop = -1;
      const r = await session.promptWithMeta(ask, {
        maxTokens: Math.min(maxTokens, room), signal: on, stopOnAbortSignal: true, temperature: (schema ? 0.2 : 0.7) + turn * 0.3, topP: 0.9, minP: 0.05, grammar: rule,
        repeatPenalty: { lastTokens: 128, penalty: 1.05 + turn * 0.1, penalizeNewLine: false },
        onTextChunk: (x) => { n++; first ||= Date.now(); text += x; if (n % 16 === 0 && (loop = loopAt(text)) >= 0) halt.abort(); },
      });
      if (stop.signal.aborted) throw new Error("aborted");
      const used = sequence.tokenMeter.diff(before), sec = (Date.now() - first) / 1000;
      read += used.usedInputTokens; wrote += used.usedOutputTokens;
      console.log(`chat: read ${used.usedInputTokens} of ${input} in ${((first - began) / 1000).toFixed(1)}s, wrote ${used.usedOutputTokens} in ${sec.toFixed(1)}s (${loop >= 0 ? "looping" : r.stopReason})`);
      if (loop >= 0 && turn < 1) continue; // 한 번은 다르게 다시 해 본다
      if (loop >= 0 && (schema || loop < 40)) throw new Error("the model kept repeating itself");
      return { text: (loop >= 0 ? text.slice(0, loop) : r.responseText).trim(), finish: loop < 0 && r.stopReason === "maxTokens" ? "length" : "stop", input: read, output: wrote, speed: n > 20 && sec > 0 ? used.usedOutputTokens / sec : null };
    } finally { session.dispose({ disposeSequence: false }); }
  }
}

const jobs = { probe, load, chat };
process.on("message", (m) => {
  if (m.stop) { stops.get(m.stop)?.abort(new Error("aborted")); return; }
  if (!jobs[m.job]) return;
  stops.set(m.id, new AbortController());
  // 한 번에 하나씩 (순서는 앱이 정해서 보낸다)
  last = last.then(() => jobs[m.job](m)).then((data) => say({ id: m.id, data }), (e) => say({ id: m.id, error: String(e?.message ?? e).slice(0, 400) })).finally(() => stops.delete(m.id));
});

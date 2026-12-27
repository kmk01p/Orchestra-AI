// 내 컴퓨터 AI 검사: 사양 추천 규칙, 받기·멈춤·이어받기·망가진 파일, 연결, 그리고 순서(가벼운 일·한도)
//   node scripts/model-server.mjs 4600 /모델폴더(Qwen3.5-2B-Q4_K_M.gguf) · node scripts/fake-ai.mjs 4555
//   앱: ORCH_MODELS_BASE=http://127.0.0.1:4600 ALLOW_PRIVATE_AI_URLS=1 ORCH_DEFAULT_LANG=ko, 새 자료 폴더
//   node scripts/e2e-local.mjs http://localhost:3230 http://localhost:4555/v1 http://127.0.0.1:4600   (주소를 비우면 추천 규칙만)
import { createRequire } from "node:module";
const { recommend, contextOf, MODELS, GB } = createRequire(import.meta.url)("../desktop/local-models.cjs");
const [, , BASE, AI, HUB] = process.argv;
let ok = 0, bad = 0;
const t = (name, cond, extra = "") => { cond ? ok++ : bad++; console.log(`${cond ? "✅" : "❌"} ${name}${cond ? "" : ` ${JSON.stringify(extra)?.slice(0, 600)}`}`); };

// 1) 추천 규칙
const pc = (x) => recommend({ ram: 16 * GB, cores: 8, disk: 300e9, gpu: null, vram: 0, shared: false, ...x });
const mac = (g, x = {}) => pc({ ram: g * GB, gpu: "metal", shared: true, ...x });
for (const [name, r, want] of [
  ["맥 8GB → 4B", mac(8), "qwen3.5-4b"], ["맥 16GB → 9B Q6", mac(16), "qwen3.5-9b-q6"], ["맥 24GB → 9B Q8", mac(24), "qwen3.5-9b-q8"], ["맥 32GB → 26B", mac(32), "gemma-4-26b"], ["맥 48GB → 35B", mac(48), "qwen3.6-35b"], ["맥 64GB → 35B Q8", mac(64), "qwen3.6-35b-q8"],
  ["윈도우 16GB, 그래픽카드 없음 → 4B", pc({}), "qwen3.5-4b"], ["윈도우 64GB, 그래픽카드 없음 → 4B", pc({ ram: 64 * GB }), "qwen3.5-4b"], ["윈도우 + 그래픽카드 8GB → 9B", pc({ gpu: "vulkan", vram: 8 * GB }), "qwen3.5-9b"], ["윈도우 + 그래픽카드 24GB → 26B", pc({ ram: 32 * GB, gpu: "vulkan", vram: 24 * GB }), "gemma-4-26b"],
  ["메모리를 함께 쓰는 내장 그래픽은 그래픽카드로 치지 않는다", pc({ gpu: "vulkan", vram: 8 * GB, shared: true }), "qwen3.5-4b"], ["코어가 적은 컴퓨터 → 2B", pc({ ram: 8 * GB, cores: 2 }), "qwen3.5-2b-q6"], ["메모리 2GB → 추천 없음", pc({ ram: 2 * GB }), null],
]) t(name, r.pick === want, r);
t("저장 공간이 모자라면 들어가는 것을 고르고 까닭을 알린다", mac(32, { disk: 9e9 }).pick === "qwen3.5-9b" && mac(32, { disk: 9e9 }).why === "smaller");
t("저장 공간이 없으면 받지 않게 한다", mac(16, { disk: 1e9 }).pick === null && mac(16, { disk: 1e9 }).why === "disk");
t("모델 정보가 모두 채워져 있다", MODELS.every((m) => /^[0-9a-f]{64}$/.test(m.sha256) && [4, 6, 8].includes(m.bits) && /^[0-9a-f]{40}$/.test(m.rev) && m.size > 1e9) && contextOf(8 * GB) === 8192);

if (BASE) {
  const api = async (path, method = "GET", body) => { const r = await fetch(BASE + path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${path} ${j.error ?? r.status}`); return j; };
  const until = async (fn, ms = 90000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) return null; await new Promise((r) => setTimeout(r, 300)); } };
  const L = () => api("/api/local-ai").then((r) => r.state), op = (o, x = {}) => api("/api/local-ai", "POST", { op: o, ...x });
  const hub = (q) => fetch(`${HUB}/_mode?${q}`), seen = async () => (await fetch(`${HUB}/_seen`)).json();
  const M = "qwen3.5-2b", wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // 2) 받기
  for (const p of (await api("/api/projects")).projects) await api(`/api/projects/${p.id}`, "DELETE");
  await op("remove"); await op("cancel");
  const sp = (await api("/api/local-ai?specs=1")).specs;
  t("컴퓨터 사양을 읽어 추천한다", sp.spec.ram > 1e9 && sp.spec.disk > 1e9 && sp.spec.cores > 0 && sp.list.length === MODELS.length, sp);
  t("모르는 모델 이름은 받지 않는다", !(await op("start", { model: "../../x" }).catch(() => null)) && (await L()).phase === "idle");
  await hub("speed=300000000&bad=false&cut=0");
  await op("start", { model: M });
  await until(async () => (await L()).want?.got > 3e8);
  const p1 = (await op("pause")).state;
  await wait(800);
  const p2 = await L();
  t("멈추면 그 자리에 그대로 있다", p1.phase === "paused" && p2.want.got === p1.want.got && p1.want.got > 3e8, [p1, p2]);
  await hub("speed=0&cut=200000000");
  await op("start", { model: M });
  const done = await until(async () => { const s = await L(); return s.phase === "idle" && s; });
  const froms = (await seen()).slice(-2);
  t("이어받기는 받던 곳부터, 중간에 끊겨도 저절로 이어진다", froms[0] === p2.want.got && froms[1] > froms[0], froms);
  t("시험까지 마치고 쓸 수 있게 된다", done?.model?.id === M && done.speed > 0 && done.enabled, done);

  // 3) 연결: 키가 하나도 없어도 진짜 AI로 일한다
  await api("/api/projects", "POST"); await api("/api/i18n", "PUT", { language: "ko" }).catch(() => {});
  const list = await api("/api/ai");
  t("연결한 AI가 없어도 준비된 것으로 본다", list.local === true && list.connections.length === 0, list);
  await op("enable", { on: false });
  t("끄면 다시 체험 모드가 된다", (await api("/api/ai")).local === false);
  await op("enable", { on: true });
  const ob = await api("/api/onboarding", "POST", { kind: "company", name: "봄꽃집", goal: "단골 늘리기", field: "꽃집" });
  t("첫 질문을 내 컴퓨터 AI가 만든다", ob.mock === false && !!ob.question, ob);

  // 4) 순서: 다른 AI가 있으면 팀장 대화는 그쪽이 먼저, 막히면 내 컴퓨터
  const { org } = await api("/api/onboarding/preset", "POST", { sessionId: ob.sessionId });
  await api("/api/ai", "POST", { provider: "custom", base_url: AI, key: "", model: "fake-small" });
  await api("/api/onboarding/approve", "POST", { sessionId: ob.sessionId, org: { ...org, org_name: "봄꽃집" } });
  const lead = (await api("/api/office/state")).bots.find((b) => b.role === "lead");
  const last = async () => (await api(`/api/bots/${lead.id}/messages`)).messages.filter((m) => m.author === "bot").at(-1);
  const say = async (text) => { const before = (await last())?.id; await api(`/api/bots/${lead.id}/messages`, "POST", { text }); return until(async () => { const m = await last(); return m && m.id !== before && m; }, 100_000); };
  await fetch(`${AI}/_next`, { method: "POST", body: JSON.stringify({ match: "내 팀원", answer: { reply: "가짜 AI가 답해요", action: "answer", project: "일반", steps: [], remember: [] } }) });
  t("팀장 대화는 연결한 AI가 먼저 답한다", (await say("안녕"))?.content.includes("가짜 AI"));
  const id = (await api("/api/ai")).connections[0].id;
  await api(`/api/ai/${id}`, "PATCH", { enabled: false });
  const own = await say("고마워");
  t("그 AI를 못 쓰면 내 컴퓨터 AI가 이어받는다", !!own && !own.content.includes("가짜"), own);
  await op("remove");
  t("지우면 저장 공간을 비우고 목록에서 빠진다", (await L()).model === null && (await api("/api/ai")).local === false);
}
console.log(`\n${ok}개 통과, ${bad}개 실패`);
process.exit(bad ? 1 : 0);

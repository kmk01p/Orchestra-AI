// 내 컴퓨터에서 도는 AI: 받을 수 있는 모델과, 컴퓨터 사양에 맞는 것을 고르는 규칙
// 모두 Apache-2.0 (누구나 무료, 상업적 사용 가능). 파일은 만든 때의 판(rev)과 지문(sha256)을 고정해, 나중에 바뀐 파일을 받지 않게 한다.
const GB = 2 ** 30;
const MODELS = [
  { id: "qwen3.5-2b", name: "Qwen3.5 2B", size: 1280835840, repo: "unsloth/Qwen3.5-2B-GGUF", rev: "f6d5376be1edb4d416d56da11e5397a961aca8ae", file: "Qwen3.5-2B-Q4_K_M.gguf", sha256: "aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223" },
  { id: "qwen3.5-4b", name: "Qwen3.5 4B", size: 2740937888, repo: "unsloth/Qwen3.5-4B-GGUF", rev: "e87f176479d0855a907a41277aca2f8ee7a09523", file: "Qwen3.5-4B-Q4_K_M.gguf", sha256: "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4" },
  { id: "qwen3.5-9b", name: "Qwen3.5 9B", size: 5680522464, repo: "unsloth/Qwen3.5-9B-GGUF", rev: "3885219b6810b007914f3a7950a8d1b469d598a5", file: "Qwen3.5-9B-Q4_K_M.gguf", sha256: "03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8" },
  { id: "gemma-4-26b", name: "Gemma 4 26B", size: 16947541728, repo: "unsloth/gemma-4-26B-A4B-it-GGUF", rev: "c099eb48e663fd284577b04978a94ffccb261841", file: "gemma-4-26B-A4B-it-UD-Q4_K_M.gguf", sha256: "f2c28b3dc4776931ac6f879e11f203dec637ea0f14267a86ec8f6165f63f293f" },
  { id: "qwen3.6-35b", name: "Qwen3.6 35B", size: 22134528992, repo: "unsloth/Qwen3.6-35B-A3B-GGUF", rev: "a483e9e6cbd595906af30beda3187c2663a1118c", file: "Qwen3.6-35B-A3B-UD-Q4_K_M.gguf", sha256: "ac0e2c1189e055faa36eff361580e79c5bd6f8e76bffb4ce547f167d53e31a61" },
];
const urlOf = (m, base = "https://huggingface.co") => `${base}/${m.repo}/resolve/${m.rev}/${m.file}`;

/** 돌릴 때 드는 메모리: 모델 크기 + 대화를 기억하는 자리 */
const needOf = (m) => m.size * 1.08 + 1.2 * GB;
/** 한 번에 읽는 양 (토큰). 메모리가 넉넉할수록 길게 */
const contextOf = (ram) => (ram < 12 * GB ? 8192 : ram < 24 * GB ? 16384 : 32768);

/**
 * spec: { ram, cores, disk(남은 공간), gpu: "metal"|"vulkan"|"cuda"|null, vram, shared(메모리를 함께 쓰는 그래픽) }
 * 모델마다 level: good(빠르게 됨) · slow(되지만 느림) · no(메모리 부족), 그리고 하나를 추천한다
 */
function recommend(spec, have = 0) {
  const apple = spec.gpu === "metal", own = !!spec.gpu && !apple && !spec.shared;
  const forGpu = apple ? spec.ram * (spec.ram < 36 * GB ? 0.667 : 0.75) : own ? spec.vram * 0.9 : 0; // 맥은 그래픽이 메모리의 이만큼까지 쓴다. 그래픽카드는 화면이 쓰는 몫을 남긴다
  const forCpu = apple ? 0 : spec.ram * 0.6;
  const list = MODELS.map((m) => {
    const need = needOf(m);
    const light = m.size < 3e9;
    const level = need <= forGpu ? "good" : need <= forCpu ? (light && !(spec.cores < 4 && m.size > 2e9) ? "good" : "slow") : "no";
    return { id: m.id, name: m.name, size: m.size, level, disk: spec.disk + have >= m.size + 2 * GB };
  });
  const able = list.filter((m) => m.level === "good");
  const first = able.at(-1) ?? list.find((m) => m.level === "slow") ?? null; // 막힘없이 도는 것 중 가장 똑똑한 것
  const pick = first && !first.disk ? list.filter((m) => m.level === "good" && m.disk).at(-1) ?? null : first;
  return { list, pick: pick?.id ?? null, why: !first ? "memory" : !pick ? "disk" : pick !== first ? "smaller" : apple ? "apple" : forGpu && needOf(MODELS.find((m) => m.id === pick.id)) <= forGpu ? "gpu" : "cpu" };
}
module.exports = { MODELS, urlOf, contextOf, recommend, GB };

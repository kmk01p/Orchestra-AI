// 내 컴퓨터에서 도는 AI: 받을 수 있는 모델과, 컴퓨터 사양에 맞는 것을 고르는 규칙
// 모두 Apache-2.0 (누구나 무료, 상업적 사용 가능). 파일은 만든 때의 판(rev)과 지문(sha256)을 고정해, 나중에 바뀐 파일을 받지 않게 한다.
const GB = 2 ** 30;
// base: 같은 모델끼리 묶는 이름. bits: 정밀도(Q4·Q6·Q8). 숫자가 클수록 원래 모델에 가깝고, 파일이 크고 조금 느리다
// 먼저 나온 판(Q4)의 id는 그대로 둔다: 이미 받아 둔 사람이 다시 받지 않게
const FAMILY = [
  { base: "qwen3.5-2b", name: "Qwen3.5 2B", repo: "unsloth/Qwen3.5-2B-GGUF", rev: "f6d5376be1edb4d416d56da11e5397a961aca8ae", files: [
    [4, "Qwen3.5-2B-Q4_K_M.gguf", 1280835840, "aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223"],
    [6, "Qwen3.5-2B-Q6_K.gguf", 1574961408, "fc90339420b4298887aafb307a4291c55440b730133bbffe6ba9630503dcb548"],
    [8, "Qwen3.5-2B-Q8_0.gguf", 2012012800, "1b04acba824817554f4ce23639bc8495ff70453b8fcb047900c731521021f2c1"]] },
  { base: "qwen3.5-4b", name: "Qwen3.5 4B", repo: "unsloth/Qwen3.5-4B-GGUF", rev: "e87f176479d0855a907a41277aca2f8ee7a09523", files: [
    [4, "Qwen3.5-4B-Q4_K_M.gguf", 2740937888, "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4"],
    [6, "Qwen3.5-4B-Q6_K.gguf", 3525956768, "fdedd781c9ce676ab66b018ca247ff78e8a33c98098a822c1e2d5075e7718f66"],
    [8, "Qwen3.5-4B-Q8_0.gguf", 4482403488, "10cc391b403021dd11c614679d2fd92f611c3681d29e29651b717316965d61e1"]] },
  { base: "qwen3.5-9b", name: "Qwen3.5 9B", repo: "unsloth/Qwen3.5-9B-GGUF", rev: "3885219b6810b007914f3a7950a8d1b469d598a5", files: [
    [4, "Qwen3.5-9B-Q4_K_M.gguf", 5680522464, "03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8"],
    [6, "Qwen3.5-9B-Q6_K.gguf", 7458301152, "91898433cf5ce0a8f45516a4cc3e9343b6e01d052d01f684309098c66a326c59"],
    [8, "Qwen3.5-9B-Q8_0.gguf", 9527502048, "809626574d0cb43d4becfa56169980da2bb448f2299270f7be443cb89d0a6ae4"]] },
  { base: "gemma-4-26b", name: "Gemma 4 26B", repo: "unsloth/gemma-4-26B-A4B-it-GGUF", rev: "c099eb48e663fd284577b04978a94ffccb261841", files: [
    [4, "gemma-4-26B-A4B-it-UD-Q4_K_M.gguf", 16947541728, "f2c28b3dc4776931ac6f879e11f203dec637ea0f14267a86ec8f6165f63f293f"],
    [6, "gemma-4-26B-A4B-it-UD-Q6_K.gguf", 23172478688, "76bf3eee49cca5b076b34a4b575ecd505dabc470512b46f1207b4f9da08385f0"],
    [8, "gemma-4-26B-A4B-it-Q8_0.gguf", 26859861728, "5f7cbd0f4564e84342fc34321a09acb54b1a3da9215124e5bf444baa6dda152c"]] },
  { base: "qwen3.6-35b", name: "Qwen3.6 35B", repo: "unsloth/Qwen3.6-35B-A3B-GGUF", rev: "a483e9e6cbd595906af30beda3187c2663a1118c", files: [
    [4, "Qwen3.6-35B-A3B-UD-Q4_K_M.gguf", 22134528992, "ac0e2c1189e055faa36eff361580e79c5bd6f8e76bffb4ce547f167d53e31a61"],
    [6, "Qwen3.6-35B-A3B-UD-Q6_K.gguf", 29308320736, "4fe53b148b46f9b88830e2a3055c5b15c3a4d1e3ddc9a1384a108d8b9d59f043"],
    [8, "Qwen3.6-35B-A3B-Q8_0.gguf", 36903140320, "d1a395809f65a43a13ad119eb4e7acdef1ac6d68120f39902c8ab96e72794a59"]] },
];
/** 작은 모델부터, 같은 모델이면 정밀도가 낮은 것부터 */
const MODELS = FAMILY.flatMap(({ files, ...f }) => files.map(([bits, file, size, sha256]) => ({ ...f, id: bits === 4 ? f.base : `${f.base}-q${bits}`, bits, file, size, sha256 })));
const nameOf = (m) => (m.bits === 4 ? m.name : `${m.name} Q${m.bits}`);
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
    return { id: m.id, base: m.base, bits: m.bits, name: m.name, size: m.size, level, disk: spec.disk + have >= m.size + 2 * GB, /* 추천할 만한지: 정밀도를 올리는 것은 메모리가 넉넉할 때만 */ easy: m.bits === 4 || need <= (level === "good" && need <= forGpu ? forGpu : forCpu) * 0.85 };
  });
  const able = list.filter((m) => m.level === "good" && m.easy);
  const first = able.at(-1) ?? list.find((m) => m.level === "slow") ?? null; // 막힘없이 도는 것 중 가장 똑똑한 것, 같은 모델이면 가장 정밀한 것
  const pick = first && !first.disk ? able.filter((m) => m.disk).at(-1) ?? null : first;
  return { list: list.map(({ easy: _e, ...m }) => m), pick: pick?.id ?? null, why: !first ? "memory" : !pick ? "disk" : pick !== first ? "smaller" : apple ? "apple" : forGpu && needOf(MODELS.find((m) => m.id === pick.id)) <= forGpu ? "gpu" : "cpu" };
}
module.exports = { MODELS, urlOf, contextOf, recommend, nameOf, GB };

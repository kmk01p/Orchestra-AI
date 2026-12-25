#!/usr/bin/env python3
"""AI 회사 목록 만들기: models.dev(MIT) 저장소에서 'OpenAI 호환' 주소가 있는 곳만 뽑는다.
사용법: python3 scripts/ai-catalog.py <models.dev 폴더>  → src/lib/ai/catalog.json
앱은 이 목록에 없는 이름을 찾으면 https://models.dev/api.json 에서 새 목록을 받아 온다 (src/lib/ai/catalog.ts)"""
import json, re, sys, tomllib
from pathlib import Path
root = Path(sys.argv[1])
# 공식 문서에 OpenAI 호환 주소가 있는데 목록에는 주소가 비어 있는 곳
EXTRA = {"openai": "https://api.openai.com/v1", "mistral": "https://api.mistral.ai/v1", "xai": "https://api.x.ai/v1", "cerebras": "https://api.cerebras.ai/v1",
         "togetherai": "https://api.together.xyz/v1", "deepinfra": "https://api.deepinfra.com/v1/openai", "cohere": "https://api.cohere.ai/compatibility/v1",
         "perplexity": "https://api.perplexity.ai", "venice": "https://api.venice.ai/api/v1", "vercel": "https://ai-gateway.vercel.sh/v1"}
OWN = {"google", "groq", "openrouter", "anthropic"}  # 따로 만들어 둔 연결
load = lambda p: tomllib.loads(p.read_text())
base = {str(p.relative_to(root / "models").with_suffix("")): load(p) for p in (root / "models").rglob("*.toml")}
SKIP = re.compile(r"embed|whisper|tts|audio|image|vision|ocr|guard|moderation|rerank|video|voice|speech|transcri|realtime|live|safety|healthcare|legal", re.I)
out = []
for d in sorted((root / "providers").iterdir()):
    f = d / "provider.toml"
    if not f.exists() or d.name in OWN: continue
    p = load(f); api = p.get("api") or EXTRA.get(d.name)
    if not api or "$" in api or "{" in api or not api.startswith("http"): continue
    if d.name not in EXTRA and "openai" not in p.get("npm", ""): continue
    ms = []
    for m in (d / "models").rglob("*.toml") if (d / "models").exists() else []:
        mid = str(m.relative_to(d / "models").with_suffix("")); t = load(m); b = base.get(t.get("base_model", ""), {})
        if SKIP.search(mid) or t.get("status") == "deprecated": continue
        cost = t.get("cost") or {}
        ms.append((t.get("release_date") or b.get("release_date") or "", mid, cost.get("input") == 0 and cost.get("output") == 0))
    ms.sort(reverse=True)
    out.append({"id": d.name, "name": p["name"], "base": api.rstrip("/"), "doc": p.get("doc", ""), "models": [m[1] for m in ms[:12]],
                "free": [m[1] for m in ms if m[2]][:6]})
Path(__file__).parent.parent.joinpath("src/lib/ai/catalog.json").write_text("[\n" + ",\n".join(json.dumps(x, ensure_ascii=False, separators=(",", ":")) for x in out) + "\n]\n")
print(len(out), "곳")

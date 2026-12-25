import { requireTenant } from "@/lib/auth";
import { handle } from "@/lib/http";

type Remote = { type?: string; url?: string; headers?: unknown[] };
type Item = { server?: { name?: string; title?: string; description?: string; remotes?: Remote[]; websiteUrl?: string }; _meta?: Record<string, { status?: string }> };

// 플러그인 이름으로 찾기: 공식 MCP 등록소에서, 인터넷 주소로 바로 붙을 수 있는 것만
export async function GET(req: Request) {
  return handle(async () => {
    await requireTenant();
    const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 60);
    if (q.length < 2) return { items: [] };
    try {
      const r = await fetch(`${process.env.MCP_REGISTRY_URL || "https://registry.modelcontextprotocol.io"}/v0.1/servers?limit=60&version=latest&search=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(12_000) });
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as { servers?: Item[] };
      const seen = new Set<string>();
      const items = (j.servers ?? []).flatMap((x) => {
        const s = x.server, at = s?.remotes?.find((m) => m.url && /^https:\/\/[^{}]+$/.test(m.url));
        if (!s?.name || !at || seen.has(at.url!) || Object.values(x._meta ?? {}).some((m) => m?.status === "deleted" || m?.status === "deprecated")) return [];
        seen.add(at.url!);
        return [{ name: (s.title || s.name.split("/").pop()!).slice(0, 60), from: s.name, what: (s.description ?? "").slice(0, 200), url: at.url! }];
      });
      return { items: items.slice(0, 15) };
    } catch { return { items: [], offline: true }; }
  });
}

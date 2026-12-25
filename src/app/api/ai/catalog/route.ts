import { searchCatalog } from "@/lib/ai/catalog";
import { requireTenant } from "@/lib/auth";
import { handle } from "@/lib/http";

// 어떤 AI든 이름으로 찾기 (비우면 널리 쓰는 곳). 앱에 없는 이름이면 최신 목록을 그때 받아 온다
export async function GET(req: Request) {
  return handle(async () => {
    await requireTenant();
    return searchCatalog((new URL(req.url).searchParams.get("q") ?? "").slice(0, 60));
  });
}

import { requireTenant } from "@/lib/auth";
import { handle, HttpError } from "@/lib/http";
import { isLocal } from "@/lib/mode";
import { browse } from "@/lib/plugins/folder";

// 위키 폴더 고르기: 내 컴퓨터에서 혼자 쓸 때만, 폴더 이름만 보여 준다
export async function GET(req: Request) {
  return handle(async () => {
    await requireTenant();
    if (!isLocal()) throw new HttpError(400, "내 컴퓨터의 폴더와 프로그램은 혼자 쓰는 설치형에서만 연결할 수 있어요.");
    return browse(new URL(req.url).searchParams.get("path") ?? undefined);
  });
}

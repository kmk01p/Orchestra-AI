import { z } from "zod";
import { askLocal, localAvailable, localChat, localState, type LocalSpecs, type LocalState } from "@/lib/ai/local";
import { requireUser } from "@/lib/auth";
import { body, handle, HttpError } from "@/lib/http";

// 💻 내 컴퓨터 AI: 지금 상태 (?specs=1 이면 컴퓨터 사양과 추천도)
export async function GET(req: Request) {
  return handle(async () => {
    await requireUser();
    if (!localAvailable()) return { available: false };
    const specs = new URL(req.url).searchParams.has("specs") ? await askLocal<LocalSpecs>("specs", {}, 45_000).catch(() => null) : undefined;
    return { available: true, state: await localState(), specs };
  });
}

const Body = z.object({ op: z.enum(["start", "pause", "cancel", "remove", "enable", "try"]), model: z.string().max(40).optional(), on: z.boolean().optional() });
export async function POST(req: Request) {
  return handle(async () => {
    await requireUser();
    const b = await body(req, Body);
    if (b.op === "try") {
      try { const r = await localChat([{ role: "user", content: "'네' 한 글자로만 답하세요." }], 20, { urgent: true }); return { ok: !!r.text }; }
      catch { throw new HttpError(503, "내 컴퓨터 AI가 답하지 않아요. 앱을 껐다 켜거나, 지우고 다시 받아 주세요."); }
    }
    if (b.op === "start" && !b.model) throw new HttpError(400, "받을 모델을 골라 주세요.");
    return { state: await askLocal<LocalState>(b.op, { model: b.model, on: b.on }) };
  });
}

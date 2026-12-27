import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { hear, voiceOp, voiceState } from "@/lib/ai/voice";
import { body, handle, HttpError } from "@/lib/http";

// 🎤 통화할 때 쓰는 음성 인식: 이 앱 안에 있는지, 받았는지
export async function GET() {
  return handle(async () => { await requireUser(); const state = await voiceState(); return { available: !!state, state }; });
}

const MAX = 16_000 * 2 * 60; // 한 번에 1분
const Body = z.object({ op: z.enum(["start", "remove"]) });
// JSON이면 받기·지우기, 소리(application/octet-stream)면 글로 바꾸기. 소리는 저장하지 않는다
export async function POST(req: Request) {
  return handle(async () => {
    await requireUser();
    if (!(await voiceState())) throw new HttpError(404, "음성 인식은 설치해서 쓰는 앱에서만 쓸 수 있어요.");
    if (!req.headers.get("content-type")?.startsWith("application/octet-stream")) {
      const b = await body(req, Body);
      return { state: await voiceOp(b.op === "start" ? "earStart" : "earRemove") };
    }
    const lang = new URL(req.url).searchParams.get("lang") ?? "";
    if (Number(req.headers.get("content-length") ?? 0) > MAX) throw new HttpError(413, "한 번에 1분까지 말할 수 있어요.");
    const pcm = new Uint8Array(await req.arrayBuffer());
    if (pcm.length > MAX) throw new HttpError(413, "한 번에 1분까지 말할 수 있어요.");
    if (pcm.length < 3200 || pcm.length % 2) return { text: "" };
    try { return { text: await hear(pcm, /^[a-z]{2}$/.test(lang) ? lang : "auto") }; }
    catch { throw new HttpError(503, "말을 알아듣지 못했어요. 다시 말하거나 글로 적어 주세요."); }
  });
}

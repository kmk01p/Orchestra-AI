import "server-only";
/**
 * 통화할 때 말 알아듣기 (설치해서 쓰는 앱에서만). 앱 창에는 브라우저의 음성 인식이 없어서,
 * 공개된 Whisper 모델을 이 컴퓨터 안에서 돌린다 (desktop/ears.cjs). 웹 서버판은 브라우저의 음성 인식을 쓴다.
 */
import { askLocal, localAvailable } from "./local";
export type VoiceState = { ready: boolean; loading: boolean; error: "net" | "disk" | "broken" | null; got: number; size: number };
export const voiceState = async (): Promise<VoiceState | null> => (localAvailable() ? askLocal<VoiceState>("earState", {}, 5000).catch(() => null) : null);
export const voiceOp = (op: "earStart" | "earRemove") => askLocal<VoiceState>(op, {}, 10_000);
/** 소리(16kHz 모노 16비트) → 글 */
export const hear = async (pcm: Uint8Array, language: string) => (await askLocal<{ text: string }>("hear", { pcm, language }, 130_000)).text;

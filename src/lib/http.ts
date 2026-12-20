import { NextResponse } from "next/server";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** API 라우트 공통 처리: 사용자에게 보여줄 메시지만 돌려주고 내부 정보는 숨긴다 */
export async function handle(fn: () => Promise<unknown>) {
  try {
    return NextResponse.json(await fn());
  } catch (e: unknown) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    if ((e as { code?: string }).code === "22P02") return NextResponse.json({ error: "찾을 수 없어요." }, { status: 404 });
    const msg = e instanceof Error ? e.message : String(e);
    // DB 트리거가 던진 하네스 규칙 위반은 사용자에게 그대로 보여준다
    const rule = msg.match(/(PLAN_LIMIT|LOOP_LIMIT|REVIEW_RULE): (.*)/);
    if (rule) return NextResponse.json({ error: rule[2] }, { status: 409 });
    console.error(e);
    return NextResponse.json({ error: "잠시 문제가 생겼어요. 다시 시도해 주세요." }, { status: 500 });
  }
}

/** 요청 본문(JSON)을 zod 스키마로 검사 */
export async function body<T>(req: Request, schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } }) {
  let raw: unknown;
  try { raw = await req.json(); } catch { throw new HttpError(400, "잘못된 요청이에요."); }
  const r = schema.safeParse(raw);
  if (!r.success) throw new HttpError(400, "입력한 내용을 다시 확인해 주세요.");
  return r.data;
}

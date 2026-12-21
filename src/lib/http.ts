import { NextResponse } from "next/server";
import { tx } from "./i18n";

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

/**
 * 붙여 넣은 글에 섞인 '보이지 않는 글자' 지우기.
 * 표를 PDF·한글·옛 프로그램에서 복사하면 DB가 저장하지 못하는 글자(널 문자, 반쪽짜리 이모지)가 따라와서 500 오류가 났다.
 */
export function cleanText(v: unknown): unknown {
  if (typeof v === "string") return v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufeff]/g, "")
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "");
  if (Array.isArray(v)) return v.map(cleanText);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cleanText(x)]));
  return v;
}

type Issue = { code?: string; origin?: string; maximum?: number | bigint };
/** 요청 본문(JSON)을 zod 스키마로 검사 */
export async function body<T>(req: Request, schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error?: { issues: Issue[] } } }) {
  let raw: unknown;
  try { raw = cleanText(await req.json()); } catch { throw new HttpError(400, "잘못된 요청이에요."); }
  const r = schema.safeParse(raw);
  if (!r.success) {
    const long = r.error?.issues.find((i) => i.code === "too_big" && i.origin === "string");
    if (long) throw new HttpError(400, tx("글이 너무 길어요. {0}자까지 쓸 수 있어요. 긴 글이나 표는 파일로 올려 주세요.", [Number(long.maximum).toLocaleString()]));
    throw new HttpError(400, "입력한 내용을 다시 확인해 주세요.");
  }
  return r.data;
}

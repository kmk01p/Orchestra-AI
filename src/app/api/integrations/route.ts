import { z } from "zod";
import { requireTenant } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { body, handle, HttpError } from "@/lib/http";
import { tx } from "@/lib/i18n";
import { googleAppPassword } from "@/lib/mail-text";
import {
  checkMailHost, checkSlackUrl, isEmail, kakaoAuthorizeUrl, kakaoState, listIntegrations, MAIL_PRESETS, originOf, seal, sendEmail, sendSlack, type EmailCfg, type KakaoCfg,
} from "@/lib/integrations";

export async function GET() {
  return handle(async () => {
    const s = await requireTenant();
    return withTenant(s.tenantId, async (db) => ({ integrations: await listIntegrations(db) }));
  });
}

const Body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("slack"), url: z.string().trim().max(300), channel: z.string().trim().max(80).optional() }),
  z.object({ kind: z.literal("email"), preset: z.enum(["gmail", "naver", "outlook", "custom"]), user: z.string().trim().max(200), pass: z.string().trim().min(4).max(200),
    host: z.string().trim().max(200).optional(), port: z.number().int().min(1).max(65535).optional(), secure: z.boolean().optional(), from_name: z.string().trim().max(60).optional() }),
  z.object({ kind: z.literal("kakao"), rest_key: z.string().trim().min(10).max(100), client_secret: z.string().trim().max(100).optional() }),
]);

// 연결하기: 슬랙·메일은 시험으로 한 번 보내 보고 저장, 카카오는 키를 저장하고 카카오 로그인 주소를 돌려준다
export async function POST(req: Request) {
  return handle(async () => {
    const s = await requireTenant();
    const b = await body(req, Body);
    let sealed: string, label: string, next: string | undefined;
    if (b.kind === "slack") {
      try { checkSlackUrl(b.url); } catch (e) { throw new HttpError(400, (e as Error).message); }
      try { await sendSlack({ url: b.url }, tx("오케스트라와 연결됐어요. 결재 요청과 결과물을 여기로 보내 드릴게요.")); }
      catch (e) { throw new HttpError(400, (e as Error).message || tx("슬랙에 보내지 못했어요.")); }
      sealed = seal({ url: b.url }); label = b.channel || tx("슬랙 채널");
    } else if (b.kind === "email") {
      if (!isEmail(b.user)) throw new HttpError(400, "메일 주소를 확인해 주세요.");
      if (b.preset === "gmail" && !googleAppPassword(b.pass)) throw new HttpError(400, "구글 앱 비밀번호는 영문 16자리예요. 평소 쓰는 구글 비밀번호는 넣지 말고, 위의 [앱 비밀번호 만들기]에서 새로 만들어 넣어 주세요.");
      const base = b.preset === "custom" ? { host: b.host ?? "", port: b.port ?? 465, secure: b.secure ?? (b.port ?? 465) === 465 } : MAIL_PRESETS[b.preset];
      try { checkMailHost(base.host); } catch (e) { throw new HttpError(400, (e as Error).message); }
      const cfg: EmailCfg = { ...base, user: b.user, pass: b.pass.replace(/\s+/g, ""), from_name: b.from_name || undefined };
      try { await sendEmail(cfg, [b.user], tx("[오케스트라] 메일 연결 확인"), tx("메일이 잘 연결됐어요.\n\n이제 결재가 난 메일 발송과 알림을 이 주소로 보낼 수 있어요.")); }
      catch (e) { throw new HttpError(400, (e as Error).message); }
      sealed = seal(cfg); label = b.user;
    } else {
      const cfg: KakaoCfg = { rest_key: b.rest_key, client_secret: b.client_secret || undefined };
      sealed = seal(cfg); label = tx("카카오톡 나에게");
      next = kakaoAuthorizeUrl(cfg, `${originOf(req)}/api/integrations/kakao/callback`, kakaoState(s.tenantId));
    }
    return withTenant(s.tenantId, async (db) => {
      await db.query(
        `INSERT INTO integrations (tenant_id, kind, label, config_sealed) VALUES (current_tenant_id(), $1, $2, $3)
         ON CONFLICT (tenant_id, kind) DO UPDATE SET label = EXCLUDED.label, config_sealed = EXCLUDED.config_sealed, last_error = NULL`,
        [b.kind, label.slice(0, 120), sealed]);
      return { ok: true, next, redirect: b.kind === "kakao" ? `${originOf(req)}/api/integrations/kakao/callback` : undefined };
    });
  });
}

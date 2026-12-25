import "server-only";
/**
 * 웹 화면을 만들기 전에 참고 사이트를 정한다 (v2.2.3)
 * 1) 업종에 맞는, 디자인이 좋기로 알려진 사이트 후보를 고른다 (대표가 말한 사이트가 있으면 그것)
 * 2) 후보를 직접 열어 색·글꼴·배치를 잰다 (look.ts)
 * 3) 하나를 골라 그 배치와 스타일을 우리 프로젝트에 맞게 옮길 설계도를 만든다
 * 4) 무료로 써도 되는 사진을 찾아 붙인다 (photos.ts)
 * 같은 프로젝트의 다음 화면은 같은 사이트를 그대로 따른다 (페이지마다 모양이 달라지지 않게).
 * 배치·비율·색감·글씨 모양은 가깝게 따르고, 로고·상표·사진·문구는 옮기지 않는다.
 */
import type { PoolClient } from "pg";
import { z } from "zod";
import { tx } from "../i18n";
import { callJSON, freeInfo } from "../llm";
import { isWebWork, wantsNewRef } from "../look-text";
import { lookAt, type Seen } from "../look";
import { findPhotos, type Photo, type PhotoAsk } from "../photos";
import { engineOf, perDay, search, usedToday, webSettings } from "../web";
import { urlsIn } from "../web-text";
import type { TaskRow } from "./common";

// 길이 제한은 두지 않는다: 무료 AI는 한 글자만 넘어도 형식 오류가 되므로 받은 뒤에 자른다
const Find = z.object({
  is_web: z.boolean().describe("브라우저에서 보는 화면을 실제로 만들거나 고치는 일이면 true. 기획서·글·서버 코드만이면 false"),
  sites: z.array(z.object({ name: z.string(), url: z.string() })).describe("참고할 실제 사이트. 가장 알맞은 것부터"),
  query: z.string().describe("더 찾아볼 검색어"),
});
const Plan = z.object({
  pick: z.number().int().describe("고른 후보 번호 (1부터)"),
  reason: z.string().describe("이 사이트를 고른 까닭. 대표가 읽을 쉬운 한 문장"),
  look: z.string().describe("그 사이트만의 디자인 특징과 꼭 지킬 숫자(글씨 크기 차이, 여백, 사진 비율, 단추 모양)"),
  colors: z.string().describe("CSS 변수로 쓸 색. 예: --bg #fff; --ink #111; --accent #…"),
  fonts: z.string().describe("그 글꼴과 가장 닮은, 무료로 쓰는 웹폰트 (제목·본문)"),
  sections: z.array(z.string()).describe("첫 화면을 위에서 아래로. 칸마다 배치와 우리 프로젝트에 맞춘 내용"),
  photos: z.array(z.object({ q: z.string(), use: z.string(), shape: z.enum(["wide", "tall", "square"]) })).describe("필요한 사진. q는 영어 검색어 2~4단어"),
});

export type Design = { site: string; url: string; reason: string; opened: boolean; block: string; photos: Photo[]; asks?: PhotoAsk[] };

const NAMED = `대표가 사이트나 브랜드를 말했으면 그 사이트를 첫 번째로 쓰고, 말하지 않았으면 업종·가격대·분위기가 가장 가까운 곳을 고른다`;

async function saved(db: PoolClient, task: TaskRow): Promise<Design | null> {
  const r = (await db.query<{ d: Design }>(
    `SELECT e.content->'design' AS d FROM session_events e JOIN worker_sessions s ON s.id = e.worker_session_id JOIN tasks t ON t.id = s.task_id
      WHERE e.content ? 'design' AND t.project_id = (SELECT project_id FROM tasks WHERE id = $1) ORDER BY e.id DESC LIMIT 1`, [task.id])).rows[0];
  return r?.d ?? null;
}
/** 이 작업에서 마지막으로 정한 디자인 (검수할 때) */
export const designOf = async (db: PoolClient, taskId: string) => (await db.query<{ d: Design }>(
  `SELECT e.content->'design' AS d FROM session_events e JOIN worker_sessions s ON s.id = e.worker_session_id WHERE e.content ? 'design' AND s.task_id = $1 ORDER BY e.id DESC LIMIT 1`, [taskId])).rows[0]?.d ?? null;

export async function planDesign(db: PoolClient, tenantId: string, task: TaskRow, session: string, about: string): Promise<Design | null> {
  const ask = `${task.title}\n${task.brief}`;
  if (!isWebWork(ask)) return null;
  const say = (text: string, design?: Design) => db.query(`INSERT INTO session_events (tenant_id, worker_session_id, type, content) VALUES ($1,$2,'note',$3)`, [tenantId, session, design ? { text, design } : { text }]);

  // 같은 프로젝트에서 이미 정한 사이트가 있으면 이어서 쓴다. 대표가 다른 디자인을 말했을 때만 다시 고른다
  const before = await saved(db, task);
  if (before && !wantsNewRef(task.feedback || ask)) {
    // 지난번에 사진을 못 찾았으면(하루 한도 등) 사진만 다시 찾는다
    if (!before.photos.length && before.asks?.length && (await webSettings(db)).enabled) before.photos = (await findPhotos(before.asks)).photos;
    await say(tx("이 프로젝트에서 정한 참고 사이트를 그대로 따라요: {0}", [before.site]), before);
    return before;
  }

  const want = `# 만들 것\n${ask.slice(0, 2500)}${task.feedback ? `\n\n# 고쳐 달라는 말\n${task.feedback.slice(0, 1200)}` : ""}\n\n# 우리 프로젝트\n${about.slice(0, 1500)}`;
  const found = (await callJSON({
    db, tier: "light", source: "worker", workerSessionId: session, maxTokens: 700, schema: Find,
    system: `너는 웹 디자이너다. 화면을 만들기 전에 참고할 실제 사이트를 찾는다.
- ${NAMED}. 예: 스포츠웨어면 룰루레몬, 알로요가, 나이키, 짐샤크.
- 같은 업종에서 디자인이 좋기로 널리 알려진, 지금도 운영되는 사이트의 공식 첫 화면 주소만 쓴다. 확실하지 않은 주소는 쓰지 않는다.
- 후보는 3~4개.${before ? `\n- 지난번에 참고한 ${before.site}은(는) 대표가 다시 말하지 않았으면 빼고 다른 곳을 고른다.` : ""}`,
    messages: [{ role: "user", content: want }],
  })).data;
  if (!found.is_web) return null;

  const s = await webSettings(db);
  const list: { name: string; url: string }[] = urlsIn(`${task.feedback ?? ""}\n${task.brief}`, 2).map((url) => ({ name: new URL(url).hostname.replace(/^www\./, ""), url }));
  const add = (x: { name: string; url: string }) => { try { const h = new URL(x.url).hostname; if (!list.some((l) => new URL(l.url).hostname === h)) list.push(x); } catch { /* 주소가 아니면 뺀다 */ } };
  found.sites.slice(0, 4).forEach(add);
  const canOpen = s.enabled && (await usedToday(db)) < perDay();
  // 인터넷 전체를 찾는 검색기가 있으면 검색으로도 더 찾아본다 (위키백과에는 쇼핑몰이 없다)
  if (canOpen && engineOf(s) !== "wikipedia" && found.query.trim().length > 1) {
    const hits = await search(db, found.query, { n: 5, taskId: task.id, s }).catch(() => []);
    hits.slice(0, 2).forEach((h) => add({ name: h.title.slice(0, 60), url: h.url }));
  }
  if (!list.length) return null;

  await say(tx("참고할 사이트를 찾아보는 중: {0}", [list.slice(0, 5).map((x) => x.name).join(", ")]));
  const seen: { name: string; url: string; look: Seen | null }[] = [];
  if (canOpen) {
    const got = await Promise.allSettled(list.slice(0, 5).map((x) => lookAt(db, x.url, task.id)));
    for (const [i, g] of got.entries()) {
      if (g.status === "fulfilled") { seen.push({ ...list[i], url: g.value.url, look: g.value }); await say(tx("사이트를 열어 디자인을 살펴봄: {0}", [list[i].name])); }
      else await say(tx("열지 못한 사이트: {0} ({1})", [list[i].name, (g.reason as Error).message.slice(0, 80)]));
    }
  }
  // 하나도 열지 못했으면 널리 알려진 특징으로 만든다. 직접 본 척하지 않는다
  const opts = seen.length ? seen : list.slice(0, 4).map((x) => ({ ...x, look: null }));
  const plan = (await callJSON({
    db, tier: "coding", source: "worker", workerSessionId: session, maxTokens: 2500, schema: Plan,
    system: `너는 웹 디자이너다. 참고 사이트 하나를 골라, 그 디자인을 거의 그대로 우리 화면으로 옮기는 설계도를 쓴다.
- ${NAMED}. 블로그·기사·순위 글은 고르지 않는다.
- 칸 순서, 사진 크기와 비율, 줄마다 카드 수, 여백, 글씨 크기와 굵기, 색의 양, 단추 모양을 그 사이트와 닮게 한다. 흔한 견본 모양(파란 단추, 둥근 그림자 카드, 보라색 그러데이션)으로 바꾸지 않는다.
- 내용은 우리 프로젝트에 맞춘다: 우리 이름, 우리 상품과 메뉴, 새로 쓴 문구. 그 사이트의 이름·로고·상표·고유 상품 이름·광고 문구·사진은 쓰지 않는다.
- 색은 잰 값을 바탕으로 하되 우리 브랜드 색이 정해져 있으면 강조색만 그것으로 바꾼다.
- photos: 첫 화면 큰 사진(wide) 1개, 상품·분류 사진(tall 또는 square) 2~3개. 중요한 것부터, 모두 4개까지. 한 검색어로 여러 장이 온다. 사진 창고에 있을 만한 쉬운 영어 낱말 1~3개로, 마지막 낱말은 물건이나 사람 이름(예: woman running, black leggings, hoodie).${seen.length ? "" : "\n- 이번에는 사이트를 직접 열지 못했다. 널리 알려진 특징만 쓰고, 잰 숫자인 것처럼 쓰지 않는다."}`,
    messages: [{ role: "user", content: `${want}\n\n# 참고 사이트 후보\n${opts.map((o, i) => `## ${i + 1}. ${o.name} (${o.url})\n${o.look?.short ?? "직접 열지 못함"}`).join("\n\n")}` }],
  })).data;
  const it = opts[Math.min(opts.length, Math.max(1, plan.pick)) - 1];
  const { photos, limited } = s.enabled ? await findPhotos(plan.photos) : { photos: [], limited: false };
  if (limited) await say(tx("오늘 무료 사진 찾기 한도를 다 썼어요. 내일 다시 만들면 사진이 들어가요"));
  if (photos.length) await say(tx("무료로 써도 되는 사진 {0}장을 찾음", [photos.length]));

  // 한 번에 조금만 읽는 무료 AI뿐이면 잰 값을 짧게 줘서 화면을 쓸 자리를 남긴다
  const small = (await freeInfo(db)).small;
  const block = `## 디자인 기준: ${it.name}을(를) 거의 그대로 따른다
${plan.look.slice(0, 1000)}
색: ${plan.colors.slice(0, 400)}
글꼴: ${plan.fonts.slice(0, 300)}
첫 화면 순서:
${plan.sections.slice(0, 12).map((x, i) => `${i + 1}. ${x.slice(0, 280)}`).join("\n")}
${it.look ? `\n${it.look.measured ? `${it.name}을(를) 직접 열어 잰 값 (컴퓨터 화면 너비 1440px)` : `${it.name}의 CSS에서 읽은 값`}:\n${small ? it.look.short : it.look.full}\n` : ""}
- 위 숫자와 순서를 지킨다. 다른 페이지도 같은 머리글·글씨·단추·카드를 쓴다.
- ${it.name}의 이름·로고·상표·사진·문구·상품 이름은 쓰지 않는다. 모두 우리 것으로 쓴다.`;
  const d: Design = { site: it.name, url: it.url, reason: plan.reason.slice(0, 400), opened: !!it.look, block, photos, asks: plan.photos.slice(0, 6) };
  await say(tx("참고 사이트로 {0} 고름: {1}", [it.name, d.reason]), d);
  return d;
}

/** 팀원에게 줄 글: 디자인 기준 + 사진 목록 */
export const designBrief = (d: Design) => `\n\n${d.block}\n${d.photos.length ? `
## 쓸 수 있는 사진 (무료, 실제 사진)
${d.photos.map((p, i) => `- photos/${i + 1}.jpg: ${p.use}${p.w && p.h ? ` (${p.w > p.h * 1.15 ? "가로로 긺" : p.h > p.w * 1.15 ? "세로로 긺" : "네모"})` : ""}`).join("\n")}
- <img src="photos/1.jpg">나 background-image: url(photos/1.jpg)처럼 파일 이름을 그대로 쓴다. 번호를 코드로 이어 붙이지 않고("photos/"+n) 상품마다 이름 전체를 적는다. 같은 사진을 여러 상품에 써도 된다.
- 사진은 object-fit: cover로 정한 비율에 맞춘다. 사진 위 글씨가 잘 읽히게 한다.
` : ""}`;

const NAME = /(?:\.{0,2}\/)*(?:(?:assets|images|img|public)\/)?photos\/(\d+)\.(?:jpe?g|png|webp)/g;
/** 짧은 사진 이름 → 진짜 주소. 긴 주소를 AI가 옮겨 적다 틀리지 않게 나중에 바꾼다 */
export const putPhotos = (text: string, ps: Photo[]) => (ps.length ? text.replace(NAME, (all, n: string) => (Number(n) > 0 ? ps[(Number(n) - 1) % ps.length].url : all)) : text);
export const hidePhotos = (text: string, ps: Photo[]) => ps.reduce((t, p, i) => t.split(p.url).join(`photos/${i + 1}.jpg`), text);

/** 결과물 끝에 어떤 사이트를 참고했는지 적는다 */
export function noteDesign(md: string, d: Design) {
  const head = `## ${tx("참고한 디자인")}`, at = md.lastIndexOf(`\n${head}\n`);
  const body = at < 0 ? md : md.slice(0, at);
  // 코드 블록이 끊긴 채 끝났으면 닫고 붙인다
  const open = (body.match(/^```/gm)?.length ?? 0) % 2 === 1;
  return `${body.trimEnd()}${open ? "\n```" : ""}\n\n${head}\n[${d.site.replace(/[[\]]/g, "")}](${d.url})\n\n${d.reason}\n\n${d.opened ? tx("배치와 색, 글씨 모양을 참고했고 로고·사진·문구는 가져오지 않았어요.") : tx("사이트를 직접 열지 못해서 널리 알려진 특징을 참고했어요. 로고·사진·문구는 가져오지 않았어요.")}${d.photos.length ? ` ${tx("사진은 누구나 무료로 쓸 수 있는 사진(CC0)이에요.")}` : ""}\n`;
}

/** 글이 길어 여러 번에 나눠 쓸 때, 앞에서 만든 파일과 모양 이름을 알려 준다 (페이지마다 이름이 달라지지 않게) */
export function siteSoFar(text: string) {
  const files = [...text.matchAll(/^```(?:\w+\s+)?file:(\S+)/gm)].map((m) => m[1]);
  const vars = [...new Set([...text.matchAll(/(--[\w-]+)\s*:\s*([^;}{\n]+)/g)].map((m) => `${m[1]}: ${m[2].trim()}`))].slice(0, 24);
  const cls = [...new Set([...text.matchAll(/^\s*\.([a-z][\w-]*)/gim)].map((m) => m[1]))].slice(0, 90);
  return [files.length && `이미 쓴 파일: ${files.join(", ")} (마지막 파일이 끊긴 자리)`, vars.length && `CSS 변수: ${vars.join("; ")}`, cls.length && `이미 만든 클래스: ${cls.join(" ")}`].filter(Boolean).join("\n");
}

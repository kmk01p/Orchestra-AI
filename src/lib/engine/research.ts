import "server-only";
/**
 * 팀원이 일하기 전에 인터넷에서 찾아보기 (v1.5)
 * 1) 글로 먼저 거른다: 검색·조사·최신·주소가 들어간 일만 (쓸데없는 검색과 AI 비용을 줄임)
 * 2) 가벼운 AI가 검색어 0~3개를 정한다 (실패하면 작업 제목으로)
 * 3) 검색 → 위쪽 결과 사이트를 읽음 → 번호 붙은 자료로 묶어 팀원에게 넘긴다
 * 지시서에 주소가 있으면 그 사이트는 꼭 읽는다.
 */
import type { PoolClient } from "pg";
import { z } from "zod";
import { tx } from "../i18n";
import { callJSON } from "../llm";
import { engineOf, perDay, readPage, search, sourcesBlock, usedToday, webSettings } from "../web";
import { needsMarket, needsWeb, related, urlsIn, type Source } from "../web-text";

const Plan = z.object({ queries: z.array(z.string().min(2).max(120)).max(3) });
const PAGES = 4;
const NO_MARKET = `\n\n## 웹에서 찾은 자료
이번에는 인터넷에서 가격·후기·경쟁사 자료를 찾지 못했다. 참고 파일이나 앞 작업 결과에 있는 것만 사실로 쓴다. 회사 이름, 가격, 수강생 수, 후기, 링크, 확인한 날짜를 지어내지 않는다. 모르는 칸은 [대표 확인 필요]로 두고, 무엇을 어디서 확인하면 되는지 적는다.\n`;

export async function research(db: PoolClient, tenantId: string, task: { id: string; title: string; brief: string }, session: string)
  : Promise<{ text: string; sources: Source[] } | null> {
  const ask = `${task.title}\n${task.brief}`;
  if (!needsWeb(ask)) return null;
  const s = await webSettings(db);
  if (!s.enabled) return null;
  const say = (text: string) => db.query(`INSERT INTO session_events (tenant_id, worker_session_id, type, content) VALUES ($1,$2,'note',$3)`, [tenantId, session, { text }]);
  if ((await usedToday(db)) >= perDay()) { await say(tx("오늘 웹 검색 횟수를 다 써서 검색 없이 해요")); return null; }

  const direct = urlsIn(task.brief, 3);
  let queries: string[] = [];
  try {
    queries = (await callJSON({
      db, tier: "light", source: "worker", workerSessionId: session, maxTokens: 400, schema: Plan,
      system: `작업을 하기 전에 인터넷에서 찾아볼 검색어를 정한다.
- 최신 정보·사실 확인·시장/가격/경쟁사/뉴스처럼 바깥 자료가 필요할 때만 검색어를 1~3개 만든다. 필요 없으면 빈 배열.
- 검색어는 짧게(2~8단어). 한국 일이면 한국어, 해외 자료가 나으면 영어도 쓴다. 오늘 날짜: ${new Date().toISOString().slice(0, 10)}`,
      messages: [{ role: "user", content: ask.slice(0, 3000) }],
    })).data.queries;
  } catch { queries = direct.length ? [] : [task.title.slice(0, 80)]; }
  // 위키백과만 있으면 가격·후기·경쟁사 같은 것은 찾을 수 없다. 엉뚱한 문서를 출처로 달거나 지어내지 않게 솔직히 알린다
  const wiki = engineOf(s) === "wikipedia", market = wiki && needsMarket(ask);
  if (market && !direct.length) {
    await say(tx("지금 검색기는 위키백과뿐이라 가격·후기·경쟁사는 찾을 수 없어요. 더 보기 › 웹 검색에서 무료 검색 키를 넣으면 찾을 수 있어요"));
    return { text: NO_MARKET, sources: [] };
  }
  if (market) queries = [];
  if (!queries.length && !direct.length) return null;

  const urls: string[] = [...direct];
  for (const q of queries.slice(0, 3)) {
    try {
      const found = await search(db, q, { n: 5, taskId: task.id, s });
      const hits = wiki ? found.filter((h) => related(q, h.title)) : found; // 위키백과는 상관없는 문서도 돌려준다
      await say(tx("웹 검색: \"{0}\" (결과 {1}개)", [q, hits.length]));
      for (const h of hits.slice(0, 2)) if (!urls.includes(h.url)) urls.push(h.url);
    } catch (e) { await say(tx("웹 검색 실패: {0}", [(e as Error).message])); break; }
  }
  const pages: { title: string; url: string; text: string }[] = [];
  const got = await Promise.allSettled(urls.slice(0, direct.length + PAGES).map((u) => readPage(db, u, { taskId: task.id, max: 6000 })));
  for (const [i, g] of got.entries()) {
    if (g.status === "fulfilled" && pages.some((p) => p.url === g.value.url)) continue; // 주소가 바뀌어 같은 사이트가 된 경우
    if (g.status === "fulfilled" && g.value.text.trim().length > 80) {
      pages.push(g.value);
      await say(tx("사이트 읽음: {0}", [new URL(g.value.url).hostname]));
    } else {
      await say(tx("사이트를 읽지 못함: {0}", [(() => { try { return new URL(urls[i]).hostname; } catch { return urls[i].slice(0, 60); } })()]));
    }
  }
  return pages.length ? sourcesBlock(pages, 14000) : null;
}

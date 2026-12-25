// 열린 페이지 안에서 도는 자: 눈에 보이는 디자인을 숫자로 잰다 (글·그림은 가져오지 않는다)
module.exports = async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const hex = (c) => { const m = String(c).match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/); if (!m || (m[4] !== undefined && +m[4] < 0.1)) return ""; return "#" + [1, 2, 3].map((i) => Math.round(+m[i]).toString(16).padStart(2, "0")).join(""); };
  const cs = (e) => getComputedStyle(e), box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top + scrollY, w: r.width, h: r.height }; };
  const shown = (e) => { const r = e.getBoundingClientRect(), s = cs(e); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.display !== "none" && +s.opacity > 0.05; };
  const px = (v) => Math.round(parseFloat(v)) || 0;
  const txt = (e) => (e.innerText || "").replace(/\s+/g, " ").trim();
  const bgOf = (e) => { for (let x = e; x; x = x.parentElement) { const c = hex(cs(x).backgroundColor); if (c) return c; } return "#ffffff"; };
  const top = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]);
  const font = (e) => cs(e).fontFamily.split(",")[0].replace(/["']/g, "").trim();
  const type = (e) => { const s = cs(e), size = px(s.fontSize), ls = parseFloat(s.letterSpacing) || 0; return { size, weight: +s.fontWeight || 400, line: s.lineHeight === "normal" ? 0 : +(parseFloat(s.lineHeight) / size).toFixed(2), track: +(ls / size).toFixed(3), upper: s.textTransform === "uppercase" || (/[A-Z]{3}/.test(txt(e)) && txt(e) === txt(e).toUpperCase()), color: hex(s.color), align: s.textAlign === "center" ? "center" : "left", font: font(e) }; };

  // 아래로 내려가며 늦게 뜨는 그림을 불러온다
  const deep = Math.min(document.documentElement.scrollHeight, 9000);
  for (let y = 0; y < deep; y += 800) { scrollTo(0, y); await wait(120); }
  scrollTo(0, 0); await wait(400);

  const body = document.body, W = innerWidth, all = [...body.querySelectorAll("*")].slice(0, 9000).filter(shown);
  const page = txt(body).slice(0, 3000);
  const blocked = all.length < 40 || /access denied|captcha|just a moment|pardon our interruption|verify (that )?you are (a )?human|unusual traffic|request blocked|로봇이 아닙니다/i.test(`${document.title} ${page.slice(0, 600)}`);

  // 색: 넓이(바탕)와 글자 수(글씨)로 잰다. 흔한 색부터
  const bg = new Map(), ink = new Map(), fonts = new Map(), radius = new Map();
  for (const e of all) {
    const s = cs(e), b = box(e), c = hex(s.backgroundColor);
    if (c && b.w * b.h > 400) bg.set(c, (bg.get(c) || 0) + Math.min(b.w * b.h, W * 900));
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join("").length;
    if (own > 1) { const k = hex(s.color); if (k) ink.set(k, (ink.get(k) || 0) + own); fonts.set(font(e), (fonts.get(font(e)) || 0) + own); }
  }

  // 머리글: 맨 위에 붙은 가로로 긴 상자
  const heads = [...document.querySelectorAll("header, [role=banner], nav")].filter((e) => shown(e) && box(e).y < 220 && box(e).w > W * 0.7 && box(e).h < 320).sort((a, b) => box(b).h - box(a).h);
  let header = null;
  if (heads[0]) {
    const h = heads[0], links = [...h.querySelectorAll("a, button")].filter((e) => shown(e) && txt(e) && txt(e).length < 26);
    const logo = [...h.querySelectorAll("a, svg, img")].find((e) => shown(e) && box(e).w > 24 && box(e).w < 340 && (e.matches("a") ? /logo|home|로고/i.test(`${e.className} ${e.getAttribute("aria-label") || ""} ${e.getAttribute("href") || ""}`) || e.getAttribute("href") === "/" : /logo/i.test(`${e.getAttribute("class") || ""} ${e.getAttribute("alt") || ""}`)));
    const mid = logo ? box(logo).x + box(logo).w / 2 : 0;
    header = { h: Math.round(box(h).h), bg: bgOf(h), over: !hex(cs(h).backgroundColor) && !!document.querySelector("main") && box(document.querySelector("main")).y < box(h).y + box(h).h - 10, fixed: /fixed|sticky/.test(cs(h).position), logo: !logo ? "" : mid < W * 0.4 ? "left" : mid > W * 0.6 ? "right" : "center", menus: links.filter((e) => box(e).h < 60).length, nav: links[Math.floor(links.length / 3)] ? type(links[Math.floor(links.length / 3)]) : null, search: !!h.querySelector("input[type=search], input[name*=search i], input[placeholder]"), line: px(cs(h).borderBottomWidth) > 0 };
  }

  // 단추: 바탕이나 테두리가 있는 것만. 많이 쓰인 모양부터
  const btn = new Map();
  for (const e of all) {
    if (!e.matches("a, button, [role=button], input[type=submit]")) continue;
    const s = cs(e), b = box(e), c = hex(s.backgroundColor), line = px(s.borderTopWidth) && hex(s.borderTopColor);
    if (b.h < 28 || b.h > 80 || b.w < 60 || b.w > 460 || !txt(e) || txt(e).length > 34 || (!c && !line)) continue;
    const r = Math.min(px(s.borderTopLeftRadius), 999), t = type(e);
    const v = { bg: c || "transparent", color: t.color, border: line ? `${px(s.borderTopWidth)}px ${hex(s.borderTopColor)}` : "", radius: r >= b.h / 2 - 2 ? "pill" : r, h: Math.round(b.h), padX: px(s.paddingLeft), size: t.size, weight: t.weight, upper: t.upper };
    const k = [v.bg, v.color, v.radius, v.border].join(); const o = btn.get(k); if (o) o.n++; else btn.set(k, { ...v, n: 1 });
  }

  // 카드 줄: 같은 부모 안에서 나란한, 그림이 든 비슷한 크기의 상자들
  const money = /([$€£₩¥]\s?\d|\d[\d,.]*\s?(원|won|usd|krw|€|円))/i;
  let cards = null, best = 0;
  for (const p of all) {
    const kids = [...p.children].filter((k) => shown(k) && box(k).w > 110 && box(k).w < W * 0.62 && k.querySelector("img, picture, video, [style*=background-image]"));
    if (kids.length < 3) continue;
    const bs = kids.map(box), row = bs.filter((b) => Math.abs(b.y - bs[0].y) < 6 && Math.abs(b.w - bs[0].w) < 8);
    if (row.length < 2) continue;
    const priced = kids.filter((k) => money.test(txt(k))).length >= 2, score = (priced ? 1000 : 0) + Math.min(kids.length, 24) * 4 + row.length;
    if (score <= best) continue;
    best = score;
    const k = kids[0], im = [...k.querySelectorAll("img, video, picture")].filter(shown).sort((a, b) => box(b).w * box(b).h - box(a).w * box(a).h)[0], ib = im && box(im), s = cs(k);
    const words = [...k.querySelectorAll("*")].filter((e) => shown(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1));
    const price = words.find((e) => money.test(txt(e))), name = words.filter((e) => e !== price).sort((a, b) => txt(b).length - txt(a).length)[0];
    const real = row.filter((b) => b.x < W && b.x + b.w > 0);
    cards = { cols: real.length, gap: real[1] ? Math.max(0, Math.round(real[1].x - real[0].x - real[0].w)) : 0, edge: Math.max(0, Math.round(real[0].x)), w: Math.round(bs[0].w), ratio: ib ? +(ib.w / ib.h).toFixed(2) : 0, imageBg: im ? bgOf(im) : "", radius: Math.max(px(s.borderTopLeftRadius), im ? px(cs(im).borderTopLeftRadius) : 0), shadow: s.boxShadow !== "none", border: px(s.borderTopWidth) > 0, name: name ? type(name) : null, price: price ? type(price) : null, slides: kids.length > row.length && real.length < kids.length && Math.abs(bs[bs.length - 1].y - bs[0].y) < 6, colors: !!k.querySelector("[class*=swatch i], [class*=color i] img, [aria-label*=color i]") };
  }

  // 위에서 아래로 놓인 큰 칸들
  const main = document.querySelector("main") || body;
  const wide = (e) => shown(e) && box(e).w > W * 0.6 && box(e).h > 60 && cs(e).position !== "fixed" && !heads.includes(e);
  // 페이지 전체를 한 상자로 감싼 사이트가 많다: 너무 긴 상자는 안쪽 칸이 나올 때까지 연다
  const cut = (e, d) => { const kids = [...e.children].filter(wide); return d > 14 || !kids.length || (e !== main && box(e).h < 1500) ? [e] : kids.flatMap((k) => cut(k, d + 1)); };
  const blocks = cut(main, 0);
  const sections = blocks.sort((a, b) => box(a).y - box(b).y).slice(0, 14).map((e) => {
    const b = box(e), ims = [...e.querySelectorAll("img, video, picture")].filter((i) => shown(i) && box(i).w > 90), hd = [...e.querySelectorAll("h1, h2, h3, [class*=title i], [class*=heading i]")].filter((x) => shown(x) && txt(x) && txt(x).length < 90).sort((x, y) => px(cs(y).fontSize) - px(cs(x).fontSize))[0];
    const bigI = ims.sort((x, y) => box(y).w * box(y).h - box(x).w * box(x).h)[0], ib = bigI && box(bigI), ys = ims.map((i) => box(i)).filter((i) => ib && Math.abs(i.y - ib.y) < 30 && i.w > ib.w * 0.6);
    const xs = new Set(ys.map((i) => Math.round(i.x / 12)));
    const hb = hd && box(hd);
    return { h: Math.round(b.h), bg: bgOf(e), full: !!ib && ib.w > W * 0.93, cols: Math.max(1, xs.size), ratio: ib ? +(ib.w / ib.h).toFixed(2) : 0, over: !!(hb && ib && hb.y > ib.y - 4 && hb.y + hb.h < ib.y + ib.h + 4 && hb.x > ib.x - 4 && hb.x < ib.x + ib.w), title: hd ? type(hd) : null, prices: money.test(txt(e)), buttons: [...e.querySelectorAll("a, button")].filter((x) => shown(x) && box(x).h > 30 && (hex(cs(x).backgroundColor) || px(cs(x).borderTopWidth))).length, words: txt(e).length };
  }).filter((x) => x.h > 80);

  const big = (sel) => [...document.querySelectorAll(sel)].filter((e) => shown(e) && txt(e)).sort((a, b) => px(cs(b).fontSize) - px(cs(a).fontSize))[0];
  const h1 = big("h1, h2, [class*=title i], [class*=headline i]"), h2 = [...document.querySelectorAll("h2, h3")].filter((e) => shown(e) && txt(e)).map(type).sort((a, b) => b.size - a.size);
  const p = [...document.querySelectorAll("p, li, span")].filter((e) => shown(e) && txt(e).length > 24)[0];
  const foot = document.querySelector("footer"), links = [...document.querySelectorAll("a[href]")];
  const here = location.hostname.split(".").slice(-2).join(".");
  const list = links.find((a) => { try { const u = new URL(a.href); return u.hostname.endsWith(here) && u.pathname.length > 3 && u.href.split("#")[0] !== location.href.split("#")[0] && /\/(c|w|cat|category|categories|collections?|shop|plp|women|men|products?|goods)([/_-]|$)/i.test(u.pathname) && !/login|account|cart|gift|help|store-?locator|\.pdf/i.test(u.pathname); } catch { return false; } });
  return {
    url: location.href, title: document.title.slice(0, 120), blocked,
    paper: bgOf(body), fonts: top(fonts).slice(0, 3).map((x) => x[0]), areas: top(bg).slice(0, 7).map((x) => x[0]), inks: top(ink).slice(0, 5).map((x) => x[0]),
    header, display: h1 ? type(h1) : null, heading: h2[Math.floor(h2.length / 2)] || null, body: p ? type(p) : type(body),
    buttons: [...btn.values()].sort((a, b) => b.n - a.n).slice(0, 4), cards, sections,
    footer: foot && shown(foot) ? { bg: bgOf(foot), color: hex(cs(foot).color), cols: Math.min(8, foot.querySelectorAll("ul").length) } : null,
    list: list ? list.href : "",
  };
}.toString();

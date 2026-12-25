# 달림 스포츠웨어 쇼핑몰

첫 화면과 상품 목록이에요. 상품과 가격은 예시예요.

```file:index.html
<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>달림</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard/dist/web/static/pretendard.css"><link rel="stylesheet" href="styles.css"></head>
<body>
<header><p class="bar">5만원 이상 무료 배송 (예시)</p><nav><a class="logo" href="index.html">달림</a><a href="shop.html">여성</a><a href="shop.html">남성</a><a href="shop.html">액세서리</a><button id="bag">장바구니 <b id="n">0</b></button></nav></header>
<main>
<section class="hero"><img src="photos/1.jpg" alt="달리는 사람"><div><h1>숨이 차도 가볍게</h1><a class="btn light" href="shop.html">새 상품 보기</a></div></section>
<section class="two"><a href="shop.html"><img src="./photos/4.jpg" alt="요가"><span>천천히 늘리는 날</span></a><a href="shop.html" class="bgtile"><span>멀리 달리는 날</span></a></section>
<section><h2>이번 주 새 상품</h2><div class="four" id="new"></div></section>
<section class="club"><h2>같이 달려요</h2><p>매주 토요일 아침, 한강에서 만나요. (예시)</p><a class="btn" href="shop.html">모임 보기</a></section>
</main><footer><b>달림</b><span>배송 안내</span><span>교환과 반품</span><span>매장 찾기</span></footer>
<script src="app.js"></script></body></html>
```

```file:shop.html
<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><title>달림 여성</title><link rel="stylesheet" href="styles.css"></head>
<body><header><nav><a class="logo" href="index.html">달림</a><a href="shop.html">여성</a><button id="bag">장바구니 <b id="n">0</b></button></nav></header>
<main><section><h2>여성 전체</h2><div class="four" id="new"></div></section></main><script src="app.js"></script></body></html>
```

```file:styles.css
:root{--bg:#fff;--ink:#140f0f;--bone:#efeeec;--line:#d6d6d6}
*{box-sizing:border-box}body{margin:0;font:400 18px/1.4 Pretendard,"Noto Sans KR",sans-serif;color:var(--ink);background:var(--bg)}
a{color:inherit;text-decoration:none}img{display:block;width:100%;object-fit:cover}
header{position:sticky;top:0;z-index:5;background:var(--bg);border-bottom:1px solid var(--line)}
.bar{margin:0;padding:8px;background:var(--ink);color:#fff;font-size:12px;text-align:center}
nav{display:flex;align-items:center;gap:24px;height:56px;padding:0 40px;font-size:16px}nav a:hover{text-decoration:underline;text-underline-offset:6px}.logo{font-size:24px;font-weight:700;margin-right:16px}#bag{margin-left:auto;border:0;background:none;font:inherit}
.hero{position:relative;padding:0}.hero img{height:min(82vh,760px)}.hero div{position:absolute;left:40px;bottom:48px;color:#fff}
h1{margin:0 0 24px;font-size:clamp(44px,7vw,100px);font-weight:400;letter-spacing:-.04em;line-height:1.1}h2{margin:0 0 24px;font-size:40px;font-weight:400;letter-spacing:-.02em}
.btn{display:inline-flex;align-items:center;height:54px;padding:0 24px;border-radius:48px;background:var(--ink);color:#fff;font-size:16px;font-weight:600}.btn.light{background:#fff;color:var(--ink)}.btn:hover{opacity:.85}
section{padding:96px 40px 48px}.two{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:12px 40px 0}.two a{position:relative;aspect-ratio:4/5;overflow:hidden}.two img{height:100%}.two span{position:absolute;left:24px;bottom:24px;color:#fff;font-size:28px}.bgtile{background:#142a0e url(photos/2.jpg) center/cover}
.four{display:grid;grid-template-columns:repeat(4,1fr);gap:32px 12px}.card img{aspect-ratio:4/5;background:var(--bone)}.card p{margin:10px 0 0;font-size:14px}.card button{margin-top:10px;border:1px solid var(--ink);background:none;border-radius:48px;height:40px;padding:0 18px;font:inherit;font-size:14px}.card button:hover{background:var(--ink);color:#fff}
.club{margin-top:48px;background:var(--bone)}footer{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;padding:48px 40px;background:var(--bone);font-size:14px}
@media(max-width:700px){nav,.hero div{padding:0 16px}.hero div{left:0}.two,.four{grid-template-columns:1fr 1fr}section{padding:56px 16px 24px}.two{padding:12px 16px 0}footer{grid-template-columns:1fr 1fr}}
```

```file:app.js
const items=[["바람막이 달리기 재킷",89000,"photos/4.jpg"],["붙잡아 주는 하이라이즈 레깅스",69000,"photos/5.jpg"],["가벼운 메시 반팔",39000,"photos/6.jpg"],["넉넉한 기모 후드",79000,"/photos/7.jpg"]];
const bag=JSON.parse(localStorage.getItem("bag")||"[]"),n=document.getElementById("n");n.textContent=bag.length;
document.getElementById("new").innerHTML=items.map((x,i)=>`<article class="card"><img src="${x[2]}" alt="${x[0]}"><p>${x[0]}</p><p>${x[1].toLocaleString()}원</p><button data-i="${i}">담기</button></article>`).join("");
document.addEventListener("click",e=>{const b=e.target.closest("[data-i]");if(!b)return;bag.push(+b.dataset.i);localStorage.setItem("bag",JSON.stringify(bag));n.textContent=bag.length});
```

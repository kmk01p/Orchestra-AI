# 하루옷장 쇼핑몰 화면

첫 화면과 장바구니가 이어지는 예시입니다. `index.html`을 여세요.

```bash
# 파일 열기
open index.html
```

```file:index.html
<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><title>하루옷장</title><link rel="stylesheet" href="./styles.css">
<script defer src="js/app.js"></script></head>
<body><h1>하루옷장</h1><div id="list"></div><a id="cartlink" href="cart.html?from=home">장바구니 <b id="n">0</b></a>
<button id="ext" onclick="window.location.href='https://example.com/'">바깥</button><a id="gone" href="about.html">소개</a>
<div id="flex" class="flex">x</div></body></html>
```

### js/app.js

```js
const ITEMS = [{ id: 1, name: "린넨 셔츠", price: 39000 }, { id: 2, name: "와이드 팬츠", price: 52000 }];
const cart = JSON.parse(localStorage.getItem("cart") || "[]");
document.getElementById("list").innerHTML = ITEMS.map((x) => `<button class="add" data-id="${x.id}">${x.name} 담기</button><img alt="${x.name}" src="img/${x.id}.jpg">`).join("");
const count = () => { document.getElementById("n").textContent = cart.length; };
document.querySelectorAll(".add").forEach((b) => b.addEventListener("click", () => { cart.push(+b.dataset.id); localStorage.setItem("cart", JSON.stringify(cart)); count(); }));
count();
```

**styles.css**
```css
body { font-family: sans-serif; background: rgb(250, 240, 230); }
.add { background: rgb(20, 30, 40); color: #fff; }
```

```html cart.html
<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><title>장바구니</title><link rel="stylesheet" href="styles.css"></head>
<body><h1>장바구니</h1><p id="sum"></p><p id="from"></p><p id="info"></p><button id="home" onclick="location.href = 'index.html'">처음으로</button>
<form id="f"><input name="q" value="a"><button id="pay">주문</button></form>
<script type="module">
import { total } from "./js/price.js";
const cart = JSON.parse(localStorage.cart || "[]");
document.getElementById("sum").textContent = total(cart) + "원";
document.getElementById("from").textContent = new URLSearchParams(window.location.search).get("from");
fetch("data/info.json").then((r) => r.json()).then((d) => { document.getElementById("info").textContent = d.msg; });
</script></body></html>
```

```js
// js/price.js
const P = { 1: 39000, 2: 52000 };
export const total = (c) => c.reduce((n, id) => n + P[id], 0);
```

```json data/info.json
{ "msg": "3만 원 이상 무료 배송" }
```

수정할 때는 `styles.css`에서 이 부분만 바꾸면 돼요.
```css
.add { color: red; }
```

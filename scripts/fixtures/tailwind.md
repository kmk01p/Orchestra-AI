# 견본

모양 견본 셋입니다.

```html index.html
<!DOCTYPE html><html><head><title>v3</title><script src="https://cdn.tailwindcss.com"></script>
<script>tailwind.config = { theme: { extend: { colors: { brand: "rgb(1, 2, 3)" } } } }</script></head>
<body><div id="a" class="bg-brand p-4">a</div><script>setTimeout(() => { const d = document.createElement("div"); d.id = "late"; d.className = "bg-" + "green-500"; d.textContent = "late"; document.body.append(d); }, 300);</script></body></html>
```

```html v4.html
<!DOCTYPE html><html><head><title>v4</title><script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
<style type="text/tailwindcss">@theme { --color-brand: rgb(4, 5, 6); }</style></head><body><div id="b" class="bg-brand p-4">b</div></body></html>
```

```html bad.html
<!DOCTYPE html><html><head><title>bad</title><link rel="stylesheet" href="bad.css"></head><body><div id="c" class="box">c</div></body></html>
```

```css bad.css
@tailwind base;
@tailwind utilities;
.box { @apply p-4 no-such-class; background: rgb(7, 8, 9); }
```

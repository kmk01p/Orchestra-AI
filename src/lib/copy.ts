/**
 * 복사하기. 브라우저가 새 방식(navigator.clipboard)을 막는 경우가 있다:
 * http://내컴퓨터주소 로 열었을 때, 창이 뒤에 있을 때, 일부 앱 속 브라우저. 그때는 옛 방식으로 한 번 더 한다.
 * html을 함께 주면 엑셀·워드에 붙여 넣을 때 표가 표로 들어간다.
 */
export async function copyText(text: string, html?: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      if (html && typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([text], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
      } else await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* 옛 방식으로 */ }
  let put = false;
  const onCopy = (e: ClipboardEvent) => {
    e.clipboardData?.setData("text/plain", text);
    if (html) e.clipboardData?.setData("text/html", html);
    e.preventDefault(); e.stopPropagation(); put = !!e.clipboardData;
  };
  const back = document.activeElement as HTMLElement | null;
  const ta = document.createElement("textarea");
  ta.value = text; ta.readOnly = true;
  ta.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0";
  document.body.appendChild(ta);
  ta.focus(); ta.select(); ta.setSelectionRange(0, text.length);
  document.addEventListener("copy", onCopy, true);
  try { return document.execCommand("copy") && put; } catch { return false; }
  finally { document.removeEventListener("copy", onCopy, true); ta.remove(); back?.focus?.(); }
}

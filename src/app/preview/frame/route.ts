import { PHOTO_HOSTS } from "@/lib/photo-hosts";

// 결과물 실행 화면이 도는 빈 칸. 앱이 보내 준 HTML을 그대로 그린다.
// sandbox라서 앱의 화면·쿠키·데이터에는 손댈 수 없고, 아무 데도 연결(fetch)하거나 폼을 보낼 수 없다.
// 바깥에서 받아 오는 것은 널리 쓰는 공개 라이브러리·글꼴·견본 사진 주소만 허락한다.
const CDN = "https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://code.jquery.com https://esm.sh";
const CSP = [
  "sandbox allow-scripts allow-forms allow-modals",
  "default-src 'none'",
  `script-src 'unsafe-inline' 'unsafe-eval' data: blob: ${CDN}`,
  `style-src 'unsafe-inline' https://fonts.googleapis.com ${CDN}`,
  `font-src data: https://fonts.gstatic.com ${CDN}`,
  `img-src data: blob: https://images.unsplash.com https://plus.unsplash.com https://picsum.photos https://fastly.picsum.photos https://placehold.co https://via.placeholder.com https://dummyimage.com ${PHOTO_HOSTS.join(" ")} ${CDN}`,
  "media-src data: blob:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
].join("; ");
const HTML = `<!DOCTYPE html><meta charset="utf-8"><script>addEventListener("message",function(e){if(e.source!==parent||!e.data||typeof e.data.html!=="string")return;var h=e.data.html;document.open();document.write(h);document.close()});parent.postMessage({orch:"frame"},"*")</script>`;

export const dynamic = "force-static";
export function GET() {
  return new Response(HTML, { headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": CSP, "x-frame-options": "SAMEORIGIN", "cache-control": "no-cache" } });
}

import { lookup } from "node:dns/promises";
import { privateIp } from "./web-text";
import { HttpError } from "./http";
import { isLocal } from "./mode";

// 여러 사람이 함께 쓰는 서버에서 '내부 주소'를 막는다 (서버가 남의 내부망을 대신 부르는 것 방지). 혼자 쓰는 설치형은 켜도 된다.
export const privateUrlsAllowed = () => process.env.ALLOW_PRIVATE_AI_URLS === "1" || isLocal() || process.env.NODE_ENV !== "production";
const INSIDE = /^(localhost|.*\.localhost|.*\.local|.*\.internal|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::|\[?f[cd]|\[?fe80)/i;

/** 사용자가 적은 주소가 서버에서 불러도 되는 주소인지 확인하고 돌려준다 */
export function checkUrl(raw: string): string {
  let u: URL;
  try { u = new URL(raw); } catch { throw new HttpError(400, "주소 모양이 아니에요. https:// 로 시작하는 주소를 적어 주세요."); }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new HttpError(400, "주소 모양이 아니에요. https:// 로 시작하는 주소를 적어 주세요.");
  if (!privateUrlsAllowed() && (u.protocol !== "https:" || INSIDE.test(u.hostname)))
    throw new HttpError(400, "이 서버에서는 내부 주소(내 컴퓨터 등)를 쓸 수 없어요. https 공개 주소를 적어 주세요. (직접 설치한 서버라면 ALLOW_PRIVATE_AI_URLS=1)");
  return u.toString();
}

/** 주소를 부르기 직전에 한 번 더 확인하는 fetch (이름은 바깥 주소인데 안쪽을 가리키는 것까지 막는다) */
export async function guardedFetch(input: string | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(checkUrl(String(input)));
  if (!privateUrlsAllowed()) {
    const at = await lookup(url.hostname.replace(/^\[|\]$/g, ""), { all: true });
    if (at.some((a) => privateIp(a.address))) throw new HttpError(400, "이 서버에서는 내부 주소를 쓸 수 없어요.");
  }
  return fetch(url, init);
}

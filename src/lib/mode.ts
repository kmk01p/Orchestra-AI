/**
 * 어떻게 쓰는 앱인지 (AUTH_MODE)
 * - local (기본): 내 컴퓨터에서 혼자 쓴다. 로그인·회원가입이 없고, 이 컴퓨터에서 온 요청만 받는다.
 * - accounts: 여러 사람이 쓰는 공개 서버. 회원가입·로그인이 있다 (docker-compose.prod.yml).
 */
export const isLocal = () => process.env.AUTH_MODE !== "accounts";
/** 새 프로젝트의 기본 언어 */
export const defaultLang = () => process.env.ORCH_DEFAULT_LANG || "en";

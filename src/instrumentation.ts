// Next.js 서버가 켜질 때 한 번 실행된다. 기본값: 웹 서버 안에서 엔진도 같이 돌린다(서버 1대로 충분).
// 규모가 커지면 ENGINE_INLINE=false 로 끄고 `npm run worker` 를 별도 서버로 돌리면 된다.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { checkEnv } = await import("./lib/env");
  checkEnv();
  if (process.env.ENGINE_INLINE !== "false") {
    const { startEngine } = await import("./lib/engine/runner");
    startEngine();
  }
}

// Next.js 서버가 켜질 때 한 번 실행된다. 기본값: 웹 서버 안에서 엔진도 같이 돌린다(서버 1대로 충분).
// 규모가 커지면 ENGINE_INLINE=false 로 끄고 `npm run worker` 를 별도 서버로 돌리면 된다.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { checkEnv } = await import("./lib/env");
  checkEnv();
  // 실행파일판: 화면이 뜨기 전에 내장 DB를 열어 두고, 앱을 끌 때 안전하게 닫는다
  if (process.env.ORCH_DATA_DIR) {
    const { openEmbeddedDb } = await import("./lib/db-open");
    const db = await openEmbeddedDb();
    const close = () => { db.close().catch(() => {}).finally(() => process.exit(0)); };
    process.once("SIGTERM", close); process.once("SIGINT", close);
    (process as unknown as { parentPort?: { on: (e: string, f: (m: { data: unknown }) => void) => void } }).parentPort?.on("message", (m) => { if (m.data === "close") close(); });
  }
  await (await import("./lib/ai/local")).localState(); // 내 컴퓨터 AI를 받아 두었는지 미리 알아 둔다
  if (process.env.ENGINE_INLINE !== "false") {
    const { startEngine } = await import("./lib/engine/runner");
    startEngine();
  }
}

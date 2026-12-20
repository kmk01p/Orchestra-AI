// 별도 서버에서 엔진만 돌릴 때: npm run worker  (웹 서버는 ENGINE_INLINE=false)
import { checkEnv } from "../src/lib/env";
import { startEngine } from "../src/lib/engine/runner";
checkEnv();
startEngine();

// 검사용 모델 창고: 내 컴퓨터에 받아 둔 모델 파일을 Hugging Face 처럼 내준다 (이어받기, 느리게, 끊김, 망가진 파일 흉내)
//   node scripts/model-server.mjs 4600 /모델폴더     앱은 ORCH_MODELS_BASE=http://127.0.0.1:4600 으로 켠다
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { basename, join } from "node:path";
let mode = { speed: 0, cut: 0, bad: false }; const seen = [];
createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  if (u.pathname === "/_mode") { for (const [k, v] of u.searchParams) mode[k] = JSON.parse(v); return res.end(JSON.stringify(mode)); }
  if (u.pathname === "/_seen") return res.end(JSON.stringify(seen));
  const f = join(process.argv[3], basename(u.pathname));
  if (!existsSync(f)) { res.statusCode = 404; return res.end(); }
  const size = statSync(f).size, from = Number(req.headers.range?.match(/bytes=(\d+)-/)?.[1] ?? 0);
  seen.push(from);
  res.writeHead(from ? 206 : 200, { "content-length": size - from, "accept-ranges": "bytes", ...(from ? { "content-range": `bytes ${from}-${size - 1}/${size}` } : {}) });
  let sent = 0;
  for await (const b of createReadStream(f, { start: from, highWaterMark: 1 << 20 })) {
    if (res.destroyed) return;
    if (mode.bad) { b[0] ^= 255; mode.bad = false; }
    if (!res.write(b)) await new Promise((r) => { res.once("drain", r); res.once("close", r); });
    sent += b.length;
    if (mode.cut && sent > mode.cut) { mode.cut = 0; return res.destroy(); }
    if (mode.speed) await new Promise((r) => setTimeout(r, (b.length / mode.speed) * 1000));
  }
  res.end();
}).listen(Number(process.argv[2] ?? 4600), "127.0.0.1");

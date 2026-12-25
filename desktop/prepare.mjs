// 실행파일에 넣을 서버 묶음 만들기: next build 결과(.next/standalone) + 화면 파일 + DB 표 만들기 파일 → desktop/build/server
import { cpSync, existsSync, mkdirSync, rmSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..");
const from = join(root, ".next", "standalone"), to = join(here, "build", "server");
if (!existsSync(join(from, "server.js"))) { console.error("Run `npm run build` in the main folder first."); process.exit(1); }
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
// 실행에 쓰는 것만 골라 담는다 (비밀값 파일이나 옛 실행파일이 따라 들어오지 않게)
for (const f of [".next", "node_modules", "server.js", "package.json"]) cpSync(join(from, f), join(to, f), { recursive: true, dereference: true, filter: (p) => !/[\\/]\.env/.test(p) });
rmSync(join(to, ".next", "static"), { recursive: true, force: true });
cpSync(join(root, ".next", "static"), join(to, ".next", "static"), { recursive: true });
cpSync(join(root, "db", "migrations"), join(to, "db", "migrations"), { recursive: true });
// DB 확장 중 쓰지 않는 것은 뺀다
const lite = join(to, "node_modules", "@electric-sql", "pglite", "dist");
for (const f of readdirSync(lite)) if (f.endsWith(".tar.gz") && f !== "pgcrypto.tar.gz") rmSync(join(lite, f));
// 그림 줄이기 도구(sharp)는 쓰지 않고, 컴퓨터 종류마다 파일이 달라서 뺀다 (맥·윈도우 어디서나 같은 묶음)
for (const m of ["@img", "sharp"]) rmSync(join(to, "node_modules", m), { recursive: true, force: true });
cpSync(join(here, "icon.png"), join(here, "build", "icon.png"));
console.log("desktop/build/server ready");

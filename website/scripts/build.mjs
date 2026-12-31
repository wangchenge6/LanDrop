// 组装 Workers Assets 部署目录 dist/（public 原样拷贝）
import { cpSync, mkdirSync, rmSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUB = join(ROOT, "public");
const DIST = join(ROOT, "dist");

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });
cpSync(PUB, DIST, { recursive: true });

function count(dir) {
  let n = 0;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    n += statSync(p).isDirectory() ? count(p) : 1;
  }
  return n;
}

console.log(`dist/ 就绪: ${count(DIST)} 个文件`);

import { readdir, readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
const dir = process.argv[2] ?? "dist/assets";
const files = (await readdir(dir)).filter((name) => /\.(js|css)$/.test(name));
if (!files.length)
  throw new Error("Build the storefront before analyzing its assets.");
const rows = await Promise.all(
  files.map(async (file) => {
    const bytes = await readFile(join(dir, file));
    return { file, bytes: bytes.length, gzipBytes: gzipSync(bytes).length };
  }),
);
console.table(rows.sort((a, b) => b.gzipBytes - a.gzipBytes));

/**
 * Write .br and .gz siblings for every text asset in dist.
 *
 * Compressing once at build time beats compressing on every request: the server streams a file it
 * already has, brotli gets quality 11 instead of the quality 6 a request budget allows, and the CPU
 * cost disappears from the request path entirely. A variant is only written when it is actually
 * smaller than the original.
 */
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const DIST_DIR = path.resolve("dist");
const COMPRESSIBLE = /\.(js|mjs|css|html|json|svg|txt|webmanifest|xml)$/i;
const SKIP_BELOW_BYTES = 1024;

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else files.push(full);
  }
  return files;
}

async function main() {
  let original = 0;
  let compressed = 0;
  let count = 0;

  for (const file of await walk(DIST_DIR)) {
    if (!COMPRESSIBLE.test(file)) continue;
    const size = (await stat(file)).size;
    if (size < SKIP_BELOW_BYTES) continue;
    const body = await readFile(file);

    const brotli = brotliCompressSync(body, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: 11,
        [constants.BROTLI_PARAM_SIZE_HINT]: body.length,
      },
    });
    const gzip = gzipSync(body, { level: 9 });

    if (brotli.length < body.length) await writeFile(`${file}.br`, brotli);
    if (gzip.length < body.length) await writeFile(`${file}.gz`, gzip);

    original += body.length;
    compressed += Math.min(brotli.length, gzip.length);
    count += 1;
  }

  const ratio = original > 0 ? (100 - (compressed / original) * 100).toFixed(1) : "0";
  console.log(
    `precompressed ${count} files: ${(original / 1024).toFixed(0)} KB -> ${(compressed / 1024).toFixed(0)} KB (${ratio}% smaller)`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

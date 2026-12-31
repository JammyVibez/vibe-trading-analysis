/**
 * Re-encode the source photography to WebP at the sizes the UI actually paints.
 *
 * The originals are 0.5-0.7 MB JPEGs that ship on the landing and welcome screens, so they land in
 * the critical path. WebP at these widths is roughly a tenth of the bytes for the same perceived
 * quality. Run with `npm run optimize:images`; the output is committed, so builds never depend on it.
 */
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const IMAGES_DIR = path.resolve("src/assets/images");
const SMALL_WIDTH = 640;
const QUALITY = 76;

async function main() {
  const files = (await readdir(IMAGES_DIR)).filter((f) => /\.(jpe?g|png)$/i.test(f));
  let before = 0;
  let after = 0;

  for (const file of files) {
    const source = path.join(IMAGES_DIR, file);
    const sourceBytes = (await stat(source)).size;
    before += sourceBytes;
    const base = file.replace(/\.(jpe?g|png)$/i, "");
    const meta = await sharp(source).metadata();
    const sourceWidth = meta.width ?? SMALL_WIDTH;

    // -full keeps the source width so nothing is ever upscaled into a bigger file.
    const full = path.join(IMAGES_DIR, `${base}-full.webp`);
    await sharp(source).webp({ quality: QUALITY, effort: 6 }).toFile(full);
    let smallest = (await stat(full)).size;

    if (sourceWidth > SMALL_WIDTH) {
      const small = path.join(IMAGES_DIR, `${base}-${SMALL_WIDTH}.webp`);
      await sharp(source)
        .resize({ width: SMALL_WIDTH, withoutEnlargement: true })
        .webp({ quality: QUALITY, effort: 6 })
        .toFile(small);
      smallest = Math.min(smallest, (await stat(small)).size);
    }

    after += smallest;
    const fullBytes = (await stat(path.join(IMAGES_DIR, `${base}-full.webp`))).size;
    const saved = (100 - (smallest / sourceBytes) * 100).toFixed(1);
    console.log(
      `${file} ${(sourceBytes / 1024).toFixed(0)} KB -> full ${(fullBytes / 1024).toFixed(0)} KB, ${SMALL_WIDTH}w ${(smallest / 1024).toFixed(0)} KB webp (${saved}% smaller)`
    );
  }

  console.log(
    `\ntotal ${(before / 1024 / 1024).toFixed(2)} MB -> ${(after / 1024 / 1024).toFixed(2)} MB at the smallest width`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

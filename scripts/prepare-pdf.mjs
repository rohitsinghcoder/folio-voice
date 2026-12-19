import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const folder = new URL("../public/pdfjs/", import.meta.url);
await mkdir(folder, { recursive: true });
// PDF.js and its worker must use the same version. Serve both as native
// modules so browser workers and webpack don't compete to initialize them.
for (const file of ["pdf.min.mjs", "pdf.worker.min.mjs"]) {
  await copyFile(
    require.resolve("pdfjs-dist/build/" + file),
    new URL(file, folder),
  );
}

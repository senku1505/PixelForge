// Serve the text reader from this site, so nothing is loaded from a third party.
import { cpSync, mkdirSync } from "node:fs";

const modules = new URL("../node_modules/", import.meta.url);
const target = new URL("../public/ocr/", import.meta.url);
const files = [
  "tesseract.js/dist/worker.min.js",
  ...["", "-simd", "-relaxedsimd"].map((kind) => `tesseract.js-core/tesseract-core${kind}-lstm.wasm.js`),
  ...["eng", "fra", "spa", "deu"].map((l) => `@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`),
];
mkdirSync(target, { recursive: true });
for (const file of files) cpSync(new URL(file, modules), new URL(file.split("/").at(-1), target));

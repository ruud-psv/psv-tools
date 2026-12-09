// Zet de bestanden voor tekstherkenning (Tesseract) in public/ocr, zodat de
// browser ze van PSV Tools zelf laadt en niet van een CDN. Draait vanzelf
// voor `npm run dev` en `npm run build`. De map staat in .gitignore.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const doel = join(process.cwd(), "public", "ocr");
mkdirSync(doel, { recursive: true });

const tesseract = dirname(require.resolve("tesseract.js/package.json"));
const core = dirname(require.resolve("tesseract.js-core/package.json"));
const taal = dirname(require.resolve("@tesseract.js-data/eng/package.json"));

const bestanden = [
  [join(tesseract, "dist", "worker.min.js"), "worker.min.js"],
  // Alleen de LSTM-varianten: de worker kiest zelf welke de browser aankan.
  ...["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"].map((n) => [join(core, n), n]),
  // De compacte "best_int"-variant: 3 MB, even goed voor korte codes.
  [join(taal, "4.0.0_best_int", "eng.traineddata.gz"), "eng.traineddata.gz"],
];
for (const [van, naar] of bestanden) copyFileSync(van, join(doel, naar));
console.log(`OCR-bestanden klaargezet in public/ocr (${bestanden.length})`);

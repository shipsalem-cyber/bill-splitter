// Copies the receipt reader's files into public/ocr so the app never contacts another site.
import { copyFileSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';

const files = [
  'tesseract.js/dist/worker.min.js',
  'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
  '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
  '@tesseract.js-data/tha/4.0.0_best_int/tha.traineddata.gz',
];
mkdirSync('public/ocr', { recursive: true });
for (const f of files) copyFileSync(join('node_modules', f), join('public/ocr', basename(f)));

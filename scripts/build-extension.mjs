import { build } from 'esbuild';
import fs from 'node:fs';
await build({entryPoints:['src/extension/background.ts'],outdir:'dist',bundle:true,format:'esm',target:'chrome141',minify:true});
// Vite copies public/ into dist/. Keep both upstream notices in the package.
for (const name of ['youtube-digest', 'bilibili-digest']) {
  fs.accessSync(`dist/${name}-LICENSE.txt`);
}
for (const file of ['beautiful-mermaid/LICENSE','entities/LICENSE','elkjs/LICENSE.md']) {
  fs.copyFileSync('node_modules/'+file,'dist/'+file.replace('/','-')+'.txt');
}
console.log('Chrome extension ready: dist/');
fs.mkdirSync('dist/ocr',{recursive:true});
for(const file of ['tesseract.js/dist/worker.min.js','tesseract.js-core/tesseract-core-simd-lstm.wasm.js','@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz']){
  fs.copyFileSync('node_modules/'+file,'dist/ocr/'+file.split('/').pop());
}
for(const pkg of ['tesseract.js','tesseract.js-core'])fs.copyFileSync('node_modules/'+pkg+(pkg==='tesseract.js'?'/LICENSE.md':'/LICENSE'),'dist/ocr/'+pkg+'-LICENSE.txt');


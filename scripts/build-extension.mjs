import { build } from 'esbuild';
import fs from 'node:fs';
await build({entryPoints:['src/extension/background.ts'],outdir:'dist',bundle:true,format:'esm',target:'chrome141',minify:true});
fs.copyFileSync('vendor/youtube-digest/LICENSE','dist/YOUTUBE-DIGEST-LICENSE.txt');
console.log('Chrome extension ready: dist/');

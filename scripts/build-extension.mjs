import { build } from 'esbuild';
import fs from 'node:fs';
await build({entryPoints:['src/extension/background.ts'],outdir:'dist',bundle:true,format:'esm',target:'chrome141',minify:true});
await build({entryPoints:['src/extension/content.ts'],outdir:'dist',bundle:true,format:'iife',target:'chrome141',minify:false});
fs.copyFileSync('vendor/youtube-digest/LICENSE','dist/YOUTUBE-DIGEST-LICENSE.txt');
console.log('Chrome extension ready: dist/');

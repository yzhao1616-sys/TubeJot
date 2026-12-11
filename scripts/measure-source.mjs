import fs from 'node:fs';
import {execFileSync} from 'node:child_process';

const baseline=process.argv[2]||'66976bf';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:8*1024*1024});
const code=p=>/^(?:src|public)\//.test(p)&&!p.startsWith('src/services/digest/')&&/\.(?:[cm]?jsx?|tsx?|css|html)$/.test(p);
const before=git('ls-tree','-rz','--name-only',baseline).split('\0').filter(code);
const after=[...new Set(git('ls-files','-co','--exclude-standard','-z').split('\0'))].filter(p=>code(p)&&fs.existsSync(p));
const own=p=>/^(?:src|public)\//.test(p)&&!p.startsWith('src/services/digest/');
function count(files,read){return files.reduce((result,p)=>{const text=read(p).replaceAll('\r\n','\n');result.files++;result.bytes+=Buffer.byteLength(text);result.nonWhitespace+=text.replace(/\s/g,'').length;return result;},{files:0,bytes:0,nonWhitespace:0});}
function compare(filter){const a=count(before.filter(filter),p=>git('show',`${baseline}:${p}`)),b=count(after.filter(filter),p=>fs.readFileSync(p,'utf8'));return{before:a,after:b,bytesReduction:1-b.bytes/a.bytes,nonWhitespaceReduction:1-b.nonWhitespace/a.nonWhitespace};}
console.log(JSON.stringify({baseline,scope:'Own runtime: src/ and public/ only, excluding src/services/digest/. Includes newly extracted helpers. Excludes third-party code, tests, scripts, docs, dependencies and build output. CRLF normalized to LF.',ownRuntime:compare(own),ownLogic:compare(p=>own(p)&&/\.[cm]?[jt]sx?$/.test(p)),ownStyles:compare(p=>own(p)&&p.endsWith('.css')),ownMarkup:compare(p=>own(p)&&p.endsWith('.html'))},null,2));

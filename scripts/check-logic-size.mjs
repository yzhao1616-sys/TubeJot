import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import ts from 'typescript';
import assert from 'node:assert/strict';

const git=(...args)=>execFileSync('git',args,{encoding:'utf8'});
// Independently include all JSON under src, so moving sample text cannot satisfy the target.
const baseline=process.argv[2]||'66976bf';
function count(base){
  const paths=new Set((base?git('ls-tree','-rz','--name-only',base):git('ls-files','-co','--exclude-standard','-z')).split('\0'));
  const totals={bytes:0,nonWhitespace:0,withoutDemo:0,withoutText:0};
  for(const path of paths){
    if(!/^(src|public)\/.*\.[cm]?[jt]sx?$/.test(path)&&!/^src\/.*\.json$/.test(path))continue;
    if(path.startsWith('src/services/digest/')||(!base&&!fs.existsSync(path)))continue;
    const s=(base?git('show',base+':'+path):fs.readFileSync(path,'utf8')).replaceAll('\r\n','\n');
    const size=s.replace(/\s/g,'').length;
    totals.bytes+=Buffer.byteLength(s);
    totals.nonWhitespace+=size;
    if(!['src/demo.ts','src/sample.json'].includes(path))totals.withoutDemo+=size;
    const source=ts.createSourceFile(path,s,ts.ScriptTarget.Latest,true);
    let text=0;
    function visit(n){
      if(ts.isStringLiteralLike(n)||ts.isJsxText(n)||ts.isTemplateLiteralToken(n))text+=n.getText().replace(/\s/g,'').length;
      ts.forEachChild(n,visit);
    }
    visit(source);
    totals.withoutText+=size-text;
  }
  return totals;
}
const before=count(baseline),after=count();
for(const name in before){
  const reduction=100-100*after[name]/before[name];
  console.log(name,before[name],after[name],reduction.toFixed(3)+'%');
  if(name==='nonWhitespace')assert.ok(reduction>=30,'Business source including sample data must shrink by at least 30%');
}

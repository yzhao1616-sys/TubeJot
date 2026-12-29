import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, put } from '../src/storage/db';
import { claim, clearDraft, Conflict, connectLocal, drafts, heartbeat, LostLease, preserve, readNote, resumableDraft, saveNote, withNoteLock } from '../src/storage/notes';
import { excerptMarkdown, headings, initialNote, parseTime, videoId } from '../src/utils';
import { demoVideo } from '../src/demo';
import { groupTranscriptEntries } from '../src/services/digest/grouping';
import { parseLooseJson, validateAndFixTimestamps } from '../src/services/digest/upstream';
import {nativeChapters} from '../src/services/youtube';

beforeAll(()=>{
  const queues=new Map<string,Promise<unknown>>();
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request:(name:string,work:()=>Promise<unknown>)=>{
    const next=(queues.get(name)||Promise.resolve()).catch(()=>{}).then(work);queues.set(name,next);return next;
  }}}});
});
beforeEach(async()=>{const d=await db();for(const name of ['data','leases','notes','drafts','assets'])await d.clear(name);});

describe('Markdown and excerpt integrity',()=>{
  const segments=[{id:'one',start:10,end:15,text:'The original idea.'},{id:'two',start:15,end:25,text:'Another idea.'}];
  const translations={one:'原始想法。',two:'另一个想法。'};
  it.each(['original','zh','bilingual'] as const)('freezes %s excerpts independently of later language or transcript changes',async language=>{
    const text=excerptMarkdown('aircAruvnKk',segments,language,translations);const owner=await claim('note','one');
    await saveNote('note',text,undefined,owner!);
    const saved=await readNote('note');expect(saved?.markdown).toBe(text);
    expect(saved?.markdown.includes('The original idea.')).toBe(language!=='zh');
    expect(saved?.markdown.includes('原始想法。')).toBe(language!=='original');
    expect(saved?.markdown).toContain('[!quote]');expect(saved?.markdown).toContain('t=10s');
  });
  it('does not silently insert partial translations',()=>expect(()=>excerptMarkdown('aircAruvnKk',segments,'bilingual',{one:'译文'})).toThrow('Translate'));
  it('preserves unknown Obsidian syntax exactly through storage',async()=>{
    const markdown='---\ncustom: "x: y"\nvideo_id: abc\n---\n\n[[My Note#Heading|Alias]]\n\n> [!custom]+ Folded\n> Text\n\n$$x^2$$\n%% private %%\n^block-id\n==mark==\n';
    const token=await claim('obsidian','owner');await saveNote('obsidian',markdown,undefined,token!);expect((await readNote('obsidian'))?.markdown).toBe(markdown);
  });
  it('finds headings without treating fenced code as chapters',()=>expect(headings('# One\n```md\n## Not a heading\n```\n## Two').map(x=>x.title)).toEqual(['One','Two']));
  it('creates free notes without inventing chapters',()=>expect(initialNote(demoVideo,[],'original')).toContain('## My notes'));
  it('keeps the export scaffold but excludes it from the chapter index',()=>{const text=initialNote(demoVideo,[{title:'First section',timestamp:'0:00',timestampSeconds:0,summary:''}],'original');expect(text).toContain('source: https://www.youtube.com/watch');expect(text).toContain('![](https://www.youtube.com/watch');expect(text).toContain('<!-- tubejot:video-info -->');expect(headings(text).map(h=>h.title)).toEqual(['0:00 First section']);});
});

describe('single editor and stale writes',()=>{
  it('clears only the draft acknowledged by a completed save',async()=>{
    await preserve('video','video:owner','newer input','Unsaved changes');
    await clearDraft('video','video:owner','older saved input');
    expect((await drafts('video'))[0].markdown).toBe('newer input');
    await clearDraft('video','video:owner','newer input');expect(await drafts('video')).toEqual([]);
  });
  it('resumes a newer draft only against the same saved content, including pending Vault notes',()=>{
    const record={markdown:'Saved in browser',updatedAt:10,revision:1,pendingVault:true,vaultBase:'Vault base'};
    const draft={markdown:'Latest typing',savedAt:20,owner:'video:old',reason:'Page unloaded',baseKnown:true,base:'Vault base',savedBase:'Saved in browser'};
    expect(resumableDraft([draft],record)).toBe(draft);
    expect(resumableDraft([{...draft,savedBase:'Different saved note'}],record)).toBeUndefined();
    expect(resumableDraft([{...draft,savedAt:5}],record)).toBeUndefined();
    expect(resumableDraft([{...draft,baseKnown:false}],record)).toBeUndefined();
    expect(resumableDraft([draft],{...record,vaultConflict:'External edit'})).toBeUndefined();
  });
  it('automatically reloads a complete version when a known stale copy contains only a subset of its lines',()=>{
    const record={markdown:'## First\n\n## Second',pendingVault:true,vaultBase:'## First\nMy notes\n\n## Second\nMore notes',updatedAt:20,revision:1};
    const previous={markdown:record.vaultBase,reason:'Last synced Vault note',savedAt:20,owner:'video:vault-base'};
    const stale={markdown:record.markdown,reason:'Editing taken over by another view',savedAt:10,owner:'video:stale'};
    expect(resumableDraft([previous,stale],record)).toBe(previous);
    expect(resumableDraft([previous],record)).toBeUndefined();
    expect(resumableDraft([previous,stale],{...record,markdown:'## First\nNew separate edit\n## Second'})).toBeUndefined();
    expect(resumableDraft([{...stale,markdown:'A different new draft',savedAt:21},previous,stale],record)).toBeUndefined();
  });
  it('grants only one view edit access, then fences stale callbacks after takeover',async()=>{
    const first=await claim('video','first');expect(first).toBeTruthy();expect(await claim('video','second')).toBeNull();
    await saveNote('video','version 1',undefined,first!);
    await preserve('video','video:first','uncommitted work','Takeover');
    const second=await withNoteLock('video',()=>claim('video','second',true));
    await saveNote('video','version 2','version 1',second!);
    await expect(saveNote('video','STALE','version 1',first!)).rejects.toBeInstanceOf(LostLease);
    expect((await readNote('video'))?.markdown).toBe('version 2');
    expect((await drafts('video'))[0].markdown).toBe('uncommitted work');expect(await heartbeat('video',first!)).toBe(false);
  });
  it('serializes a racing write and transfer and prevents later old writes',async()=>{
    const a=await claim('racing','a');
    const delayed=saveNote('racing','written before transfer',undefined,a!);
    const b=withNoteLock('racing',()=>claim('racing','b',true));
    await delayed;const token=await b;await saveNote('racing','new owner','written before transfer',token!);
    await expect(saveNote('racing','late old callback','written before transfer',a!)).rejects.toBeInstanceOf(LostLease);
  });
  it('detects content conflicts rather than trusting last-modified times',async()=>{
    const token=await claim('conflict','a');await saveNote('conflict','external content',undefined,token!);
    await expect(saveNote('conflict','local draft','old content',token!)).rejects.toBeInstanceOf(Conflict);
    expect((await readNote('conflict'))?.markdown).toBe('external content');
  });
  it('permits recovery after a crashed editor lease expires',async()=>{
    await claim('expired','a');const d=await db();await d.put('leases',{owner:'a',epoch:'expired',expires:0},'expired');expect(await claim('expired','b')).toBeTruthy();
  });
});

describe('upstream compatibility and safe input',()=>{
  it('reads chapter timestamps from a full YouTube description and strips separators',()=>{expect(nativeChapters('Video description\n0:00 - Introduction\n1:03 – Next topic').map(c=>({title:c.title,seconds:c.timestampSeconds}))).toEqual([{title:'Introduction',seconds:0},{title:'Next topic',seconds:63}]);});
  it('preserves the complete Digest Overview schema and rejects invalid timestamps',()=>{
    const result=validateAndFixTimestamps(parseLooseJson('```json\n{"chapters":[{"title":"Valid","summary":"Summary","timestampSeconds":12},{"title":"Bad","timestampSeconds":999}],"keyQuotes":[{"quote":"A quote","timestampSeconds":20}],"keyMoments":[12,999],}\n```'),100);
    expect(Object.keys(result).sort()).toEqual(['chapters','keyMoments','keyQuotes']);expect(result.chapters).toHaveLength(1);expect(result.chapters[0]?.timestamp).toBe('0:12');expect(result.keyMoments).toEqual([12]);expect(result.keyQuotes[0]?.quote).toBe('A quote');
  });
  it('uses upstream paragraph grouping while preserving start times',()=>{const segments=groupTranscriptEntries([{text:'Hello world.',start:10,duration:2},{text:'Another complete thought about how neurons learn to transform information into useful representations.',start:12,duration:8}]);expect(segments[0].start).toBe(10);expect(segments.map(s=>s.text).join(' ')).toContain('Another complete thought');});
  it.each([['https://youtu.be/aircAruvnKk?t=20','aircAruvnKk'],['https://www.youtube.com/watch?v=aircAruvnKk&list=anything','aircAruvnKk'],['https://evil.test/watch?v=aircAruvnKk',null],['javascript:alert(1)',null]])('parses %s', (input,expected)=>expect(videoId(input)).toBe(expected));
  it('supports hour searches without accepting invalid seconds',()=>{expect(parseTime('1:02:05')).toBe(3725);expect(parseTime('2:99')).toBeNull();});
});

describe('attachment migration and write ownership',()=>{
  it('cannot change storage, including attachments, after takeover',async()=>{
    const old=(await claim('switch','first'))!;
    await claim('switch','second',true);
    await expect(connectLocal('switch','![image](tubejot-assets/missing.png)',old)).rejects.toBeInstanceOf(LostLease);
    expect(await (await db()).get('data','binding:switch')).toBeUndefined();
  });
  it('leaves the current note and storage in place when an attachment is missing',async()=>{
    const dbHandle=await db(),lease=(await claim('switch','owner'))!;
    await saveNote('switch','before',undefined,lease);
    await put('binding:switch',{mode:'local'});
    await expect(connectLocal('switch','![image](tubejot-assets/missing.png)',lease)).rejects.toThrow('Restore missing screenshots');
    expect((await readNote('switch'))?.markdown).toBe('before');
    expect(await dbHandle.get('data','binding:switch')).toEqual({mode:'local'});
  });
  it('moves the attachment and note into local storage together',async()=>{
    const store=await db(),lease=(await claim('switch','owner'))!;
    const text='![image](tubejot-assets/frame.png)';
    await store.put('assets',{name:'frame.png',blob:new Blob(['data']),time:42},'switch:frame.png');
    await connectLocal('switch',text,lease);
    expect(await store.get('data','binding:switch')).toEqual({mode:'local'});
    expect((await readNote('switch'))?.markdown).toBe(text);
    expect(await (await store.get('assets','switch:frame.png')).blob.text()).toBe('data');
  });
});

import {generateStudyNotes,originals,type Original} from '../src/services/studyNotes';
import {startNotebook} from '../src/storage/notes';
import {defaultSettings} from '../src/models';

describe('AI originals are separate from editable notes',()=>{
  const id=demoVideo.id;
  const segments=[{id:'1',text:'Course',start:12}];
  const request=(replace?:Original)=>generateStudyNotes(id,demoVideo,segments,false,replace);
  const reply=(content:string,finish_reason='stop')=>Response.json({choices:[{message:{content},finish_reason}]});
  it('deduplicates simultaneous requests and overwrites only the confirmed original',async()=>{
    const mock=vi.spyOn(globalThis,'fetch').mockImplementation(async()=>reply('Notes '+mock.mock.calls.length));
    try{
      await put('settings',{...defaultSettings,aiApiKey:'secret-test-key'});
      const [a,b]=await Promise.all([request(),request()]);
      expect(a).toEqual(b);
      expect(mock).toHaveBeenCalledTimes(1);
      await Promise.all([request(a),request(a)]);
      expect(mock).toHaveBeenCalledTimes(2);
      await put('settings',defaultSettings);
      expect((await request()).markdown).toBe('Notes 2');
      expect(JSON.stringify(await originals(id))).not.toContain('secret-test-key');
      expect((await originals(id)).length).toBe(1);
      expect(await readNote(id)).toBeUndefined();
    }finally{mock.mockRestore();}
  });
  it('separates model, language, transcript and video and never caches truncated output',async()=>{
    const mock=vi.spyOn(globalThis,'fetch').mockImplementation(async()=>reply('Full'));
    try{
      const settings={...defaultSettings,aiApiKey:'mock'};
      await put('settings',settings);
      const first=await request();
      await expect(generateStudyNotes(id,demoVideo,segments,true)).rejects.toThrow('原稿已变更');
      const second=await generateStudyNotes(id,demoVideo,segments,true,first);
      await expect(request(first)).rejects.toThrow('原稿已变更');
      const third=await generateStudyNotes(id,demoVideo,[{...segments[0],text:'Updated'}],false,second);
      await generateStudyNotes('demo:'+id,demoVideo,segments,false);
      await put('settings',{...settings,aiModel:'another'});
      const latest=await request(third);
      expect(mock).toHaveBeenCalledTimes(5);
      mock.mockResolvedValueOnce(reply('Incomplete','length'));
      await expect(request(latest)).rejects.toThrow('incomplete');
      expect((await request()).markdown).toBe('Full');
      expect(await originals(id)).toEqual([latest]);
      expect(await originals('demo:'+id)).toHaveLength(1);
    }finally{mock.mockRestore();}
  });
  it('migrates the latest legacy original only after success, leaving older records untouched',async()=>{
    await put('settings',{...defaultSettings,aiApiKey:'mock'});
    const old={markdown:'Legacy',created:100,original:true,model:'prev',fingerprint:'old'};
    await put('study:v1:'+id+':old:100',old);
    await put('study:v1:'+id+':old',{...old,created:200,markdown:'Last'});
    const [last,archive]=await originals(id);
    const mock=vi.spyOn(globalThis,'fetch').mockResolvedValueOnce(reply('partial','length')).mockResolvedValueOnce(reply('New'));
    try{
      await expect(request(last)).rejects.toThrow('incomplete');
      expect(await originals(id)).toEqual([last,archive]);
      const latest=await request(last);
      expect(await originals(id)).toEqual([latest,archive]);
      expect(latest.markdown).toBe('New');
    }finally{mock.mockRestore();}
  });
  it('links chapter and subtopic starts, rejecting invented times and preserving code and quotes',async()=>{
    await put('settings',{...defaultSettings,aiApiKey:'mock'});
    const video={...demoVideo,duration:8000,nativeChapters:[{title:'Neural network I/O',timestamp:'1:01:02',timestampSeconds:3662,summary:''}]};
    const cues=[{start:3660.5,text:'Training'},{start:3663.7,text:'Inputs'},{start:3668,text:'Outputs'}];
    const code='~~~python\n- literal [01:01:03]\n~~~\n> AI 补充 [01:01:08]';
    const mock=vi.spyOn(globalThis,'fetch').mockResolvedValue(reply(
      '### 神经网络 I/O [01:01:02]\n- 输入 [01:01:03]\n  - **输出** [01:01:08]\n- 无依据 [01:01:06]\n'+code));
    try{
      const {markdown}=await generateStudyNotes(id,video,cues,false);
      const input=JSON.parse(String(mock.mock.calls[0][1]?.body)).messages[1].content;
      expect(input).toContain('[01:01:02] Neural network I/O');
      expect(input).toContain('[01:01:03] Inputs\n[01:01:08] Outputs');
      expect(markdown).toContain('### 神经网络 I/O [01:01:02](https://www.youtube.com/watch?v='+id+'&t=3662s)');
      expect(markdown).toContain('- 输入 [01:01:03](https://www.youtube.com/watch?v='+id+'&t=3663s)');
      expect(markdown).toContain('  - **输出** [01:01:08](https://www.youtube.com/watch?v='+id+'&t=3668s)');
      expect(markdown).not.toContain('01:01:06');
      expect(markdown).toContain(code);
    }finally{mock.mockRestore();}
  });
  it('keeps dense lecture text and native chapter boundaries when limiting prompt timestamps',async()=>{
    await put('settings',{...defaultSettings,aiApiKey:'mock'});
    const video={...demoVideo,duration:10800,nativeChapters:nativeChapters('1:00:03 Neural network I/O')};
    const cues=Array.from({length:2401},(_,i)=>({start:3600+i,text:'cue'+i}));
    const mock=vi.spyOn(globalThis,'fetch').mockResolvedValue(reply(
      '### I/O [01:00:03]\n- Input [01:00:04]\n- Output [01:00:06]\n- End [01:40:00]'));
    try{
      const {markdown}=await generateStudyNotes(id,video,cues,false);
      const input=JSON.parse(String(mock.mock.calls[0][1]?.body)).messages[1].content;
      expect(input).toContain('[01:00:00] cue0 cue1 cue2 cue3\n[01:00:04] cue4');
      expect(input).toContain('[01:40:00] cue2400');
      expect(markdown).toContain('&t=3603s)');
      expect(markdown).toContain('&t=3604s)');
      expect(markdown).not.toContain('01:00:06');
      expect(markdown).toContain('&t=6000s)');
    }finally{mock.mockRestore();}
  });
  it('never starts over an empty saved note, a pending draft, timestamp choice or Vault binding',async()=>{
    const lease=(await claim(id,'writer'))!;
    const store=await db();
    await store.put('notes',{markdown:'',revision:1,updatedAt:1},id);
    expect(await startNotebook(id,lease,'generated')).toBe(false);
    await store.delete('notes',id);
    await preserve(id,id+':pending','unfinished','draft');
    expect(await startNotebook(id,lease,'generated')).toBe(false);
    await clearDraft(id,id+':pending','unfinished');
    await put('binding:'+id,{mode:'vault'});
    expect(await startNotebook(id,lease,'generated')).toBe(false);
    await put('binding:'+id,{mode:'local'});
    expect(await startNotebook(id,lease)).toBe(true);
    expect(await startNotebook(id,lease,'generated')).toBe(false);
    expect(await readNote(id)).toBeUndefined();
  });
  it('refuses stale leases and competing initializations',async()=>{
    const first=(await claim(id,'writer'))!;
    const second=(await claim(id,'other',true))!;
    await expect(startNotebook(id,first,'outdated')).rejects.toBeInstanceOf(LostLease);
    expect(await Promise.all([startNotebook(id,second,'initial'),startNotebook(id,second,'replacement')])).toEqual([true,false]);
    expect((await readNote(id))?.markdown).toBe('initial');
  });
});

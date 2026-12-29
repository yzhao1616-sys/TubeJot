import {afterEach,expect,it,vi} from 'vitest';
import {scan} from '../src/services/biliOcr';
import {sourceCommand} from '../src/services/youtube';
import {watchUrl} from '../src/utils';

vi.mock('../src/services/youtube',()=>({sourceCommand:vi.fn()}));
vi.mock('tesseract.js',()=>({
  PSM:{SINGLE_BLOCK:6},
  createWorker:async()=>({
    setParameters:vi.fn(),terminate:vi.fn(),
    recognize:async(text:string)=>({data:{confidence:90,text}})
  })
}));
afterEach(()=>{vi.unstubAllGlobals();vi.resetAllMocks()});

const id='bili-BV1Cw411q7wm-p41';
function player(){
  const tab={url:watchUrl(id)};
  const state={playing:true,time:1,duration:3};
  vi.mocked(sourceCommand).mockImplementation(async(_tab,action,_id,time)=>{
    if(action==='pause')state.playing=false;
    if(action==='play')state.playing=true;
    if(action==='seek')state.time=time!;
    return {...state} as Awaited<ReturnType<typeof sourceCommand>>;
  });
  const executeScript=vi.fn(async({args})=>{
    state.time=args[1];
    return [{result:state.time<2?'LLMs interact':'with external datasets.'}];
  });
  vi.stubGlobal('chrome',{runtime:{getURL:()=>''},tabs:{get:async()=>tab},scripting:{executeScript}});
  return {state,tab};
}
it('merges repeated frames and restores playback',async()=>{
  const {state}=player();
  const result=await scan(id,1,3,new AbortController().signal,()=>{});
  expect(result.raw.map(c=>c.text)).toEqual(['LLMs interact','with external datasets.']);
  expect(state).toMatchObject({playing:true,time:1});
});
it('cancels without returning a partial transcript',async()=>{
  const {state}=player();
  const job=new AbortController();
  await expect(scan(id,1,3,job.signal,()=>job.abort())).rejects.toMatchObject({name:'AbortError'});
  expect(state).toMatchObject({playing:true,time:1});
});

import {beforeAll,describe,expect,it,vi} from 'vitest';
import {build} from 'esbuild';
import {createContext,runInContext} from 'node:vm';

let contentScript:string;
beforeAll(async()=>{const result=await build({entryPoints:['src/extension/content.ts'],bundle:true,write:false,format:'iife',target:'chrome141',minify:true});contentScript=result.outputFiles[0].text;});
function page(){
  const messages=new Set<(...args:any[])=>unknown>();
  const runtime={id:'tubejot-test',sendMessage:vi.fn(),onMessage:{addListener:vi.fn((f:(...args:any[])=>unknown)=>messages.add(f)),removeListener:vi.fn((f:(...args:any[])=>unknown)=>messages.delete(f))}};
  const timers={setTimeout:vi.fn(),setInterval:vi.fn()};const navigation=vi.fn();
  const location={href:'https://www.youtube.com/watch?v=aircAruvnKk'};
  const context=createContext({URL,chrome:{runtime},location,innerWidth:1200,innerHeight:800,document:{title:'Video - YouTube',querySelector:()=>null,addEventListener:navigation},...timers});
  const install=()=>runInContext(contentScript,context);const stop=()=>runInContext('globalThis.__tubejotDisposeBridge?.()',context);
  install();return{runtime,context,location,messages,timers,navigation,install,stop};
}
describe('content-script lifetime after extension reload',()=>{
  it('never starts timers or sends runtime messages, including after URL changes',()=>{
    const p=page();p.location.href='https://www.youtube.com/watch?v=LPZh9BOjkQs';p.runtime.id='';
    expect(p.timers.setTimeout).not.toHaveBeenCalled();expect(p.timers.setInterval).not.toHaveBeenCalled();expect(p.navigation).not.toHaveBeenCalled();expect(p.runtime.sendMessage).not.toHaveBeenCalled();
  });
  it('ignores commands after runtime identity disappears and cleans up safely',()=>{
    const p=page();const receive=[...p.messages][0],reply=vi.fn();p.runtime.id='';expect(()=>receive({type:'TUBEJOT_PLAYER'},null,reply)).not.toThrow();expect(reply).not.toHaveBeenCalled();expect(p.messages.size).toBe(0);
  });
  it('catches an invalidated runtime getter and invalidated listener cleanup',()=>{
    const p=page();const receive=[...p.messages][0];Object.defineProperty(p.runtime,'id',{get:()=>{throw new Error('Extension context invalidated.');}});p.runtime.onMessage.removeListener.mockImplementation(()=>{throw new Error('Extension context invalidated.');});expect(()=>receive({type:'TUBEJOT_PLAYER'},null,vi.fn())).not.toThrow();expect(runInContext('globalThis.__tubejotBridgeInstalled',p.context)).toBe(false);
  });
  it('catches a response port invalidated between checking runtime and replying',()=>{
    const p=page();const receive=[...p.messages][0];expect(()=>receive({type:'TUBEJOT_PLAYER'},null,()=>{throw new Error('Extension context invalidated.');})).not.toThrow();expect(p.messages.size).toBe(0);
  });
  it('repeated injection registers one receiver and returns the current URL video',()=>{
    const p=page();p.install();expect(p.messages.size).toBe(1);p.location.href='https://www.youtube.com/watch?v=LPZh9BOjkQs';const reply=vi.fn();[...p.messages][0]({type:'TUBEJOT_PLAYER'},null,reply);expect(reply).toHaveBeenCalledWith(expect.objectContaining({video:expect.objectContaining({id:'LPZh9BOjkQs'})}));
  });
  it('stale callbacks cannot destroy a replacement bridge',()=>{
    const p=page();const old=[...p.messages][0];p.stop();p.install();expect(p.messages.size).toBe(1);old({type:'TUBEJOT_PLAYER'},null,vi.fn());expect(p.messages.size).toBe(1);expect(runInContext('globalThis.__tubejotBridgeInstalled',p.context)).toBe(true);
  });
  it('rejects commands for a different video instead of controlling it',()=>{
    const p=page(),reply=vi.fn();[...p.messages][0]({type:'TUBEJOT_PLAYER',videoId:'LPZh9BOjkQs',action:'seek',time:10},null,reply);expect(reply).toHaveBeenCalledWith({error:expect.stringContaining('different video')});
  });
  it('does not escape a synchronous error when registering in an already invalidated context',()=>{
    const p=page();p.stop();p.runtime.onMessage.addListener.mockImplementation(()=>{throw new Error('Extension context invalidated.');});expect(p.install).not.toThrow();expect(runInContext('globalThis.__tubejotBridgeInstalled',p.context)).toBe(false);
  });
});

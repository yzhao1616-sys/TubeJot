import {describe,expect,it,vi} from 'vitest';
import {createContext,runInContext} from 'node:vm';
import {pageCommand} from '../src/services/youtube';

function page(){
  const id='aircAruvnKk',url='https://www.youtube.com/watch?v='+id;
  const video={currentTime:3,paused:true,duration:100,play:vi.fn(async()=>{}),pause:vi.fn(),getBoundingClientRect:()=>({toJSON:()=>({width:640,height:360,x:0,y:10})})};
  const player={getPlayerResponse:vi.fn(()=>({videoDetails:{videoId:id,title:'Canonical title',lengthSeconds:'101'}}))};
  const document={title:'DOM - YouTube',getElementById:()=>player,querySelector:(q:string)=>q.startsWith('video')?video:null};
  const location={href:url};
  const context=createContext({location,document,innerWidth:1200,innerHeight:800});
  const execute=(action='state',time=0)=>runInContext('('+pageCommand.toString()+')',context)(url,id,action,time);
  return {video,player,location,context,execute};
}

describe('Stateless YouTube commands after reload',()=>{
  it('works in a fresh document without timers, listeners or extension APIs',()=>{
    const p=page();expect(p.execute()).toMatchObject({time:3,rect:{width:640,height:360},viewport:{width:1200}});
    expect(p.player.getPlayerResponse).not.toHaveBeenCalled();
  });
  it('does not access a stale chrome runtime',()=>{
    const p=page();Object.defineProperty(p.context,'chrome',{get(){throw new Error('Extension context invalidated.');}});
    expect(p.execute('identify').video.title).toBe('Canonical title');
  });
  it('needs no response port or global bridge even on repeated calls',()=>{
    const p=page();const keys=Object.keys(p.context);p.execute();p.execute();expect(Object.keys(p.context)).toEqual(keys);
  });
  it('never controls a new document when navigation races the tab lookup',()=>{
    const p=page();p.location.href+='&other=1';expect(p.execute('seek',20)).toBeNull();expect(p.video.currentTime).toBe(3);
  });
  it('does not use canonical fields belonging to another video',()=>{
    const p=page();p.player.getPlayerResponse.mockReturnValue({videoDetails:{videoId:'LPZh9BOjkQs',title:'Stale',lengthSeconds:'30'}});
    expect(p.execute('identify').video).toMatchObject({title:'DOM',duration:100});
  });
  it('uses DOM identity when the page player is still loading',()=>{
    const p=page();p.player.getPlayerResponse.mockImplementation(()=>{throw new Error('not ready');});
    expect(p.execute('identify').video.title).toBe('DOM');
  });
  it('seeks once, clamps negatives, and rejects nonfinite positions',()=>{
    const p=page();expect(p.execute('seek',35).time).toBe(35);expect(p.execute('seek',NaN).time).toBe(35);expect(p.execute('seek',-1).time).toBe(0);
  });
  it('issues each playback action once and tolerates rejected play promises',()=>{
    const p=page();p.video.play.mockRejectedValue(new Error('blocked'));p.execute('play');p.execute('pause');
    expect(p.video.play).toHaveBeenCalledTimes(1);expect(p.video.pause).toHaveBeenCalledTimes(1);
  });
});

import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {sidebarSource} from '../src/services/sidebar';
import {identifySource} from '../src/services/youtube';
vi.mock('../src/services/youtube',()=>({identifySource:vi.fn()}));
const video={id:'aircAruvnKk',title:'Known video',author:'Author',description:'',duration:100};
const handoff=()=>({tabId:7,videoId:video.id,video,language:'bilingual',time:37,createdAt:Date.now()});
let stored:ReturnType<typeof handoff>|undefined;
beforeEach(()=>{vi.clearAllMocks();stored=handoff();vi.mocked(identifySource).mockResolvedValue(null);vi.stubGlobal('chrome',{runtime:{getURL:(path:string)=>`chrome-extension://tubejot/${path}`},storage:{session:{get:async()=>({'tubejot:handoff':stored})}}});});
afterEach(()=>vi.unstubAllGlobals());
describe('workspace to sidebar identity handoff',()=>{
 it('shows the same video and language before the workspace tab navigates',async()=>{
  expect(await sidebarSource({id:7,url:`chrome-extension://tubejot/index.html?v=${video.id}`})).toMatchObject({video,tabId:7,language:'bilingual',time:37});
  expect(await sidebarSource({id:7,pendingUrl:`https://www.youtube.com/watch?v=${video.id}`})).toMatchObject({video,tabId:7});
  expect(await sidebarSource({id:7})).toMatchObject({video,tabId:7});
  expect(await sidebarSource({id:7,url:`https://www.youtube.com/watch?v=${video.id}`,status:'loading'})).toMatchObject({video,tabId:7});
  expect(identifySource).not.toHaveBeenCalled();
 });
 it('keeps the known title while the new YouTube document is still loading',async()=>{
  vi.mocked(identifySource).mockResolvedValue({video:{...video,title:'Loading video…'},time:0,playing:false,rect:null,viewport:{width:0,height:0},url:`https://www.youtube.com/watch?v=${video.id}`});
  expect((await sidebarSource({id:7,url:`https://www.youtube.com/watch?v=${video.id}`}))?.video.title).toBe('Known video');
 });
 it('never attaches a handoff to another tab, video or extension',async()=>{
  expect(await sidebarSource({id:8,url:`chrome-extension://tubejot/index.html?v=${video.id}`})).toBeNull();
  expect(await sidebarSource({id:7,url:'https://www.youtube.com/watch?v=LPZh9BOjkQs'})).toBeNull();
  expect(await sidebarSource({id:7,url:`chrome-extension://other/index.html?v=${video.id}`})).toBeNull();
 });
 it('ignores expired state and prefers the currently detected video',async()=>{
  stored!.createdAt-=61000;expect(await sidebarSource({id:7,url:`chrome-extension://tubejot/index.html?v=${video.id}`})).toBeNull();
  const current={...video,id:'LPZh9BOjkQs',title:'Another video'};
  vi.mocked(identifySource).mockResolvedValue({video:current,time:0,playing:false,rect:null,viewport:{width:0,height:0},url:`https://www.youtube.com/watch?v=${current.id}`});
  expect((await sidebarSource({id:7,url:`https://www.youtube.com/watch?v=${current.id}`}))?.video).toEqual(current);
 });
});

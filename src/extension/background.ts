import { videoId } from '../utils';
import { identifySource, sourceCommand } from '../services/youtube';
import {sidebarSource} from '../services/sidebar';
let handoffWrite:Promise<void>|undefined;
chrome.runtime.onInstalled.addListener(()=>{ void chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}); });
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(sender.id!==chrome.runtime.id)return;
  if(message?.type==='TUBEJOT_ACTIVE_SOURCE'){
    void(async()=>{await handoffWrite?.catch(()=>{});const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});return tab?sidebarSource(tab):null;})().then(respond).catch(e=>respond({error:e.message}));return true;
  }
  if(message?.type==='TUBEJOT_SOURCE_COMMAND'){
    void sourceCommand(message.tabId,message.action,message.videoId,message.time).then(respond).catch(e=>respond({error:e.message}));return true;
  }
});
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(sender.id!==chrome.runtime.id||message?.type!=='TUBEJOT_TO_WORKSPACE')return;
  void(async()=>{
    const tab=await chrome.tabs.get(message.tabId);
    if(!tab.url||videoId(tab.url)!==message.videoId)throw new Error('The source video changed. Reopen TubeJot from your video.');
    const params=new URLSearchParams({v:message.videoId,t:String(Math.max(0,Number(message.time)||0)),lang:message.language});
    await chrome.tabs.update(message.tabId,{url:chrome.runtime.getURL(`index.html?${params}`)});
    await chrome.sidePanel.close({tabId:message.tabId}).catch(()=>chrome.sidePanel.close({windowId:tab.windowId}));
    return {ready:true};
  })().then(respond).catch(e=>respond({error:e.message}));return true;
});
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(sender.id!==chrome.runtime.id||message?.type!=='TUBEJOT_OPEN_SIDEBAR')return;
  if(!sender.tab?.id){respond({error:'Open Sidebar View from a workspace tab.'});return;}
  // Called immediately from the click message, before any awaited save/read.
  if(message.video?.id!==message.videoId){respond({error:'The workspace video is missing. Reopen the video before changing views.'});return;}
  const handoff=handoffWrite=chrome.storage.session.set({'tubejot:handoff':{videoId:message.videoId,video:message.video,language:message.language,time:message.time,tabId:sender.tab.id,createdAt:Date.now()}});
  const opening=chrome.sidePanel.open({tabId:sender.tab.id});
  void Promise.all([handoff,opening]).then(()=>respond({ready:true})).catch(e=>respond({error:e.message}));return true;
});
// YouTube requires embedder identification. Chrome omits HTTP Referer for
// extension pages. Scope the app-ID header to this workspace's embed frame only.
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(sender.id!==chrome.runtime.id||message?.type!=='TUBEJOT_PLAYER_SETUP')return;
  const tabId=sender.tab?.id;
  if(!tabId){respond({error:'Player setup requires a workspace tab.'});return;}
  void chrome.declarativeNetRequest.updateSessionRules({removeRuleIds:[100000+tabId],addRules:[{
    id:100000+tabId,priority:1,
    condition:{tabIds:[tabId],urlFilter:'|https://www.youtube.com/embed/',resourceTypes:[chrome.declarativeNetRequest.ResourceType.SUB_FRAME]},
    action:{type:chrome.declarativeNetRequest.RuleActionType.MODIFY_HEADERS,requestHeaders:[{header:'referer',operation:chrome.declarativeNetRequest.HeaderOperation.SET,value:`https://${chrome.runtime.id}/`}]},
  }]}).then(()=>respond({ready:true})).catch(e=>respond({error:e.message}));return true;
});
chrome.tabs.onRemoved.addListener(tabId=>{void chrome.declarativeNetRequest.updateSessionRules({removeRuleIds:[100000+tabId]});});
async function broadcastActive(tabId:number){
  try{
    const tab=await chrome.tabs.get(tabId);if(!tab.active||!tab.url?.startsWith('https://www.youtube.com/'))return;
    const current=(await identifySource(tabId))?.video;
    if(current){const stored=await chrome.storage.session.get('tubejot:handoff');const handoff=stored['tubejot:handoff'] as {tabId:number;videoId:string;language:string}|undefined;await chrome.runtime.sendMessage({type:'TUBEJOT_ACTIVE_VIDEO',tabId,video:current,language:handoff?.tabId===tabId&&handoff?.videoId===(current as {id:string}).id?handoff.language:undefined});}
  }catch{/* A loading or closed source tab is handled by the player's visible state. */}
}
chrome.tabs.onActivated.addListener(({tabId})=>{void broadcastActive(tabId);});
const videoUpdates=new Map<number,ReturnType<typeof setTimeout>>();
chrome.tabs.onUpdated.addListener((tabId,change)=>{
  if(!change.url&&!change.title&&change.status!=='complete')return;
  clearTimeout(videoUpdates.get(tabId));
  videoUpdates.set(tabId,setTimeout(()=>{videoUpdates.delete(tabId);void broadcastActive(tabId);},500));
});
chrome.tabs.onRemoved.addListener(tabId=>{clearTimeout(videoUpdates.get(tabId));videoUpdates.delete(tabId);});
let lastCapture=0;
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || message?.type !== 'TUBEJOT_CAPTURE') return;
  void (async()=>{
    const [active] = await chrome.tabs.query({active:true, currentWindow:true});
    if (!active?.id || active.id !== message.tabId) throw new Error('Keep the video tab active while taking a screenshot.');
    const before = active.url;
    if(Date.now()-lastCapture<650)throw new Error('Please wait a moment before taking another screenshot.');
    lastCapture=Date.now();
    const data = await chrome.tabs.captureVisibleTab(active.windowId, {format:'png'});
    const [after] = await chrome.tabs.query({active:true,windowId:active.windowId});
    if (after?.id !== active.id || after.url !== before) throw new Error('The tab changed during capture. The screenshot was discarded.');
    return {data};
  })().then(respond).catch(e=>respond({error:e.message})); return true;
});

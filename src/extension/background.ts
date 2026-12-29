import {ensure,externalVideo,videoId,watchUrl} from '../utils';
import {sourceCommand} from '../services/youtube';
import {sidebarSource} from '../services/sidebar';

const {runtime,tabs,sidePanel,storage,declarativeNetRequest:rules}=chrome;
const prefix='TUBEJOT_';
const updates=new Map<number,ReturnType<typeof setTimeout>>();
let handoff:Promise<void>|undefined,lastCapture=0;
void sidePanel.setPanelBehavior({openPanelOnActionClick:true});
async function dispatch(message:Record<string,any>,tabId?:number,senderUrl?:string){
  const {type,videoId:id,video,language,time}=message;
  switch(type.slice(prefix.length)){
    case 'ACTIVE_SOURCE':{
      await handoff?.catch(()=>{});
      const [tab]=await tabs.query({active:true,lastFocusedWindow:true});
      return tab?sidebarSource(tab):null;
    }
    case 'SOURCE_COMMAND':
      return sourceCommand(message.tabId,message.action,id,time);
    case 'OPEN_NOTES':{
      const fromWatch=message.fromWatch===true;
      const source=await tabs.get(fromWatch?tabId!:message.tabId);
      const url=(fromWatch?senderUrl:source.url)||'';
      const matches=fromWatch?url.startsWith(runtime.getURL('index.html?'))&&new URL(url).searchParams.get('v')===id:videoId(url)===id;
      ensure(source.id&&id&&matches,'The source video has changed.');
      const params=new URLSearchParams({view:'notes',v:id,source:String(source.id),lang:language,t:String(time)});
      if(Number.isSafeInteger(message.cursor))params.set('cursor',String(message.cursor));
      if(fromWatch)params.set('resume',message.playing?'1':'0');
      const popup=await chrome.windows.create({type:'popup',focused:true,width:1040,height:880,
        url:runtime.getURL('index.html?'+params)});
      try{
        if(fromWatch)await tabs.update(source.id,{url:watchUrl(id,time)});
        else await sidePanel.close({windowId:source.windowId});
      }catch(error){
        if(popup?.id)await chrome.windows.remove(popup.id).catch(()=>{});
        throw error;
      }
      break;
    }
    case 'TO_WORKSPACE':{
      const {tabId}=message,tab=await tabs.get(tabId);
      ensure(id&&!externalVideo(id)&&videoId(tab.url||'')===id,'The source video changed. Reopen TubeJot from your video.');
      const params=new URLSearchParams({v:id,t:String(Math.max(0,Number(time)||0)),lang:language});
      if(Number.isSafeInteger(message.cursor))params.set('cursor',String(message.cursor));
      if(message.detached)params.set('resume',message.playing?'1':'0');
      await tabs.update(tabId,{url:runtime.getURL('index.html?'+params),active:true});
      if(message.detached){
        await chrome.windows.update(tab.windowId,{focused:true}).catch(()=>{});
        break;
      }
      await sidePanel.close({tabId}).catch(()=>sidePanel.close({windowId:tab.windowId}));
      break;
    }
    case 'OPEN_SIDEBAR':
      ensure(tabId,'Open Sidebar View from a workspace tab.');
      ensure(id&&video?.id===id,'The workspace video is missing. Reopen the video before changing views.');
      handoff=storage.session.set({'tubejot:handoff':{videoId:id,video,language,time,tabId,createdAt:Date.now()}});
      await Promise.all([handoff,sidePanel.open({tabId})]);
      break;
    case 'PLAYER_SETUP':{
      ensure(tabId,'Player setup requires a workspace tab.');
      const id=100000+tabId;
      await rules.updateSessionRules({removeRuleIds:[id],addRules:[{id,priority:1,
        condition:{tabIds:[tabId],urlFilter:'|https://www.youtube.com/embed/',resourceTypes:[rules.ResourceType.SUB_FRAME]},
        action:{type:rules.RuleActionType.MODIFY_HEADERS,requestHeaders:[{header:'referer',operation:rules.HeaderOperation.SET,value:'https://'+runtime.id+'/'}]}
      }]});
      break;
    }
    case 'CAPTURE':{
      const tab=await tabs.get(message.tabId);
      ensure(tab.id&&tab.active&&(!id||videoId(tab.url||'')===id),'Keep the video tab active while taking a screenshot.');
      ensure(Date.now()-lastCapture>=650,'Please wait a moment before taking another screenshot.');
      lastCapture=Date.now();
      const {windowId}=tab,data=await tabs.captureVisibleTab(windowId,{format:'png'});
      const [after]=await tabs.query({active:true,windowId});
      ensure(after?.id===tab.id&&after.url===tab.url,'The tab changed during capture. The screenshot was discarded.');
      return {data};
    }
    default:return;
  }
  return {ready:true};
}
runtime.onMessage.addListener((m,sender,reply)=>{
  if(sender.id!==runtime.id||!m?.type?.startsWith(prefix))return;
  dispatch(m,sender.tab?.id,sender.url).then(reply,e=>reply({error:e.message}));
  return true;
});
async function broadcast(tabId:number){
  try{
    const tab=await tabs.get(tabId);
    if(!tab.active||tab.status==='loading'||!videoId(tab.url||''))return;
    const source=await sidebarSource(tab);
    if(source)await runtime.sendMessage({type:prefix+'ACTIVE_VIDEO',...source});
  }catch{/* No panel or tab closed during navigation. */}
}
tabs.onActivated.addListener(({tabId})=>broadcast(tabId));
tabs.onUpdated.addListener((id,change)=>{
  if(change.url||change.title||change.status==='complete'){
    clearTimeout(updates.get(id));
    updates.set(id,setTimeout(broadcast,500,id));
  }
});
tabs.onRemoved.addListener(id=>{
  clearTimeout(updates.get(id));
  updates.delete(id);
  void rules.updateSessionRules({removeRuleIds:[100000+id]});
});

import {ensure,videoId} from '../utils';
import {sourceCommand} from '../services/youtube';
import {sidebarSource} from '../services/sidebar';

const {runtime,tabs,sidePanel,storage,declarativeNetRequest:rules}=chrome;
const prefix='TUBEJOT_';
const updates=new Map<number,ReturnType<typeof setTimeout>>();
let handoff:Promise<void>|undefined,lastCapture=0;
void sidePanel.setPanelBehavior({openPanelOnActionClick:true});
async function dispatch(message:Record<string,any>,tabId?:number){
  const {type,videoId:id,video,language,time}=message;
  switch(type.slice(prefix.length)){
    case 'ACTIVE_SOURCE':{
      await handoff?.catch(()=>{});
      const [tab]=await tabs.query({active:true,lastFocusedWindow:true});
      return tab?sidebarSource(tab):null;
    }
    case 'SOURCE_COMMAND':
      return sourceCommand(message.tabId,message.action,id,time);
    case 'TO_WORKSPACE':{
      const {tabId}=message,tab=await tabs.get(tabId);
      ensure(id&&videoId(tab.url||'')===id,'The source video changed. Reopen TubeJot from your video.');
      const params=new URLSearchParams({v:id,t:String(Math.max(0,Number(time)||0)),lang:language});
      await tabs.update(tabId,{url:runtime.getURL('index.html?'+params)});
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
      const [tab]=await tabs.query({active:true,currentWindow:true});
      ensure(tab?.id&&tab.id===message.tabId,'Keep the video tab active while taking a screenshot.');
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
  dispatch(m,sender.tab?.id).then(reply,e=>reply({error:e.message}));
  return true;
});
async function broadcast(tabId:number){
  try{
    const tab=await tabs.get(tabId);
    if(!tab.active||tab.status==='loading'||!tab.url?.startsWith('https://www.youtube.com/'))return;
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

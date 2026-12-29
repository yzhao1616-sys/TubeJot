import {ensure} from '../utils';
import {parseLooseJson} from './digest/upstream';
import { get } from '../storage/db';
import { defaultSettings, type Settings } from '../models';
import analysisPrompt from './digest/analysis.md?raw';
import translationPrompt from './digest/translation.md?raw';
export async function getSettings(): Promise<Settings> { const saved = await get<Settings>('settings'); return {...defaultSettings, ...saved, visible: {...defaultSettings.visible, ...saved?.visible}}; }
export async function loadPromptSection(file: string, section: string, vars: Record<string, unknown> = {}) {
  const source = file === 'analysis.md' ? analysisPrompt : translationPrompt;
  const block = source.split(`## ${section}`)[1]?.split('\n## ')[0]?.match(/```[^\n]*\n([\s\S]*?)```/)?.[1];
  ensure(block,`Missing ${file} / ${section}`);
  return block.replace(/\{(\w+)\}/g, (match, key) => key in vars ? String(vars[key]) : match);
}
export function providerUrl(base: string): URL {
  const url = new URL(base.replace(/\/+$/, '') + '/chat/completions');
  ensure(url.protocol==='https:'||url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname),'Use an HTTPS API endpoint, or a local provider.');
  return url;
}
export function provider(s:Settings,translation=false){
  const value=(field:'Model'|'ApiKey'|'BaseUrl')=>translation&&s[`translation${field}`]||s[`ai${field}`];
  return {model:value('Model'),base:value('BaseUrl'),key:value('ApiKey')};
}
type Completion={study?:boolean;service?:ReturnType<typeof provider>;maxTokens?:number;temperature?:number;responseFormat?:unknown;messages:{role:string;content:string}[]};
export async function requestAiCompletion({study=false,service,temperature=.7,maxTokens=8192,responseFormat,messages}:Completion){
  const translation=[.2,.3].includes(temperature);
  const {model,key,base}=service??provider(await getSettings(),translation),url=providerUrl(base);
  const body={model,messages,temperature,max_tokens:maxTokens,response_format:responseFormat,
    thinking:url.hostname==='api.deepseek.com'?{type:'disabled'}:undefined};
  for(let attempt=0;;attempt++){
    const response=await fetch(url,{method:'POST',signal:AbortSignal.timeout(study?420000:120000),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(body)});
    const {status}=response;
    if(!response.ok)throw Object.assign(new Error(`AI provider returned ${status}. Check API settings or try again.`),{status});
    const choice=(await response.json()).choices?.[0],text=choice?.message?.content;
    if(typeof text!=='string'||!text.trim())throw Object.assign(new Error('The AI provider returned an empty response.'),{code:'EMPTY_AI_RESPONSE'});
    if(study)ensure(!choice.finish_reason||choice.finish_reason==='stop','Study notes were incomplete. No changes made.');
    if(!translation&&!responseFormat)return {text};
    try{
      if(choice.finish_reason!=='length'){parseLooseJson(text);return {text};}
    }catch{/* Retry once with the same parser as the consumer. */}
    ensure(!attempt,'The AI provider returned incomplete or invalid JSON. Retry the request.');
    body.max_tokens=Math.min(16384,maxTokens*2);
    body.messages=messages.map((m,i)=>i?m:{...m,content:m.content+'\nReturn only a complete valid JSON object. Escape all quotes and newlines inside strings.'});
  }
}
export async function requestProviderPermissions(settings: Settings) {
  if (!globalThis.chrome?.runtime?.id) return;
  const origins = [...new Set([settings.aiBaseUrl, settings.translationBaseUrl].filter(Boolean).map(base => providerUrl(base).origin + '/*'))];
  ensure(!origins.length||await chrome.permissions.request({origins}),'API host permission was not granted. Settings were not saved.');
}

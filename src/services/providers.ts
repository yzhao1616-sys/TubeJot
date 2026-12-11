import { get } from '../storage/db';
import { defaultSettings, type Settings } from '../models';
import analysisPrompt from './digest/analysis.md?raw';
import translationPrompt from './digest/translation.md?raw';
export async function getSettings(): Promise<Settings> { const saved = await get<Settings>('settings'); return {...defaultSettings, ...saved, visible: {...defaultSettings.visible, ...saved?.visible}}; }
export async function loadPromptSection(file: string, section: string, vars: Record<string, unknown> = {}) {
  const source = file === 'analysis.md' ? analysisPrompt : translationPrompt;
  const block = source.split(`## ${section}`)[1]?.split('\n## ')[0]?.match(/```[^\n]*\n([\s\S]*?)```/)?.[1];
  if (!block) throw new Error(`Missing ${file} / ${section}`);
  return block.replace(/\{(\w+)\}/g, (match, key) => key in vars ? String(vars[key]) : match);
}
export function providerUrl(base: string): URL {
  const url = new URL(base.replace(/\/+$/, '') + '/chat/completions');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname))) throw new Error('Use an HTTPS API endpoint, or a local provider.');
  return url;
}
export async function requestAiCompletion(options: {maxTokens?: number; temperature?: number; responseFormat?: unknown; messages: {role: string; content: string}[]}) {
  const s = await getSettings(); const isTranslation = options.temperature === 0.2 || options.temperature === 0.3;
  const key = isTranslation ? s.translationApiKey || s.aiApiKey : s.aiApiKey;
  const url = providerUrl(isTranslation ? s.translationBaseUrl || s.aiBaseUrl : s.aiBaseUrl);
  const structured = !!options.responseFormat || isTranslation;
  for (let attempt=0; attempt<2; attempt++) {
    const messages=attempt?options.messages.map((message,i)=>i===0?{...message,content:message.content+'\nReturn only a complete valid JSON object. Escape all quotes and newlines inside strings.'}:message):options.messages;
    const response = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(120000),
      headers: {'Content-Type':'application/json', Authorization: `Bearer ${key}`},
      body: JSON.stringify({model: isTranslation ? s.translationModel || s.aiModel : s.aiModel, messages, max_tokens: attempt?Math.min(16384,(options.maxTokens||8192)*2):options.maxTokens||8192, temperature: options.temperature ?? 0.7, ...(url.hostname==='api.deepseek.com'?{thinking:{type:'disabled'}}:{}), ...(options.responseFormat ? {response_format:options.responseFormat} : {})}),
    });
    if (!response.ok) throw Object.assign(new Error(`AI provider returned ${response.status}. Check API settings or try again.`), {status:response.status});
    const data=await response.json(),choice=data.choices?.[0],content=choice?.message?.content;
    if (typeof content!=='string'||!content.trim()) throw Object.assign(new Error('The AI provider returned an empty response.'),{code:'EMPTY_AI_RESPONSE'});
    if (structured) {
      try {
        if(choice.finish_reason==='length')throw new Error('Incomplete JSON');
        // Match the pinned Digest parser's supported fences and trailing commas.
        let json=content.trim().replace(/^```(?:json)?\s*/i,'').replace(/```\s*$/i,'');
        const first=json.indexOf('{'),last=json.lastIndexOf('}');if(first>=0&&last>first)json=json.slice(first,last+1);
        try{JSON.parse(json);}catch{JSON.parse(json.replace(/,(\s*[}\]])/g,'$1'));}
      } catch {
        if(!attempt)continue;
        throw new Error('The AI provider returned incomplete or invalid JSON. Retry the request.');
      }
    }
    return {text:content};
  }
  throw new Error('The AI provider returned an invalid response.');
}
export async function requestProviderPermissions(settings: Settings) {
  if (!globalThis.chrome?.runtime?.id) return;
  const origins = [...new Set([settings.aiBaseUrl, settings.translationBaseUrl].filter(Boolean).map(base => providerUrl(base).origin + '/*'))];
  if (origins.length && !await chrome.permissions.request({origins})) throw new Error('API host permission was not granted. Settings were not saved.');
}

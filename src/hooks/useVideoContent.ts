import {useEffect,useState} from 'react';
import {useRequest} from 'ahooks';
import type {Language,Settings,Video,Translations} from '../models';
import * as content from '../services/content';
import {demoOverview,demoTranscript,demoTranslations} from '../demo';

export function useVideoContent(video:Video,s:Settings,demo:boolean,language:Language,notify:(msg:string)=>void){
  const {id,title,description,duration}=video;
  const ai=[s.aiApiKey,s.aiBaseUrl,s.aiModel];
  function useFeed<T>(sample:NoInfer<T>,load:(force?:boolean)=>Promise<T>,refreshDeps:unknown[],ready=true){
    const {data,loading,error,run}=useRequest(load,{ready:ready&&!demo,refreshDeps,refreshDepsAction:():void=>run(),onError:()=>{}});
    return {value:demo?sample:data,busy:loading,error:loading?'':error?.message,retry:()=>run(),refresh:()=>run(true)};
  }
  const captions=useFeed(demoTranscript,force=>content.transcript(id,force),[id,s.supadataApiKey]);
  const {value:transcript}=captions;
  const analysis=useFeed(demoOverview,force=>content.overview(video,transcript!,force),
    [id,title,description,duration,transcript?.version,...ai],!!transcript);
  const {value:overview}=analysis,segments=transcript?.segments??[],chapters=overview?.data.chapters??video.nativeChapters??[];
  function useTranslation(version?:string,outline=false){
    const [values,set]=useState<Translations>(demo?demoTranslations:{});
    useEffect(()=>{
      if(demo||!version||language==='original')return;
      const items=outline?chapters.flatMap((c,i)=>(['title','summary'] as const).map(key=>({id:'chapter-'+i+'-'+key,text:c[key]}))).filter(c=>c.text)
        :segments.map(({id,text})=>({id,text}));
      let active=true;
      content.translate(id,version,items,title,v=>{if(active)set(v);},outline?'interfaceBatch':undefined)
        .catch(e=>{if(active)notify((outline?'Chapter translation: ':'Translation: ')+e.message);});
      return()=>{active=false;};
    },[language,version,s.translationApiKey,s.translationModel,s.translationBaseUrl,...ai]);
    return values;
  }
  return {captions,analysis,chapters,segments,translations:useTranslation(transcript?.version),
    overviewTranslations:useTranslation(overview?.fingerprint,true),waiting:!!transcript&&!overview&&!analysis.error};
}

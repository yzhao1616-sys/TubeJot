import {useCallback,useEffect,useRef,useState} from 'react';
import type {OverviewCache,Settings,TranscriptCache,Video} from '../models';
import * as content from '../services/content';
import {demoOverview,demoTranscript} from '../demo';

// Mirrors Digest's startDigest lifecycle: identify → cached/fetched transcript
// → render immediately → analyze. A video/config change invalidates old UI work.
export function useVideoContent(video:Video,settings:Settings,demo:boolean){
  const [transcript,setTranscript]=useState<TranscriptCache|undefined>(demo?demoTranscript:undefined);
  const [overview,setOverview]=useState<OverviewCache|undefined>(demo?demoOverview:undefined);
  const [tBusy,setTBusy]=useState(!demo),[oBusy,setOBusy]=useState(false);
  const [tError,setTError]=useState(''),[oError,setOError]=useState('');
  const transcriptRun=useRef(0),overviewRun=useRef(0);
  const loadTranscript=useCallback(async(refresh=false)=>{
    if(demo)return;const run=++transcriptRun.current;setTBusy(true);setTError('');
    try{const result=await content.transcript(video.id,refresh);if(run===transcriptRun.current)setTranscript(result);}
    catch(error){if(run===transcriptRun.current)setTError((error as Error).message);}
    finally{if(run===transcriptRun.current)setTBusy(false);}
  },[video.id,demo,settings.supadataApiKey]);
  useEffect(()=>{void loadTranscript();return()=>{transcriptRun.current++;};},[loadTranscript]);
  const loadOverview=useCallback(async(refresh=false)=>{
    if(demo||!transcript)return;const run=++overviewRun.current;setOBusy(true);setOError('');
    try{const result=await content.overview(video,transcript,refresh);if(run===overviewRun.current)setOverview(result);}
    catch(error){if(run===overviewRun.current)setOError((error as Error).message);}
    finally{if(run===overviewRun.current)setOBusy(false);}
  },[video.id,video.title,video.description,video.duration,transcript?.version,demo,settings.aiApiKey,settings.aiBaseUrl,settings.aiModel]);
  useEffect(()=>{void loadOverview();return()=>{overviewRun.current++;};},[loadOverview]);
  return {transcript,overview,tBusy,oBusy,tError,oError,loadTranscript,loadOverview};
}

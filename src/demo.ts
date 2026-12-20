import sample from './sample.json';
import {time,timestampLink,excerptMarkdown} from './utils';
import type {Video} from './models';
export const demoVideo: Video = { id:'aircAruvnKk', title:'But what is a neural network?', author:'3Blue1Brown', description:'Demo workspace · Sample notes and captions for exploring TubeJot. Load a video to use your own content.', duration:1140 };
const topics=Object.entries(sample.chapters);
const lines=Object.entries(sample.captions);
const chapters=topics.map(([at,[title,,summary]])=>({title,summary,timestamp:time(+at),timestampSeconds:+at}));
const segments=lines.map(([at,[text]],i)=>({id:'demo-'+i,start:+at,text,end:Number(lines[i+1]?.[0]??demoVideo.duration)}));
export const demoOverview={
  fingerprint:'demo',generatedAt:Date.now(),source:'demo',
  data:{chapters,keyMoments:chapters.map(c=>c.timestampSeconds),
    keyQuotes:[{quote:sample.captions[588][0].split('. ')[0]+'.',timestamp:'9:48',timestampSeconds:588}]}
};
export const demoTranscript={
  segments,raw:segments.map(({start,end,text})=>({start,text,duration:end-start})),
  language:'en',version:'demo',fetchedAt:Date.now()
};
export const demoTranslations=Object.fromEntries([
  ...segments.map(({id},i)=>[id,lines[i][1][1]]),
  ...topics.flatMap(([,t],i)=>[['chapter-'+i+'-title',t[1]],['chapter-'+i+'-summary',t[3]]])
]);
const titles=chapters.map(c=>'## '+timestampLink(demoVideo.id,c.timestampSeconds)+' '+c.title);
const example=segments.find(s=>s.start===chapters[2].timestampSeconds)!;
export const demoNote = `# ${demoVideo.title}\n\nA visual journey from pixels to predictions.\n\n${titles[0]}\n\nThe interesting question: how do you teach a computer something that feels effortless to us?\n\n${titles[1]}\n\nA neuron holds a number. A layer holds a representation.\n\n- Input → the brightness of each pixel\n- Hidden layers → increasingly useful patterns\n- Output → confidence for each possible digit\n\n==Think in transformations, not just connections.==\n\n${titles[2]}\n\n${excerptMarkdown(demoVideo.id,[example],'original',{}).trim()}\n\n${titles[3]}\n\n\n${titles[4]}\n\n`;

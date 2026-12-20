import {it,expect} from 'vitest';
import {demoVideo} from '../src/demo';
import {parts,vaultMarkdown} from '../src/storage/document';
import {initialNote,timestampLink} from '../src/utils';

const video={...demoVideo,description:'Socials\nOther videos\nAbout me\nhttps://example.com'};
const chapters=['Start','Training'].map((title,i)=>({title,summary:'',timestamp:'0:0'+i,timestampSeconds:i*10}));
const cues=[{start:1,text:'First cue'},{start:10,text:'Second cue'}];

it('keeps all author notes and clickable timestamps while upgrading the legacy video block',()=>{
 const base=initialNote(video,chapters,'original');
 expect(base).not.toContain('Socials');
 const legacy=base.replace('tags:', 'custom: 42\ndescription: '+JSON.stringify(video.description)+'\ntags:')
   .replace('<!-- /tubejot:video-info -->',video.description+'\n<!-- /tubejot:video-info -->')
   .replace(' Start\n',' Start\n\nSocials in my notes '+timestampLink(video.id,4)+'\n');
 const output=vaultMarkdown(legacy,video,chapters,cues);
 expect(output).toContain('custom: 42');
 expect(output).not.toContain('description:');
 expect(output).not.toContain('example.com');
 expect(output).toContain('Socials in my notes '+timestampLink(video.id,4));
 expect(output).toContain('[0:10 Training](https://www.youtube.com/watch?v=aircAruvnKk&t=10s)');
 expect(parts(output).body).toBe(parts(legacy).body);
 const {footer}=parts(output);
 expect(footer.indexOf('First cue')).toBeLessThan(footer.indexOf('Training'));
 expect(footer.indexOf('Training')).toBeLessThan(footer.indexOf('Second cue'));
 expect(footer).toContain(timestampLink(video.id,10)+' Second cue');
 expect(vaultMarkdown(output,video,chapters,cues)).toBe(output);
 expect(vaultMarkdown(output,video,chapters,[])).toBe(output);
});
it('adds a chapter list if the user typed before the overview arrived',()=>{
 const original=initialNote(video,[],'original')+'Early user notes';
 const output=vaultMarkdown(original,video,chapters,cues);
 expect(parts(output).header).toContain('[0:10 Training]');
 expect(parts(output).body).toBe('## My notes\n\nEarly user notes');
});

import {afterEach,it,expect,vi} from 'vitest';
import {sourceCommand,SOURCE_LOADING} from '../src/services/youtube';
afterEach(()=>vi.unstubAllGlobals());
function chromeFor(url:string,status='complete'){
 const scripting={executeScript:vi.fn().mockResolvedValue([])},tabs={get:vi.fn().mockResolvedValue({url,status}),sendMessage:vi.fn().mockRejectedValue(new Error('Could not establish connection. Receiving end does not exist.'))};
 vi.stubGlobal('chrome',{tabs,scripting,runtime:{getURL:(p:string)=>`chrome-extension://tubejot/${p}`}});return{scripting,tabs};
}
it('does not inject a content script into the workspace while returning to YouTube',async()=>{
 const c=chromeFor('chrome-extension://tubejot/index.html?v=aircAruvnKk');await expect(sourceCommand(7,'state','aircAruvnKk')).rejects.toThrow(SOURCE_LOADING);expect(c.scripting.executeScript).not.toHaveBeenCalled();expect(c.tabs.sendMessage).not.toHaveBeenCalled();
});
it('waits for a loading YouTube document instead of injecting against an unloading page',async()=>{
 const c=chromeFor('https://www.youtube.com/watch?v=aircAruvnKk','loading');await expect(sourceCommand(7,'state','aircAruvnKk')).rejects.toThrow(SOURCE_LOADING);expect(c.scripting.executeScript).not.toHaveBeenCalled();
});
it('reconnects an already loaded YouTube page with a missing content script',async()=>{
 const c=chromeFor('https://www.youtube.com/watch?v=aircAruvnKk');
 c.scripting.executeScript.mockResolvedValueOnce([{result:{video:{id:'aircAruvnKk'},time:37}}]);
 expect(await sourceCommand(7,'state','aircAruvnKk')).toMatchObject({time:37});
 expect(c.scripting.executeScript).toHaveBeenCalledTimes(1);
 expect(c.tabs.sendMessage).not.toHaveBeenCalled();
});
it('never sends a command to another video',async()=>{
 const c=chromeFor('https://www.youtube.com/watch?v=aircAruvnKk');
 await expect(sourceCommand(7,'seek','LPZh9BOjkQs',25)).rejects.toThrow('different video');
 expect(c.scripting.executeScript).not.toHaveBeenCalled();
});

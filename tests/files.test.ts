import {describe,expect,it,vi} from 'vitest';
import {attachmentNames,writeFile} from '../src/storage/files';

function file(){
  const writer={write:vi.fn().mockResolvedValue(undefined),close:vi.fn().mockResolvedValue(undefined),abort:vi.fn().mockResolvedValue(undefined)};
  return{writer,handle:{createWritable:async()=>writer} as unknown as FileSystemFileHandle};
}
describe('shared note and attachment writes',()=>{
  it('commits only after the data and final ownership check succeed',async()=>{
    const f=file(),validate=vi.fn().mockResolvedValue(undefined);await writeFile(f.handle,'note',validate);
    expect(f.writer.write).toHaveBeenCalledWith('note');
    expect(f.writer.write.mock.invocationCallOrder[0]).toBeLessThan(validate.mock.invocationCallOrder[0]);
    expect(validate.mock.invocationCallOrder[0]).toBeLessThan(f.writer.close.mock.invocationCallOrder[0]);
    expect(f.writer.abort).not.toHaveBeenCalled();
  });
  it.each(['write','validate','close'] as const)('aborts a failed %s and preserves its original error',async stage=>{
    const f=file(),error=new Error(stage),validate=vi.fn().mockResolvedValue(undefined);
    if(stage==='validate')validate.mockRejectedValue(error);else f.writer[stage].mockRejectedValue(error);
    f.writer.abort.mockRejectedValue(new Error('abort also failed'));
    await expect(writeFile(f.handle,'note',validate)).rejects.toBe(error);
    expect(f.writer.abort).toHaveBeenCalledOnce();
    if(stage!=='close')expect(f.writer.close).not.toHaveBeenCalled();
  });
  it('copies only Markdown image attachments and leaves links and external images alone',()=>{
    expect(attachmentNames('![a](tubejot-assets/one.png)\n[x](tubejot-assets/no.png)\n![b](https://example.com/no.png)\n![](tubejot-assets/two.webp)')).toEqual(['one.png','two.webp']);
  });
});

// A failed write must never commit a partially written note or attachment.
export async function writeFile(file:FileSystemFileHandle,data:string|Blob,beforeCommit?:()=>Promise<void>){
  const writer=await file.createWritable();
  try{await writer.write(data);await beforeCommit?.();await writer.close();}
  catch(error){await writer.abort().catch(()=>{});throw error;}
}
export const attachmentNames=(markdown:string)=>[...markdown.matchAll(/!\[[^\]]*\]\((?:\.\/)?tubejot-assets\/([^\s)]+)\)/g)].map(m=>m[1]);

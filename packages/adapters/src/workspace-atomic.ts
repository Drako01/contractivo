import { createHash, randomBytes } from 'node:crypto';
import { lstat, realpath, open, link, rename, unlink } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { readWorkspaceText } from './workspace-text.ts';
export const sha256Text=(value:string)=>createHash('sha256').update(value,'utf8').digest('hex');
/** Root-only, explicitly named catalog. Exclusive lock + optimistic exact-byte lease; no symlink following. */
export async function writeCatalog(rootPath:string,filename:string,content:string,expected:string|undefined,current:()=>boolean=()=>true):Promise<string>{
  if(!isAbsolute(rootPath)||!/^contractivo-(?:catalog-[a-z][a-z0-9-]{0,31}|environments)\.json$/u.test(filename)||
      Buffer.byteLength(content,'utf8')>1048576||!current())throw new Error('UNSAFE_CATALOG');
  const root=resolve(rootPath),initial=await lstat(root),canonical=await realpath(root);
  if(!initial.isDirectory()||initial.isSymbolicLink())throw new Error('UNSAFE_CATALOG');
  const check=async()=>{
    const stat=await lstat(root);
    if(!current()||!stat.isDirectory()||stat.isSymbolicLink()||stat.dev!==initial.dev||stat.ino!==initial.ino||await realpath(root)!==canonical)
      throw new Error('UNSAFE_CATALOG');
  };
  const dest=join(canonical,filename),lock=dest+'.lock',temp=join(canonical,'.contractivo-catalog-'+randomBytes(16).toString('hex')+'.tmp');
  await check();
  const lease=await open(lock,'wx',0o600);
  let temporary=false;
  try{
    await lease.close();
    await check();
    const verify=async()=>{
      if(expected===undefined)return;
      const source=await readWorkspaceText(root,join(root,filename),1048576);
      if(sha256Text(source.text)!==expected)throw new Error('STALE_CATALOG');
    };
    await verify();
    const handle=await open(temp,'wx',0o600);temporary=true;
    try{await handle.writeFile(content,'utf8');await handle.sync();}finally{await handle.close();}
    await verify();await check();
    if(expected===undefined)await link(temp,dest);
    else await rename(temp,dest);
    return sha256Text(content);
  }finally{
    if(temporary)await unlink(temp).catch(()=>undefined);
    await unlink(lock).catch(()=>undefined);
  }
}

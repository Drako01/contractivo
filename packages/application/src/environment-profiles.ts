import { join } from 'node:path';
import { readWorkspaceText } from '../../adapters/src/workspace-text.ts';
import { parseBoundedControlJson } from '../../adapters/src/bounded-json.ts';
import { writeCatalog,sha256Text } from '../../adapters/src/workspace-atomic.ts';
import { localEnvironment } from '../../core/src/environment.ts';
import { validAlias } from '../../core/src/test-identity.ts';
const filename='contractivo-environments.json';
export type EnvironmentProfile=Readonly<{id:string;baseUrl:string}>;
export type ProfileStore=Readonly<{schemaVersion:1;revision:number;profiles:readonly EnvironmentProfile[]}>;
function invalid():never{throw new Error('INVALID_PROFILE_STORE');}
export function parseProfiles(raw:unknown):ProfileStore{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return invalid();
  const item=raw as Record<string,unknown>;
  if(Object.keys(item).length!==3||item.schemaVersion!==1||typeof item.revision!=='number'||!Number.isSafeInteger(item.revision)||item.revision<0||
    !Array.isArray(item.profiles)||item.profiles.length>16)return invalid();
  const profiles=item.profiles.map((row:unknown):EnvironmentProfile=>{
    if(!row||typeof row!=='object'||Array.isArray(row))return invalid();
    const p=row as Record<string,unknown>;
    if(Object.keys(p).length!==2||!validAlias(p.id)||typeof p.baseUrl!=='string')return invalid();
    return Object.freeze({id:p.id,baseUrl:localEnvironment(p.baseUrl).baseUrl});
  });
  if(new Set(profiles.map(p=>p.id)).size!==profiles.length)return invalid();
  return Object.freeze({schemaVersion:1,revision:item.revision,profiles:Object.freeze(profiles)});
}
export async function readProfiles(root:string){
  const source=await readWorkspaceText(root,join(root,filename),32768);
  return {store:parseProfiles(parseBoundedControlJson(source.text,32768)),sha256:sha256Text(source.text)};
}
export async function changeProfiles(root:string,command:'init'|'put'|'delete',id:string|undefined,baseUrl:string|undefined,expected:string|undefined,current:()=>boolean){
  if(!current())return invalid();
  let store:ProfileStore;
  if(command==='init'){
    if(expected!==undefined||id!==undefined||baseUrl!==undefined)return invalid();
    store=parseProfiles({schemaVersion:1,revision:0,profiles:[]});
  }else{
    if(!validAlias(id)||!expected)return invalid();
    const read=await readProfiles(root);if(read.sha256!==expected||!current())return invalid();
    const profiles=read.store.profiles.filter(p=>p.id!==id);
    if(command==='put'){
      if(typeof baseUrl!=='string')return invalid();profiles.push({id,baseUrl:localEnvironment(baseUrl).baseUrl});
    }else if(baseUrl!==undefined||profiles.length===read.store.profiles.length)return invalid();
    store=parseProfiles({schemaVersion:1,revision:read.store.revision+1,profiles:profiles.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)});
  }
  const sha256=await writeCatalog(root,filename,JSON.stringify(store,null,2)+'\n',expected,current);
  return {store,sha256};
}
type IO=Readonly<{stdout:(s:string)=>void;stderr:(s:string)=>void}>;
export async function profileCommand(command:string,values:ReadonlyMap<string,string>,root:string,io:IO,signal:AbortSignal){
  try{
    if(signal.aborted)return 130;
    if(command==='profile-list'){
      const read=await readProfiles(root);if(signal.aborted)return 130;
      io.stdout(JSON.stringify(read,null,2)+'\n');return 0;
    }
    if(!values.has('write')){io.stderr('Contractivo: EXPLICIT_WRITE_REQUIRED\n');return 4;}
    const action=command==='profile-init'?'init':command==='profile-put'?'put':'delete';
    const result=await changeProfiles(root,action,values.get('id'),values.get('base-url'),values.get('expect'),()=>!signal.aborted);
    io.stdout(JSON.stringify({schemaVersion:1,revision:result.store.revision,sha256:result.sha256})+'\n');return 0;
  }catch{io.stderr('Contractivo: INVALID_OR_STALE_PROFILE_STORE\n');return signal.aborted?130:2;}
}

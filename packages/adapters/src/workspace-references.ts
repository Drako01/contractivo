import { createHash } from 'node:crypto';
import { dirname,extname,resolve,relative,sep } from 'node:path';
import { parseBoundedControlJson } from './bounded-json.ts';
import { parseOpenApiYaml } from './openapi-yaml.ts';
import { readWorkspaceText } from './workspace-text.ts';
import { inventoryOpenApi,MAX_BYTES } from './openapi-json.ts';
import { pointerTokens } from '../../core/src/pointer-assertion.ts';
type Source=Readonly<{text:string;source:string}>;
type Document=Readonly<{root:unknown;source:string;digest:string}>;
const hash=(text:string)=>createHash('sha256').update(text,'utf8').digest('hex');
function invalid():never{throw new Error('UNSAFE_LOCAL_REFERENCE');}
function record(value:unknown):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value);}
function lookup(root:unknown,fragment:string):unknown{
  if(!fragment.startsWith('#'))return invalid();
  let decoded:string;
  try{decoded=decodeURIComponent(fragment.slice(1));}catch{return invalid();}
  const tokens=pointerTokens(decoded);
  if(tokens===undefined)return invalid();
  let node=root;
  for(const key of tokens){
    if(Array.isArray(node)){
      if(!/^(0|[1-9][0-9]*)$/u.test(key)||!Number.isSafeInteger(Number(key))||Number(key)>=node.length)return invalid();node=node[Number(key)];
    }else if(record(node)&&Object.hasOwn(node,key))node=node[key];
    else return invalid();
  }
  return node;
}
/** Only explicit root opt-in. Local JSON/YAML references, pure objects, no URI resolution
 * or remote loading, no schema-resource rebasing or cyclic expansion. */
export async function importReferencedContract(rootPath:string,entry:Source){
  const documents=new Map<string,Document>();let bytes=0,nodes=0,hops=0;
  const parse=(source:Source):Document=>{
    bytes+=Buffer.byteLength(source.text,'utf8');
    if(bytes>MAX_BYTES||documents.size>=16)return invalid();
    const format=extname(source.source).toLowerCase();
    let root:unknown;
    if(format==='.json')root=parseBoundedControlJson(source.text,MAX_BYTES);
    else if(format==='.yaml'||format==='.yml'){
      const parsed=parseOpenApiYaml(source.text,true);
      if(!parsed.exactIntegerSource)return invalid();
      root=parsed.root;
    }else return invalid();
    const doc=Object.freeze({root,source:source.source,digest:hash(source.text)});
    documents.set(source.source,doc);return doc;
  };
  const main=parse(entry);
  if(!record(main.root)||main.root['x-contractivo-local-references']!==true)return invalid();
  const load=async(current:Document,file:string)=>{
    // Disallow traversal, percent encoding, drives, absolute URLs and ambiguous filenames.
    if(!/^(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(?:json|yaml|yml)$/u.test(file)||
      file.split('/').some(part=>part==='.'||part==='..'||part.endsWith('.')||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(part)))return invalid();
    const target=resolve(rootPath,dirname(current.source),file);
    const local=relative(rootPath,target).split(sep).join('/');
    if(!local||local.startsWith('../')||local==='..')return invalid();
    const existing=documents.get(local);if(existing)return existing;
    if(documents.size>=16||bytes>=MAX_BYTES)return invalid();
    return parse(await readWorkspaceText(rootPath,target,MAX_BYTES-bytes));
  };
  const walk=async(value:unknown,doc:Document,depth:number,chain:ReadonlySet<string>):Promise<unknown>=>{
    if(++nodes>100000||depth>64)return invalid();
    if(Array.isArray(value)){
      const list:unknown[]=[];for(const child of value)list.push(await walk(child,doc,depth+1,chain));return list;
    }
    if(!record(value))return value;
    if(Object.keys(value).some(key=>['__proto__','constructor','prototype','$id','$anchor','$dynamicAnchor','$dynamicRef','$recursiveRef','$schema'].includes(key)))return invalid();
    if(Object.hasOwn(value,'$ref')){
      const reference=value.$ref;
      if(typeof reference!=='string'||reference.length>2048)return invalid();
      // Preserve root-local fragments for the existing dialect-aware compiler.
      if(doc===main&&reference.startsWith('#'))return value;
      if(Object.keys(value).length!==1||++hops>1000)return invalid();
      const split=reference.indexOf('#'),file=split<0?reference:reference.slice(0,split),fragment=split<0?'#':reference.slice(split);
      const target=file?await load(doc,file):doc;
      if(target===main)return invalid(); // avoid rebasing root-local cycles through external resources
      const key=target.source+'\0'+fragment;
      if(chain.has(key))return invalid();
      return walk(lookup(target.root,fragment),target,depth+1,new Set([...chain,key]));
    }
    const result:Record<string,unknown>=Object.create(null);
    for(const [key,child] of Object.entries(value))result[key]=await walk(child,doc,depth+1,chain);
    return result;
  };
  const expanded=await walk(main.root,main,0,new Set());
  const serialized=JSON.stringify(expanded);
  if(Buffer.byteLength(serialized,'utf8')>MAX_BYTES)return invalid();
  // Composite digest binds the original bytes of every participating source and normalized graph.
  const version=[...documents.keys()].every(source=>extname(source).toLowerCase()==='.json')?'local-json-refs-v1':'local-mixed-refs-v1';
  const provenance=JSON.stringify([version,[...documents.values()].map(doc=>[doc.source,doc.digest]).sort((a,b)=>a[0].localeCompare(b[0])),hash(serialized)]);
  return inventoryOpenApi(expanded,provenance,entry.source,true);
}

/** Compatibility for existing callers of the JSON-only entry point. */
export const importReferencedJson = importReferencedContract;

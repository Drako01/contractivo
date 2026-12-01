import { parseBoundedControlJson } from './bounded-json.ts';
import { isLiteralRequestPath } from '../../core/src/request-bindings.ts';

export type ImportedOperation=Readonly<{method:'GET'|'HEAD';path:string}>;
export type CollectionResult=Readonly<{operations:readonly ImportedOperation[];excluded:number;losses:readonly string[]}>;
function obj(raw:unknown):Record<string,unknown>|undefined{
  return raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Record<string,unknown>:undefined;
}
function literal(method:unknown,url:unknown):ImportedOperation|undefined{
  if((method!=='GET'&&method!=='HEAD')||typeof url!=='string')return;
  // Strip a single explicit base placeholder, never preserve a supplied origin, query or credentials.
  const path=url.startsWith('{{baseUrl}}/')?url.slice(11):url;
  if(!isLiteralRequestPath(path))return;
  return Object.freeze({method,path});
}
/** Import only inert method/path candidates; inherited scripts/auth are never executed or copied. */
export function postmanCandidates(text:string):CollectionResult{
  const raw=obj(parseBoundedControlJson(text,262144)),info=obj(raw?.info);
  if(!raw||!info||typeof info.schema!=='string'||!/^https:\/\/schema\.getpostman\.com\/json\/collection\/v2\.[01]\.0\/collection\.json$/u.test(info.schema)||!Array.isArray(raw.item))throw new Error('INVALID_POSTMAN');
  const operations:ImportedOperation[]=[],seen=new Set<string>(),losses=new Set<string>();
  let excluded=0,nodes=0;
  const visit=(parent:Record<string,unknown>,depth:number)=>{
    if(depth>12||++nodes>256)throw new Error('COLLECTION_LIMIT');
    if(Object.hasOwn(parent,'event'))losses.add('scriptsOmitted');
    if(Object.hasOwn(parent,'auth'))losses.add('authOmitted');
    if(Object.hasOwn(parent,'variable'))losses.add('variablesOmitted');
    if(Array.isArray(parent.item)){
      if(Object.hasOwn(parent,'request'))throw new Error('INVALID_POSTMAN');
      for(const child of parent.item){const value=obj(child);if(!value)throw new Error('INVALID_POSTMAN');visit(value,depth+1);}
      return;
    }
    const request=obj(parent.request);
    if(!request){excluded++;return;}
    if(Object.hasOwn(request,'auth'))losses.add('authOmitted');
    if(Object.hasOwn(request,'header'))losses.add('headersOmitted');
    if(Object.hasOwn(request,'body'))losses.add('bodyOmitted');
    if(Object.hasOwn(parent,'response'))losses.add('examplesOmitted');
    const url=obj(request.url);
    // A request with credentials, headers, parameters or a body is not a runnable candidate.
    if((request.auth!==undefined&&request.auth!==null)||request.body!==undefined||
      (request.header!==undefined&&(!Array.isArray(request.header)||request.header.length>0))||
      (url&&(url.query!==undefined||url.variable!==undefined))){excluded++;return;}
    const op=literal(request.method,url?url.raw:request.url);
    if(!op){excluded++;return;}
    const key=op.method+' '+op.path;
    if(seen.has(key)){excluded++;return;}seen.add(key);operations.push(op);
  };
  visit(raw,0);
  return Object.freeze({operations:Object.freeze(operations),excluded,losses:Object.freeze([...losses].sort())});
}
/** Strict single .bru request subset. Unknown blocks are excluded, not partially executed. */
export function brunoCandidates(text:string):CollectionResult{
  if(Buffer.byteLength(text,'utf8')>32768)throw new Error('COLLECTION_LIMIT');
  const blocks=new Map<string,string>();let cursor=0;
  if(text.includes('CONTRACTIVO_BASE_PLACEHOLDER'))return {operations:[],excluded:1,losses:['unsupportedBrunoSyntax']};
  text=text.replaceAll('{{baseUrl}}','CONTRACTIVO_BASE_PLACEHOLDER');
  for(const match of text.matchAll(/([a-z][a-z0-9:-]*)\s*\{\s*\n([^{}]*)\n?\s*\}/giu)){
    if(text.slice(cursor,match.index).trim()||blocks.has(match[1]))return {operations:[],excluded:1,losses:['unsupportedBrunoSyntax']};
    blocks.set(match[1],match[2]);cursor=match.index+match[0].length;
  }
  if(text.slice(cursor).trim()||!blocks.has('meta'))return {operations:[],excluded:1,losses:['unsupportedBrunoSyntax']};
  const method=blocks.has('get')?'GET':blocks.has('head')?'HEAD':undefined;
  if(!method||blocks.size!==2)return {operations:[],excluded:1,losses:['unsupportedBrunoBlocks']};
  const body=blocks.get(method.toLowerCase())!;
  const fields=new Map<string,string>();
  for(const line of body.split('\n').map(line=>line.trim()).filter(Boolean)){
    const match=/^(url|body|auth):\s*(.+)$/u.exec(line);
    if(!match||fields.has(match[1]))return {operations:[],excluded:1,losses:['unsupportedBrunoFields']};
    fields.set(match[1],match[2]);
  }
  if(fields.get('body')!=='none'||fields.get('auth')!=='none')return {operations:[],excluded:1,losses:['unsupportedBrunoFields']};
  const op=literal(method,fields.get('url')?.replace('CONTRACTIVO_BASE_PLACEHOLDER','{{baseUrl}}'));
  return Object.freeze({operations:Object.freeze(op?[op]:[]),excluded:op?0:1,losses:Object.freeze(op?['metadataOmitted']:['unsupportedTarget'])});
}

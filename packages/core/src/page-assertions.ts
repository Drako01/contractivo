import { parseObservedShape } from './json-shape.ts';
import type { JsonShape } from './json-shape.ts';
import { pointerTokens, assertPointer } from './pointer-assertion.ts';
import { scalarIdentity } from './json-identity.ts';
import { safeObjectField, validBindingValue } from './request-bindings.ts';

export type PageRule=Readonly<{items:string;id:string;next:string;expectedIds:readonly string[];expectedNext:string|null;
  filter?:Readonly<{pointer:string;value:string}>}>;
export type PageVerdict=Readonly<{outcome:'PASS'|'FAIL'|'INCONCLUSIVE';reason:'pageMatched'|'pageMismatch'|'pageNotObserved'}>;
export function safePagePointer(value:unknown):value is string{
  const tokens=pointerTokens(value);
  return typeof value==='string'&&tokens!==undefined&&tokens.length>0&&tokens.every(token=>safeObjectField(token)||/^(0|[1-9][0-9]*)$/u.test(token));
}
function locate(shape:JsonShape,tokens:readonly string[]):JsonShape|undefined{
  let node:JsonShape|undefined=shape;
  for(const token of tokens){
    if(node?.kind==='object')node=node.properties.get(token);
    else if(node?.kind==='array'&&/^(0|[1-9][0-9]*)$/u.test(token))node=node.items[Number(token)];
    else return undefined;
  }
  return node;
}
/** Explicit ordered fixture IDs and cursor only. No response values leave this evaluator. */
export function evaluatePage(rule:PageRule,json:string):PageVerdict{
  const result=(outcome:PageVerdict['outcome'],reason:PageVerdict['reason']):PageVerdict=>Object.freeze({outcome,reason});
  const parsed=parseObservedShape(json,true,true);
  if(!parsed.ok)return result(parsed.reason==='invalidJson'?'FAIL':'INCONCLUSIVE',parsed.reason==='invalidJson'?'pageMismatch':'pageNotObserved');
  const items=locate(parsed.shape,pointerTokens(rule.items)!);
  const next=locate(parsed.shape,pointerTokens(rule.next)!);
  if(items?.kind!=='array'||items.items.length!==rule.expectedIds.length||
    !next||(rule.expectedNext===null?next.kind!=='null':next.kind!=='string'||next.value!==rule.expectedNext))
    return result('FAIL','pageMismatch');
  for(const [index,item] of items.items.entries()){
    const id=locate(item,pointerTokens(rule.id)!);
    if(id?.kind!=='string'||id.value!==rule.expectedIds[index])return result('FAIL','pageMismatch');
    if(rule.filter){
      const field=locate(item,pointerTokens(rule.filter.pointer)!);
      if(field?.kind!=='string'||field.value!==rule.filter.value)return result('FAIL','pageMismatch');
    }
  }
  return result('PASS','pageMatched');
}

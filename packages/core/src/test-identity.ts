export type TestIdentity = Readonly<{scheme:string;alias:string}>;
export type TestSecretResolver = (alias:string)=>Promise<string|undefined>|string|undefined;
export const validAlias=(value:unknown):value is string=>typeof value==='string'&&/^[a-z][a-z0-9-]{0,31}$/u.test(value);
export function validTestIdentity(raw:unknown):raw is TestIdentity{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return false;
  const item=raw as Record<string,unknown>;
  return Object.keys(item).length===2&&validAlias(item.alias)&&typeof item.scheme==='string'&&/^[A-Za-z0-9._-]{1,128}$/u.test(item.scheme);
}
/** RFC 6750 token characters only, bounded, no line breaks, no header injection. */
export function validTestToken(value:unknown):value is string{
  return typeof value==='string'&&value.length>=1&&value.length<=2048&&/^[A-Za-z0-9._~+/-]+={0,8}$/u.test(value);
}

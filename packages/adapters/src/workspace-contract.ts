import { extname } from 'node:path';
import { importOpenApiJson, inventoryOpenApi, MAX_BYTES } from './openapi-json.ts';
import type { Inventory } from './openapi-json.ts';
import { parseOpenApiYaml } from './openapi-yaml.ts';
import { importReferencedContract } from './workspace-references.ts';
import { readWorkspaceText } from './workspace-text.ts';

/** Only an explicitly chosen local JSON/YAML contract. */
export async function importWorkspaceContract(rootPath: string, filePath: string): Promise<Inventory> {
  const format = extname(filePath).toLowerCase();
  if (!['.json', '.yaml', '.yml'].includes(format)) throw new Error('UNSUPPORTED_FORMAT');
  const { text, source } = await readWorkspaceText(rootPath, filePath, MAX_BYTES);
  if(format==='.json'){
    // Inspect only the root opt-in; existing parser remains authoritative for all other imports.
    const inventory=importOpenApiJson(text,source);
    const raw=JSON.parse(text) as unknown;
    if(raw&&typeof raw==='object'&&Object.hasOwn(raw,'x-contractivo-local-references')&&(raw as Record<string,unknown>)['x-contractivo-local-references']===true)
      return importReferencedContract(rootPath,{text,source});
    return inventory;
  }
  const parsed=parseOpenApiYaml(text);
  const inventory=inventoryOpenApi(parsed.root,text,source,parsed.exactIntegerSource);
  const raw=parsed.root;
  if(raw&&typeof raw==='object'&&Object.hasOwn(raw,'x-contractivo-local-references')&&(raw as Record<string,unknown>)['x-contractivo-local-references']===true)
    return importReferencedContract(rootPath,{text,source});
  return inventory;
}

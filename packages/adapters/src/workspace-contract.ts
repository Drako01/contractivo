import { extname } from 'node:path';
import { importOpenApiJson, MAX_BYTES } from './openapi-json.ts';
import type { Inventory } from './openapi-json.ts';
import { importOpenApiYaml } from './openapi-yaml.ts';
import { readWorkspaceText } from './workspace-text.ts';

/** Only an explicitly chosen local JSON/YAML contract. */
export async function importWorkspaceContract(rootPath: string, filePath: string): Promise<Inventory> {
  const format = extname(filePath).toLowerCase();
  if (!['.json', '.yaml', '.yml'].includes(format)) throw new Error('UNSUPPORTED_FORMAT');
  const { text, source } = await readWorkspaceText(rootPath, filePath, MAX_BYTES);
  return format === '.json' ? importOpenApiJson(text, source) : importOpenApiYaml(text, source);
}

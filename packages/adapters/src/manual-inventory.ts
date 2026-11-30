import { createHash } from 'node:crypto';
import { operationRef } from '../../core/src/contracts.ts';
import type { ContractSource, HttpMethod } from '../../core/src/contracts.ts';
import type { Inventory } from './openapi-json.ts';

export type ManualOperation = Readonly<{ method: HttpMethod; path: string }>;

/** In-memory declaration only; no file, network or inferred contract. */
export function manualInventory(entries: readonly ManualOperation[]): Inventory {
  if (!entries.length || entries.length > 100) throw new Error('MANUAL_OPERATION_LIMIT');
  const declarations = entries.map(({ method, path }) => {
    if (typeof path !== 'string' || path.length > 2048 || /\u007f/u.test(path)) {
      throw new Error('INVALID_OPERATION_PATH');
    }
    return { method, path };
  });
  const source: ContractSource = Object.freeze({
    kind: 'manual',
    path: 'manual/session',
    sha256: createHash('sha256').update(JSON.stringify({ version: 1, declarations })).digest('hex'),
  });
  const operations = declarations.map(({ method, path }) => operationRef(method, path, source));
  if (new Set(operations.map((operation) => operation.id)).size !== operations.length) {
    throw new Error('DUPLICATE_MANUAL_OPERATION');
  }
  return Object.freeze({
    source,
    dialect: 'manual',
    operations: Object.freeze(operations),
    diagnostics: Object.freeze([]),
    parameters: Object.freeze(Object.create(null)),
    content: Object.freeze(Object.create(null)),
    security: Object.freeze(Object.create(null)),
  });
}

/** Apply a single explicit change to a manual snapshot; never modify an imported contract. */
export function changeManualOperation(
  inventory: Inventory,
  id: string,
  replacement?: ManualOperation,
): Inventory | undefined {
  if (inventory.source.kind !== 'manual') throw new Error('NOT_MANUAL_INVENTORY');
  const index = inventory.operations.findIndex((operation) => operation.id === id);
  if (index < 0) throw new Error('UNKNOWN_MANUAL_OPERATION');
  const entries: ManualOperation[] = inventory.operations.map(({ method, path }) => ({ method, path }));
  if (replacement) entries[index] = replacement;
  else entries.splice(index, 1);
  return entries.length ? manualInventory(entries) : undefined;
}

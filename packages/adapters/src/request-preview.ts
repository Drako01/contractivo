import { staticRequestPreview } from '../../core/src/request-preview.ts';
import type { RequestPreview } from '../../core/src/request-preview.ts';
import type { LocalEnvironment } from '../../core/src/environment.ts';
import type { Inventory } from './openapi-json.ts';

/** Only review the initial credential-free, parameter-free subset. No IO. */
export function availableRequestPreviews(inventory: Inventory, environment: LocalEnvironment): readonly RequestPreview[] {
  // A partial inventory cannot establish that the selected subset is complete.
  if (inventory.diagnostics.length) return Object.freeze([]);
  const previews: RequestPreview[] = [];
  for (const operation of inventory.operations) {
    if ((inventory.parameters[operation.id]?.length ?? 0) > 0 ||
        (inventory.content[operation.id]?.request.length ?? 0) > 0) continue;
    const security = inventory.security[operation.id];
    if (security && (!security.complete || security.alternatives.some((alternative) => alternative.length > 0))) continue;
    try { previews.push(staticRequestPreview(operation, environment)); }
    catch { /* Unsupported operations remain in the inventory, never in this preview. */ }
  }
  return Object.freeze(previews);
}

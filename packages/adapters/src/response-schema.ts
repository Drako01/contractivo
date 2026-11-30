import type { Inventory } from './openapi-json.ts';
import type { ExecutionPlan } from '../../core/src/execution-plan.ts';
import type { HttpObservation } from '../../core/src/http-observation.ts';
import type { StatusAssertion } from '../../core/src/http-assertions.ts';
import { assertRootSchema } from '../../core/src/schema-assertion.ts';
import type { SchemaAssertion } from '../../core/src/schema-assertion.ts';

export function evaluateResponseSchema(
  inventory: Inventory, plan: ExecutionPlan, status: StatusAssertion,
  observation: HttpObservation, contentTypes?: readonly string[], body?: Uint8Array,
): SchemaAssertion {
  const result = (verdict: SchemaAssertion['verdict'], reason: SchemaAssertion['reason']): SchemaAssertion =>
    Object.freeze({ verdict, reason });
  const responses = inventory.content[plan.request.operationId]?.responses ?? [];
  if (!responses.some((response) => response.schemaRules?.length)) return result('SKIP', 'noExpectation');
  if (status.verdict !== 'PASS') return result(status.verdict === 'FAIL' ? 'BLOCKED' : status.verdict, 'notObserved');
  const response = responses.find((item) => item.status === status.matched);
  if (!response?.schemaRules?.length) return result('SKIP', 'noExpectation');
  if (plan.request.method === 'HEAD' || observation.outcome !== 'observed' || [204, 304].includes(observation.status) ||
      !observation.bytes || !body || body.byteLength !== observation.bytes || contentTypes?.length !== 1) return result('INCONCLUSIVE', 'notObserved');
  const header = contentTypes[0];
  const essence = header.split(';', 1)[0].trim().toLowerCase();
  if (!/^application\/(?:json|[a-z0-9!#$&^_.+-]+\+json)$/u.test(essence)) return result('UNSUPPORTED', 'unsupported');
  // Only a bare media type or explicit UTF-8 is supported, not ambiguous parameters.
  if (!/^\s*application\/[a-z0-9!#$&^_.+-]+\s*(?:;\s*charset\s*=\s*(?:utf-8|"utf-8")\s*)?$/iu.test(header)) return result('UNSUPPORTED', 'unsupported');
  const priorities = [essence, 'application/*', '*/*'];
  for (const key of priorities) {
    const matching = response.mediaTypes.filter((media) => media.toLowerCase() === key);
    if (matching.length > 1) return result('UNSUPPORTED', 'unsupported');
    if (matching.length === 1) {
      const rule = response.schemaRules.find((item) => item.media === matching[0])?.rule;
      if (!rule) return result('SKIP', 'noExpectation');
      if (rule.kind === 'unsupported') return result('UNSUPPORTED', 'unsupported');
      try { return assertRootSchema(rule, new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(body)); }
      catch { return result('FAIL', 'invalidJson'); }
    }
  }
  return result('BLOCKED', 'notObserved');
}

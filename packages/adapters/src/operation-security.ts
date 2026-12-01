import type { Diagnostic } from './openapi-json.ts';
import type { MetadataResolver } from './local-reference.ts';

export type SecurityScheme = Readonly<{
  name: string;
  type: string;
  scopesOrRoles: readonly string[];
}>;

export type DeclaredSecurity = Readonly<{
  source: 'contract' | 'operation';
  complete: boolean;
  alternatives: readonly (readonly SecurityScheme[])[];
  bearerTestScheme?:string;
}>;

const schemeTypes = new Set(['apiKey', 'http', 'oauth2', 'openIdConnect', 'mutualTLS']);

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeScope(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 128 &&
    !/[\u0000-\u001f\u007f]/u.test(value);
}

/** Inventory of OR alternatives (AND within each alternative), never credentials or auth execution. */
export function declaredSecurity(
  value: unknown,
  components: unknown,
  dialect: '3.0' | '3.1',
  source: DeclaredSecurity['source'],
  location: string,
  diagnostics: Diagnostic[],
  resolve: MetadataResolver,
): DeclaredSecurity {
  const incomplete = (code: string, pointer: string): DeclaredSecurity => {
    diagnostics.push({ code, pointer });
    return Object.freeze({ source, complete: false, alternatives: Object.freeze([]) });
  };
  if (!Array.isArray(value)) return incomplete('INVALID_SECURITY_REQUIREMENTS', location);
  if (value.length > 16) return incomplete('SECURITY_REQUIREMENT_LIMIT', location);
  const definitions = record(components) && record(components.securitySchemes)
    ? components.securitySchemes : undefined;
  const alternatives: (readonly SecurityScheme[])[] = [];
  for (const [index, requirement] of value.entries()) {
    const pointer = location + '/' + index;
    if (!record(requirement)) return incomplete('INVALID_SECURITY_REQUIREMENT', pointer);
    const entries = Object.entries(requirement);
    if (entries.length > 8) return incomplete('SECURITY_REQUIREMENT_LIMIT', pointer);
    const schemes: SecurityScheme[] = [];
    for (const [name, scopes] of entries) {
      if (name.length > 128 || !/^[A-Za-z0-9._-]+$/u.test(name) ||
          !Array.isArray(scopes) || scopes.length > 32 || !scopes.every(safeScope) ||
          new Set(scopes).size !== scopes.length) {
        return incomplete('INVALID_SECURITY_SCHEME_REQUIREMENT', pointer);
      }
      const definition = resolve(definitions && Object.hasOwn(definitions, name) ? definitions[name] : undefined);
      if (!definition.ok) return incomplete('SECURITY_REFERENCE_UNSUPPORTED', pointer);
      if (!record(definition.value)) return incomplete('SECURITY_SCHEME_NOT_FOUND', pointer);
      const type = definition.value.type;
      if (typeof type !== 'string' || !schemeTypes.has(type) || (dialect === '3.0' && type === 'mutualTLS')) {
        return incomplete('UNSUPPORTED_SECURITY_SCHEME', pointer);
      }
      if (dialect === '3.0' && type !== 'oauth2' && type !== 'openIdConnect' && scopes.length) {
        return incomplete('INVALID_SECURITY_SCHEME_REQUIREMENT', pointer);
      }
      schemes.push(Object.freeze({ name, type, scopesOrRoles: Object.freeze([...scopes]) }));
    }
    alternatives.push(Object.freeze(schemes));
  }
  return Object.freeze({ source, complete: true, alternatives: Object.freeze(alternatives) });
}

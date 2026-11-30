import type { Verdict } from './contracts.ts';

const types = ['object', 'array', 'string', 'boolean', 'number', 'integer', 'null'] as const;
type JsonType = (typeof types)[number];
export type SchemaRule = Readonly<{ kind: 'type'; types: readonly JsonType[] }> | Readonly<{ kind: 'unsupported' }>;
export type SchemaAssertion = Readonly<{
  verdict: Verdict;
  reason: 'matched' | 'typeMismatch' | 'invalidJson' | 'unsupported' | 'notObserved' | 'noExpectation';
}>;

function isType(value: unknown): value is JsonType {
  return typeof value === 'string' && (types as readonly string[]).includes(value);
}

/** Accept only a closed subset; never discard an unimplemented validation keyword and claim PASS. */
export function compileRootSchema(raw: unknown, dialect: '3.0' | '3.1' | 'unsupported'): SchemaRule {
  const unsupported = Object.freeze({ kind: 'unsupported' as const });
  if (dialect === 'unsupported' || typeof raw !== 'object' || raw === null || Array.isArray(raw)) return unsupported;
  const schema = raw as Record<string, unknown>;
  const allowed = dialect === '3.0' ? ['type', 'nullable', 'title', 'description', 'example'] : ['type', 'title', 'description', 'examples'];
  if (Object.keys(schema).some((key) => !allowed.includes(key))) return unsupported;
  const declared = dialect === '3.1' && Array.isArray(schema.type) ? schema.type : [schema.type];
  if (!declared.length || declared.length > types.length || !declared.every(isType) || new Set(declared).size !== declared.length) return unsupported;
  if (dialect === '3.0' && (declared.includes('null') || (schema.nullable !== undefined && typeof schema.nullable !== 'boolean'))) return unsupported;
  const expected: JsonType[] = [...declared];
  if (dialect === '3.0' && schema.nullable === true) expected.push('null');
  return Object.freeze({ kind: 'type', types: Object.freeze(expected) });
}

// JSON.parse rounds numbers. Determine integer membership from the original decimal lexeme.
function isIntegerLexeme(input: string): boolean {
  const match = /^-?(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/u.exec(input.trim());
  if (!match) return false;
  const fraction = match[2] ?? '';
  const digits = match[1] + fraction;
  if (!/[1-9]/u.test(digits)) return true;
  let trailing = 0;
  for (let i = digits.length - 1; i >= 0 && digits[i] === '0'; i--) trailing++;
  return Number(match[3] ?? '0') >= fraction.length - trailing;
}

/** Only a supported root schema is evaluated; no values or parse errors leave this function. */
export function assertRootSchema(rule: SchemaRule, json: string | undefined): SchemaAssertion {
  const result = (verdict: Verdict, reason: SchemaAssertion['reason']): SchemaAssertion => Object.freeze({ verdict, reason });
  if (rule.kind === 'unsupported') return result('UNSUPPORTED', 'unsupported');
  if (json === undefined || json.length === 0) return result('INCONCLUSIVE', 'notObserved');
  let value: unknown;
  try { value = JSON.parse(json); } catch { return result('FAIL', 'invalidJson'); }
  const actual = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  const matched = rule.types.some((type) => type === actual || (type === 'integer' && actual === 'number' && isIntegerLexeme(json)));
  return matched ? result('PASS', 'matched') : result('FAIL', 'typeMismatch');
}

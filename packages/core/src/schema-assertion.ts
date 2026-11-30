import type { Verdict } from './contracts.ts';
import { parseObservedShape } from './json-shape.ts';
import type { JsonShape } from './json-shape.ts';
import { compileNumericRule, matchesNumeric } from './numeric-schema.ts';
import type { NumericRule } from './numeric-schema.ts';
import { isSchemaFormat, matchesFormat, formatType } from './schema-format.ts';
import type { SchemaFormat } from './schema-format.ts';

const types = ['object', 'array', 'string', 'boolean', 'number', 'integer', 'null'] as const;
type JsonType = (typeof types)[number];
type Bounds = Readonly<{ min?: number; max?: number }>;
type Scalar = string | number | boolean | null;
const compositionKeys = ['allOf', 'anyOf', 'oneOf'] as const;
type Composition = Readonly<{ kind: (typeof compositionKeys)[number]; rules: readonly SupportedRule[] }>;
type SupportedRule = Readonly<{
  kind: 'type';
  types: readonly JsonType[];
  properties?: readonly Readonly<{ name: string; rule: SupportedRule }>[];
  required?: readonly string[];
  additionalProperties?: boolean | SupportedRule;
  items?: SupportedRule;
  length?: Bounds;
  itemCount?: Bounds;
  propertyCount?: Bounds;
  numeric?: NumericRule;
  format?: SchemaFormat;
  enum?: readonly Scalar[];
  const?: Scalar;
  composition?: readonly Composition[];
  not?: SupportedRule;
  conditional?: Readonly<{ condition: SupportedRule; then?: SupportedRule; otherwise?: SupportedRule }>;
}>;
export type SchemaRule = SupportedRule | Readonly<{ kind: 'unsupported' }>;
export type SchemaAssertion = Readonly<{
  verdict: Verdict;
  reason: 'matched' | 'typeMismatch' | 'invalidJson' | 'unsupported' | 'notObserved' | 'noExpectation' | 'observationLimit' | 'ambiguousJson';
}>;

function isType(value: unknown): value is JsonType {
  return typeof value === 'string' && (types as readonly string[]).includes(value);
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function safeName(name: unknown): name is string {
  return typeof name === 'string' && name.length <= 256;
}

function isScalar(value: unknown, exactIntegerSource: boolean): value is Scalar {
  return value === null || typeof value === 'boolean' ||
    (typeof value === 'string' && value.length <= 1024) ||
    (typeof value === 'number' && exactIntegerSource && Number.isSafeInteger(value));
}

function matchesScalar(value: Scalar, shape: JsonShape): boolean {
  if (value === null) return shape.kind === 'null';
  if (typeof value === 'number') return shape.kind === 'number' && !!shape.decimal &&
    matchesNumeric({ minimum: { value, exclusive: false }, maximum: { value, exclusive: false } }, shape.decimal);
  if (typeof value === 'string') return shape.kind === 'string' && shape.value === value;
  return shape.kind === 'boolean' && shape.value === value;
}

/** Bounds are nonnegative integers; reject values that cannot be represented exactly. */
function bounds(value: Record<string, unknown>, minKey: string, maxKey: string): Bounds | undefined | false {
  const hasMin = Object.hasOwn(value, minKey);
  const hasMax = Object.hasOwn(value, maxKey);
  if (!hasMin && !hasMax) return undefined;
  const min = value[minKey];
  const max = value[maxKey];
  const valid = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
  if ((hasMin && !valid(min)) || (hasMax && !valid(max))) return false;
  // Contradictory valid bounds describe an unsatisfiable constraint, not an unsupported keyword.
  return Object.freeze({ ...(hasMin ? { min: min as number } : {}), ...(hasMax ? { max: max as number } : {}) });
}

function within(value: number, range?: Bounds): boolean {
  return !range || ((range.min === undefined || value >= range.min) &&
    (range.max === undefined || value <= range.max));
}

/** Compile a closed, bounded structural subset. Unsupported descendants invalidate the whole rule. */
export function compileRootSchema(
  raw: unknown, dialect: '3.0' | '3.1' | 'unsupported', exactIntegerSource = true,
  resolveReference?: (owner: Record<string, unknown>) => unknown,
): SchemaRule {
  let nodes = 0;
  const activeReferences = new Set<object>();
  const compile = (value: unknown, depth: number): SupportedRule | undefined => {
    if (++nodes > 256 || depth > 16 || dialect === 'unsupported') return undefined;
    if (dialect === '3.1' && typeof value === 'boolean') {
      return Object.freeze({ kind: 'type', types: Object.freeze(value ? [...types] : []) });
    }
    if (!record(value)) return undefined;
    if (Object.hasOwn(value, '$ref')) {
      if (!resolveReference || Object.keys(value).length !== 1 || activeReferences.has(value)) return undefined;
      activeReferences.add(value);
      const resolved = compile(resolveReference(value), depth + 1);
      activeReferences.delete(value);
      return resolved;
    }
    const allowed = ['type', 'title', 'description', 'properties', 'required', 'additionalProperties', 'items',
      'minLength', 'maxLength', 'minItems', 'maxItems', 'minProperties', 'maxProperties',
      'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf', ...compositionKeys, 'not', 'enum', 'format',
      ...(dialect === '3.0' ? ['nullable', 'example'] : ['examples', 'if', 'then', 'else', 'const'])];
    if (Object.keys(value).some((key) => !allowed.includes(key))) return undefined;
    const explicitType = Object.hasOwn(value, 'type');
    let enumeration: readonly Scalar[] | undefined;
    if (Object.hasOwn(value, 'enum')) {
      if (!Array.isArray(value.enum) || !value.enum.length || value.enum.length > 64 ||
          !value.enum.every((entry): entry is Scalar => isScalar(entry, exactIntegerSource)) ||
          new Set(value.enum).size !== value.enum.length) return undefined;
      enumeration = Object.freeze([...value.enum]);
    }
    let constant: Scalar | undefined;
    if (Object.hasOwn(value, 'const')) {
      if (!isScalar(value.const, exactIntegerSource)) return undefined;
      constant = value.const;
    }
    const compositions: Composition[] = [];
    for (const kind of compositionKeys) {
      if (!Object.hasOwn(value, kind)) continue;
      const children = value[kind];
      if (!Array.isArray(children) || !children.length || children.length > 16) return undefined;
      const rules: SupportedRule[] = [];
      for (const child of children) {
        const rule = compile(child, depth + 1);
        if (!rule) return undefined;
        rules.push(rule);
      }
      compositions.push(Object.freeze({ kind, rules: Object.freeze(rules) }));
    }
    let negation: SupportedRule | undefined;
    if (Object.hasOwn(value, 'not')) {
      negation = compile(value.not, depth + 1);
      if (!negation) return undefined;
    }
    let conditional: SupportedRule['conditional'];
    if (Object.hasOwn(value, 'if')) {
      const condition = compile(value.if, depth + 1);
      const then = Object.hasOwn(value, 'then') ? compile(value.then, depth + 1) : undefined;
      const otherwise = Object.hasOwn(value, 'else') ? compile(value.else, depth + 1) : undefined;
      if (!condition || (Object.hasOwn(value, 'then') && !then) ||
          (Object.hasOwn(value, 'else') && !otherwise)) return undefined;
      conditional = Object.freeze({ condition, ...(then ? { then } : {}), ...(otherwise ? { otherwise } : {}) });
    } else if (Object.hasOwn(value, 'then') || Object.hasOwn(value, 'else')) return undefined;
    // Without type, support logical schemas, not implicit structural or nullable siblings.
    const annotations = ['title', 'description', dialect === '3.0' ? 'example' : 'examples'];
    const logicalKeys: readonly string[] = [...compositionKeys, 'not', 'if', 'then', 'else', 'enum', 'const'];
    if (!explicitType && ((!compositions.length && !negation && !conditional && !enumeration && constant === undefined) ||
        Object.keys(value).some((key) => !annotations.includes(key) && !logicalKeys.includes(key)))) return undefined;
    const declared = !explicitType ? [...types] : dialect === '3.1' && Array.isArray(value.type) ? value.type : [value.type];
    if (!declared.length || declared.length > types.length || !declared.every(isType) || new Set(declared).size !== declared.length) return undefined;
    if (dialect === '3.0' && ((explicitType && declared.includes('null')) || (value.nullable !== undefined && typeof value.nullable !== 'boolean'))) return undefined;
    const expected: JsonType[] = [...declared];
    if (dialect === '3.0' && value.nullable === true) expected.push('null');
    let format: SchemaFormat | undefined;
    if (Object.hasOwn(value, 'format')) {
      if (!explicitType || !isSchemaFormat(value.format) || !expected.includes(formatType(value.format))) return undefined;
      format = value.format;
    }
    const properties: { name: string; rule: SupportedRule }[] = [];
    if (Object.hasOwn(value, 'properties')) {
      if (!expected.includes('object') || !record(value.properties) || Object.keys(value.properties).length > 64) return undefined;
      for (const [name, child] of Object.entries(value.properties)) {
        if (!safeName(name)) return undefined;
        const rule = compile(child, depth + 1);
        if (!rule) return undefined;
        properties.push(Object.freeze({ name, rule }));
      }
    }
    let required: string[] = [];
    if (Object.hasOwn(value, 'required')) {
      if (!expected.includes('object') || !Array.isArray(value.required) || value.required.length > 64 ||
          !value.required.every(safeName) || new Set(value.required).size !== value.required.length) return undefined;
      required = [...value.required];
    }
    let additionalProperties: boolean | SupportedRule | undefined;
    if (Object.hasOwn(value, 'additionalProperties')) {
      if (!expected.includes('object')) return undefined;
      additionalProperties = typeof value.additionalProperties === 'boolean'
        ? value.additionalProperties
        : compile(value.additionalProperties, depth + 1);
      if (additionalProperties === undefined) return undefined;
    }
    let items: SupportedRule | undefined;
    if (Object.hasOwn(value, 'items')) {
      if (!expected.includes('array')) return undefined;
      items = compile(value.items, depth + 1);
      if (!items) return undefined;
    }
    const length = bounds(value, 'minLength', 'maxLength');
    const itemCount = bounds(value, 'minItems', 'maxItems');
    const propertyCount = bounds(value, 'minProperties', 'maxProperties');
    if (length === false || itemCount === false || propertyCount === false) return undefined;
    if ((length && !expected.includes('string')) || (itemCount && !expected.includes('array')) ||
        (propertyCount && !expected.includes('object'))) return undefined;
    const numeric = compileNumericRule(value, dialect);
    if (numeric === false || (numeric && (!exactIntegerSource || (!expected.includes('number') && !expected.includes('integer'))))) return undefined;
    if (!exactIntegerSource && (length || itemCount || propertyCount)) return undefined;
    return Object.freeze({ kind: 'type', types: Object.freeze(expected),
      ...(numeric ? { numeric } : {}),
      ...(format ? { format } : {}),
      ...(enumeration ? { enum: enumeration } : {}),
      ...(constant !== undefined ? { const: constant } : {}),
      ...(compositions.length ? { composition: Object.freeze(compositions) } : {}),
      ...(negation ? { not: negation } : {}),
      ...(conditional ? { conditional } : {}),
      ...(length ? { length } : {}),
      ...(itemCount ? { itemCount } : {}),
      ...(propertyCount ? { propertyCount } : {}),
      ...(properties.length ? { properties: Object.freeze(properties) } : {}),
      ...(required.length ? { required: Object.freeze(required) } : {}),
      ...(additionalProperties !== undefined ? { additionalProperties } : {}),
      ...(items ? { items } : {}),
    });
  };
  return compile(raw, 0) ?? Object.freeze({ kind: 'unsupported' });
}

type MatchBudget = { remaining: number; exhausted: boolean; uncertain: boolean };
function spend(budget: MatchBudget): boolean {
  if (budget.remaining-- > 0) return true;
  budget.exhausted = true;
  return false;
}

function matches(rule: SupportedRule, shape: JsonShape, budget: MatchBudget): boolean {
  if (!spend(budget)) return false;
  if (!rule.types.some((type) => type === shape.kind || (type === 'integer' && shape.kind === 'number' && shape.integer))) return false;
  if (rule.const !== undefined && (!spend(budget) || !matchesScalar(rule.const, shape))) return false;
  if (rule.enum && !rule.enum.some((value) => spend(budget) && matchesScalar(value, shape))) return false;
  if (budget.exhausted) return false;
  if (rule.format) {
    const matched = matchesFormat(rule.format, shape);
    if (matched === undefined) {
      budget.uncertain = true;
      return false;
    }
    if (!matched) return false;
  }
  if (shape.kind === 'number' && rule.numeric && (!shape.decimal || !matchesNumeric(rule.numeric, shape.decimal))) return false;
  if (shape.kind === 'string' && !within(shape.length, rule.length)) return false;
  if (shape.kind === 'array' && !within(shape.items.length, rule.itemCount)) return false;
  if (shape.kind === 'object') {
    if (!within(shape.properties.size, rule.propertyCount)) return false;
    if (rule.required?.some((name) => !shape.properties.has(name))) return false;
    const declared = new Map(rule.properties?.map(({ name, rule }) => [name, rule]));
    for (const [name, child] of shape.properties) {
      if (!spend(budget)) return false;
      const property = declared.get(name);
      if (property) {
        if (!matches(property, child, budget)) return false;
      } else if (rule.additionalProperties === false ||
          (typeof rule.additionalProperties === 'object' && !matches(rule.additionalProperties, child, budget))) {
        return false;
      }
    }
  }
  if (shape.kind === 'array' && rule.items) {
    const items = rule.items;
    if (shape.items.some((child) => !matches(items, child, budget))) return false;
  }
  for (const group of rule.composition ?? []) {
    const accepts = (child: SupportedRule) => matches(child, shape, budget);
    if (group.kind === 'allOf' && !group.rules.every(accepts)) return false;
    if (group.kind === 'anyOf' && !group.rules.some(accepts)) return false;
    if (group.kind === 'oneOf') {
      let count = 0;
      for (const child of group.rules) {
        if (accepts(child) && ++count > 1) return false;
        if (budget.exhausted) return false;
      }
      if (count !== 1) return false;
    }
    if (budget.exhausted) return false;
  }
  if (rule.not) {
    const excluded = matches(rule.not, shape, budget);
    if (budget.exhausted || budget.uncertain || excluded) return false;
  }
  if (rule.conditional) {
    const selected = matches(rule.conditional.condition, shape, budget)
      ? rule.conditional.then : rule.conditional.otherwise;
    if (budget.exhausted || budget.uncertain || (selected && !matches(selected, shape, budget))) return false;
  }
  return true;
}

function requires(rule: SupportedRule, predicate: (rule: SupportedRule) => boolean): boolean {
  const visit = (child: SupportedRule) => requires(child, predicate);
  return Boolean(predicate(rule) || rule.properties?.some(({ rule: child }) => visit(child)) ||
    (rule.items && visit(rule.items)) ||
    (typeof rule.additionalProperties === 'object' && visit(rule.additionalProperties)) ||
    rule.composition?.some(({ rules }) => rules.some(visit)) ||
    (rule.not && visit(rule.not)) ||
    (rule.conditional && (visit(rule.conditional.condition) ||
      (rule.conditional.then && visit(rule.conditional.then)) ||
      (rule.conditional.otherwise && visit(rule.conditional.otherwise)))));
}

/** No observed names, values, paths or raw errors leave the evaluator. */
export function assertRootSchema(rule: SchemaRule, json: string | undefined): SchemaAssertion {
  const result = (verdict: Verdict, reason: SchemaAssertion['reason']): SchemaAssertion => Object.freeze({ verdict, reason });
  if (rule.kind === 'unsupported') return result('UNSUPPORTED', 'unsupported');
  if (json === undefined || json.length === 0) return result('INCONCLUSIVE', 'notObserved');
  const numeric = requires(rule, (child) => Boolean(child.numeric || (child.format && formatType(child.format) === 'integer') || typeof child.const === 'number' ||
    child.enum?.some((value) => typeof value === 'number')));
  const literals = requires(rule, (child) => child.const !== undefined || child.enum !== undefined ||
    Boolean(child.format && formatType(child.format) === 'string'));
  const parsed = parseObservedShape(json, numeric, literals);
  if (!parsed.ok) return result(parsed.reason === 'invalidJson' ? 'FAIL' : 'INCONCLUSIVE', parsed.reason);
  const budget: MatchBudget = { remaining: 1_000_000, exhausted: false, uncertain: false };
  const matched = matches(rule, parsed.shape, budget);
  if (budget.exhausted || budget.uncertain) return result('INCONCLUSIVE', 'observationLimit');
  return matched ? result('PASS', 'matched') : result('FAIL', 'typeMismatch');
}

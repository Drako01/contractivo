type Decimal = Readonly<{ coefficient: bigint; exponent: number }>;
type Limit = Readonly<{ value: number; exclusive: boolean }>;
export type NumericRule = Readonly<{
  minimum?: Limit;
  maximum?: Limit;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  multipleOf?: number;
}>;

const keys = ['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf'] as const;

/** Parsed schema literals are JS numbers. Only safe integer limits are currently supported. */
export function compileNumericRule(value: Record<string, unknown>, dialect: '3.0' | '3.1'): NumericRule | undefined | false {
  if (!keys.some((key) => Object.hasOwn(value, key))) return undefined;
  const valid = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n);
  for (const key of ['minimum', 'maximum', 'multipleOf'] as const) {
    if (Object.hasOwn(value, key) && !valid(value[key])) return false;
  }
  if (typeof value.multipleOf === 'number' && value.multipleOf <= 0) return false;
  for (const [exclusive, inclusive] of [['exclusiveMinimum', 'minimum'], ['exclusiveMaximum', 'maximum']] as const) {
    if (!Object.hasOwn(value, exclusive)) continue;
    if (dialect === '3.0') {
      if (typeof value[exclusive] !== 'boolean' || !Object.hasOwn(value, inclusive)) return false;
    } else if (!valid(value[exclusive])) return false;
  }
  return Object.freeze({
    ...(valid(value.minimum) ? { minimum: Object.freeze({ value: value.minimum, exclusive: dialect === '3.0' && value.exclusiveMinimum === true }) } : {}),
    ...(valid(value.maximum) ? { maximum: Object.freeze({ value: value.maximum, exclusive: dialect === '3.0' && value.exclusiveMaximum === true }) } : {}),
    ...(dialect === '3.1' && valid(value.exclusiveMinimum) ? { exclusiveMinimum: value.exclusiveMinimum } : {}),
    ...(dialect === '3.1' && valid(value.exclusiveMaximum) ? { exclusiveMaximum: value.exclusiveMaximum } : {}),
    ...(valid(value.multipleOf) ? { multipleOf: value.multipleOf } : {}),
  });
}

/** Exact decimal, bounded before bigint allocation or exponentiation. */
export function parseNumericLexeme(input: string): Decimal | undefined {
  if (input.length > 512) return undefined;
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/u.exec(input);
  if (!match) return undefined;
  const fraction = match[3] ?? '';
  const exponent = Number(match[4] ?? '0') - fraction.length;
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 512) return undefined;
  return { coefficient: BigInt(match[1] + match[2] + fraction), exponent };
}

export function matchesNumeric(rule: NumericRule, decimal: Decimal): boolean {
  const { coefficient, exponent } = decimal;
  const factor = 10n ** BigInt(Math.abs(exponent));
  const numerator = exponent >= 0 ? coefficient * factor : coefficient;
  const denominator = exponent >= 0 ? 1n : factor;
  const compare = (limit: number): bigint => numerator - BigInt(limit) * denominator;
  if (rule.minimum && (rule.minimum.exclusive ? compare(rule.minimum.value) <= 0n : compare(rule.minimum.value) < 0n)) return false;
  if (rule.maximum && (rule.maximum.exclusive ? compare(rule.maximum.value) >= 0n : compare(rule.maximum.value) > 0n)) return false;
  if (rule.exclusiveMinimum !== undefined && compare(rule.exclusiveMinimum) <= 0n) return false;
  if (rule.exclusiveMaximum !== undefined && compare(rule.exclusiveMaximum) >= 0n) return false;
  if (rule.multipleOf !== undefined && numerator % (BigInt(rule.multipleOf) * denominator) !== 0n) return false;
  return true;
}

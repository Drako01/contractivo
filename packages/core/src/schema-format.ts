import type { JsonShape } from './json-shape.ts';

const formats = ['date', 'uuid', 'ipv4', 'int32', 'int64'] as const;
export type SchemaFormat = (typeof formats)[number];

export function isSchemaFormat(value: unknown): value is SchemaFormat {
  return typeof value === 'string' && (formats as readonly string[]).includes(value);
}

export function formatType(format: SchemaFormat): 'integer' | 'string' {
  return format === 'int32' || format === 'int64' ? 'integer' : 'string';
}

function validDate(value: string): boolean {
  if (value.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8));
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1];
}

function validIpv4(value: string): boolean {
  if (value.length < 7 || value.length > 15) return false;
  const parts = value.split('.');
  return parts.length === 4 && parts.every((part) =>
    /^\d{1,3}$/u.test(part) && String(Number(part)) === part && Number(part) <= 255);
}

/** Supported formats are assertions, never remote lookups. Unknown formats are rejected at compile time. */
export function matchesFormat(format: SchemaFormat, shape: JsonShape): boolean {
  if (format === 'int32' || format === 'int64') {
    // Format applies to its numeric instance type only, including nullable/union schemas.
    if (shape.kind !== 'number') return true;
    if (!shape.integer || !shape.decimal) return false;
    const { coefficient, exponent } = shape.decimal;
    const factor = 10n ** BigInt(Math.abs(exponent));
    const numerator = exponent >= 0 ? coefficient * factor : coefficient;
    const denominator = exponent >= 0 ? 1n : factor;
    const bound = 2n ** BigInt(format === 'int32' ? 31 : 63);
    return numerator >= -bound * denominator && numerator <= (bound - 1n) * denominator;
  }
  if (shape.kind !== 'string') return true;
  const value = shape.value;
  if (value === undefined) return false;
  switch (format) {
    case 'date': return validDate(value);
    case 'uuid': return value.length === 36 &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(value);
    case 'ipv4': return validIpv4(value);
  }
}

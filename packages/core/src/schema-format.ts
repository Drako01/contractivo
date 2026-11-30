import { isIP } from 'node:net';
import type { JsonShape } from './json-shape.ts';

const formats = ['date', 'date-time', 'time', 'uuid', 'ipv4', 'ipv6', 'hostname', 'int32', 'int64', 'json-pointer', 'relative-json-pointer', 'byte'] as const;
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

/** RFC 3339 clock syntax; leap-second validation needs external chronology.
 * An otherwise plausible leap second is inconclusive, never an automatic PASS or FAIL.
 */
function validTime(value: string): boolean | undefined {
  const match = /^(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:[Zz]|([+-])(\d{2}):(\d{2}))$/u.exec(value);
  if (!match || match[0] !== value) return false;
  const hour = Number(match[1]), minute = Number(match[2]), second = Number(match[3]);
  const offsetHour = Number(match[5] ?? '0'), offsetMinute = Number(match[6] ?? '0');
  if (hour > 23 || minute > 59 || second > 60 || offsetHour > 23 || offsetMinute > 59) return false;
  if (second !== 60) return true;
  const offset = (match[4] === '-' ? -1 : 1) * (offsetHour * 60 + offsetMinute);
  const utcMinute = ((hour * 60 + minute - offset) % 1440 + 1440) % 1440;
  return utcMinute === 1439 ? undefined : false;
}

function validDateTime(value: string): boolean | undefined {
  if (value.length < 20 || !validDate(value.slice(0, 10)) || !/^[Tt]$/u.test(value[10])) return false;
  return validTime(value.slice(11));
}

function validHostname(value: string): boolean {
  if (value.length < 1 || value.length > 254) return false;
  const name = value.endsWith('.') ? value.slice(0, -1) : value;
  if (!name.length || name.length > 253) return false;
  return name.split('.').every((label) => label.length >= 1 && label.length <= 63 &&
    /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/iu.test(label) && !/[\r\n]/u.test(label));
}

/** Syntax only: do not resolve a pointer or apply the stricter execution-pointer policy. */
function validJsonPointer(value: string): boolean {
  return (value === '' || value.startsWith('/')) && !/~(?:[^01]|$)/u.test(value);
}

function validRelativeJsonPointer(value: string): boolean | undefined {
  const match = /^(?:0|[1-9]\d*)([\s\S]*)$/u.exec(value);
  if (!match) return false;
  const suffix = match[1];
  // Index manipulation appears in later draft variants; do not assert it here.
  if (/^[+-]/u.test(suffix)) return undefined;
  return suffix === '#' || validJsonPointer(suffix);
}

/** RFC 4648 standard alphabet and padding; no decoding or retained bytes. */
function validByte(value: string): boolean | undefined {
  if (value.length % 4 !== 0) return false;
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  const end = value.length - padding;
  for (let index = 0; index < end; index++) {
    if (!alphabet.includes(value[index])) return false;
  }
  if (padding === 0) return true;
  // Nonzero unused bits are not canonical; RFC 4648 permits decoders to reject them.
  const last = alphabet.indexOf(value[end - 1]);
  return (last & (padding === 2 ? 15 : 3)) === 0 ? true : undefined;
}

/** Supported formats are assertions, never remote lookups. Unknown formats are rejected at compile time. */
export function matchesFormat(format: SchemaFormat, shape: JsonShape): boolean | undefined {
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
    case 'date-time': return validDateTime(value);
    case 'time': return validTime(value);
    case 'hostname': return validHostname(value);
    case 'ipv6': return value.length <= 45 && !value.includes('%') && isIP(value) === 6;
    case 'uuid': return value.length === 36 &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(value);
    case 'ipv4': return validIpv4(value);
    case 'json-pointer': return validJsonPointer(value);
    case 'relative-json-pointer': return validRelativeJsonPointer(value);
    case 'byte': return validByte(value);
  }
}

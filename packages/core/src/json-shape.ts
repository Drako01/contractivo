import { parseNumericLexeme } from './numeric-schema.ts';

/** Transient structure; optional exact decimals exist only during schema evaluation. */
export type JsonShape =
  | { kind: 'object'; properties: Map<string, JsonShape> }
  | { kind: 'array'; items: JsonShape[] }
  | { kind: 'number'; integer: boolean; decimal?: ReturnType<typeof parseNumericLexeme> }
  | { kind: 'string'; length: number; value?: string }
  | { kind: 'boolean'; value?: boolean }
  | { kind: 'null' };

type ShapeResult = { ok: true; shape: JsonShape } |
  { ok: false; reason: 'invalidJson' | 'observationLimit' | 'ambiguousJson' };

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

/** Syntax validation followed by a bounded token walk preserving exact number lexemes and detecting duplicate keys. */
export function parseObservedShape(json: string, numeric = false, literals = false): ShapeResult {
  if (json.length > 1024 * 1024) return { ok: false, reason: 'observationLimit' };
  try { JSON.parse(json); } catch { return { ok: false, reason: 'invalidJson' }; }
  const tokens = json.matchAll(/"(?:[^"\\]|\\[\s\S])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|[{}\[\],:]/gu);
  let token = tokens.next().value?.[0];
  const take = (): string => {
    if (token === undefined) throw new Error('invalidJson');
    const current = token;
    token = tokens.next().value?.[0];
    return current;
  };
  let nodes = 0;
  const walk = (depth: number): JsonShape => {
    if (++nodes > 100_000 || depth > 64) throw new Error('observationLimit');
    const current = take();
    if (current === '{') {
      const properties = new Map<string, JsonShape>();
      if (token !== '}') {
        do {
          const name = JSON.parse(take()) as string;
          if (properties.has(name)) throw new Error('ambiguousJson');
          if (take() !== ':') throw new Error('invalidJson');
          properties.set(name, walk(depth + 1));
          if (token !== ',') break;
          take();
        } while (true);
      }
      if (take() !== '}') throw new Error('invalidJson');
      return { kind: 'object', properties };
    }
    if (current === '[') {
      const items: JsonShape[] = [];
      if (token !== ']') {
        do {
          items.push(walk(depth + 1));
          if (token !== ',') break;
          take();
        } while (true);
      }
      if (take() !== ']') throw new Error('invalidJson');
      return { kind: 'array', items };
    }
    if (current.startsWith('"')) {
      const value = JSON.parse(current) as string;
      let length = 0;
      for (const _character of value) length++;
      return { kind: 'string', length, ...(literals ? { value } : {}) };
    }
    if (current === 'null') return { kind: 'null' };
    if (current === 'true' || current === 'false') return { kind: 'boolean', ...(literals ? { value: current === 'true' } : {}) };
    const decimal = numeric ? parseNumericLexeme(current) : undefined;
    if (numeric && !decimal) throw new Error('observationLimit');
    return { kind: 'number', integer: isIntegerLexeme(current), ...(decimal ? { decimal } : {}) };
  };
  try {
    const shape = walk(0);
    if (token !== undefined) return { ok: false, reason: 'invalidJson' };
    return { ok: true, shape };
  } catch (error) {
    const reason = error instanceof Error ? error.message : '';
    return { ok: false, reason: reason === 'observationLimit' || reason === 'ambiguousJson' ? reason : 'invalidJson' };
  }
}

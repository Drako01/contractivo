import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { importOpenApiYaml } from '../packages/adapters/src/openapi-yaml.ts';

const source = 'fixtures/shop/openapi.yaml';
const fixture = readFileSync(new URL('../' + source, import.meta.url), 'utf8');
const parse = (input) => importOpenApiYaml(input, source);

test('YAML inventory preserves raw source hash and OpenAPI dialect', () => {
  const inventory = parse(fixture);
  assert.equal(inventory.dialect, '3.0');
  assert.equal(inventory.operations.length, 1);
  assert.equal(inventory.operations[0].path, '/orders');
  assert.equal(inventory.source.sha256, createHash('sha256').update(fixture).digest('hex'));
});

test('YAML rejects duplicate keys, multiple documents, aliases and unsafe keys', () => {
  assert.throws(() => parse('openapi: 3.0.3\npaths: {}\npaths: {}'), /INVALID_YAML/);
  assert.throws(() => parse(fixture + '\n---\npaths: {}'), /INVALID_YAML/);
  assert.throws(() => parse('openapi: 3.0.3\npaths: &p {}\ncopy: *p'), /YAML_ALIAS_UNSUPPORTED/);
  assert.throws(() => parse('openapi: 3.0.3\npaths:\n  __proto__: {}'), /UNSAFE_KEY/);
  assert.throws(() => parse('openapi: 3.0.3\npaths:\n  1: {}'), /YAML_NON_STRING_KEY/);
});

test('YAML rejects oversized, unknown-tag and nonfinite documents', () => {
  assert.throws(() => parse(' '.repeat(1024 * 1024 + 1)), /DOCUMENT_LIMIT/);
  assert.throws(() => parse('openapi: 3.0.3\npaths: !remote {}'), /INVALID_YAML/);
  assert.throws(() => parse('openapi: 3.0.3\npaths: {}\nx-value: .inf'), /INVALID_NUMBER/);
});

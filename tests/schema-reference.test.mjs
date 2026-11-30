import assert from 'node:assert/strict';
import test from 'node:test';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { importOpenApiYaml } from '../packages/adapters/src/openapi-yaml.ts';
import { assertRootSchema } from '../packages/core/src/schema-assertion.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { availableRequestPreviews } from '../packages/adapters/src/request-preview.ts';
import { createExecutionPlan } from '../packages/adapters/src/execution-plan.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';
import { startShopFixture } from '../fixtures/shop/server.mjs';

const ref = (name) => ({ $ref: '#/components/schemas/' + name });
const document = (schema, schemas, version = '3.1.0') => ({
  openapi: version,
  paths: { '/orders/synthetic-1': { get: { responses: {
    200: { content: { 'application/json': { schema } } },
  } } } },
  components: { schemas },
});
const parse = (schema, schemas, version) => importOpenApiJson(JSON.stringify(document(schema, schemas, version)), 'fixture.json');
const rule = (inventory) => inventory.content[inventory.operations[0].id].responses[0].schemaRules[0].rule;

test('local schema components support chains, nested references, shared targets and both dialects', () => {
  for (const version of ['3.0.3', '3.1.0']) {
    const schemas = {
      Alias: ref('Order'),
      Order: { type: 'object', required: ['quantity'], properties: {
        quantity: ref('Quantity'), other: ref('Quantity'),
      } },
      Quantity: { allOf: [{ type: 'integer' }, { type: 'number', minimum: 1 }] },
    };
    const inventory = parse(ref('Alias'), schemas, version);
    assert.deepEqual(inventory.diagnostics, []);
    assert.equal(assertRootSchema(rule(inventory), '{"quantity":2,"other":3}').verdict, 'PASS');
    assert.equal(assertRootSchema(rule(inventory), '{"quantity":0}').verdict, 'FAIL');
    assert.equal(assertRootSchema(rule(inventory), '{"quantity":1,"other":"3"}').verdict, 'FAIL');
  }
});

test('missing, external, sibling, cyclic, oversized and unsupported schema references fail closed', () => {
  const chain = Object.fromEntries(Array.from({ length: 20 }, (_, i) => ['S' + i, ref('S' + (i + 1))]));
  chain.S20 = { type: 'integer' };
  const cases = [
    [ref('Missing'), {}],
    [{ $ref: '../external.json' }, {}],
    [{ $ref: 'https://example.invalid/schema.json' }, {}],
    [{ $ref: '#/components/schemas/A/properties/x' }, { A: { type: 'object', properties: { x: { type: 'integer' } } } }],
    [{ ...ref('A'), type: 'string' }, { A: { type: 'integer' } }],
    [ref('A'), { A: ref('B'), B: ref('A') }],
    [ref('A'), { A: { type: 'object', properties: { x: ref('A') } } }],
    [ref('A'), { A: { $id: 'https://example.invalid/other', type: 'string' } }],
    [ref('S0'), chain],
    [ref('A'), { A: { anyOf: [{ type: 'string' }, ref('Missing')] } }],
  ];
  for (const [schema, schemas] of cases) {
    const inventory = parse(schema, schemas);
    assert.equal(rule(inventory).kind, 'unsupported');
    assert.ok(inventory.diagnostics.length > 0);
    assert.deepEqual(availableRequestPreviews(inventory, localEnvironment('http://127.0.0.1:8080')), []);
  }
  const partial = parse({ allOf: [ref('A'), { type: 'string', pattern: 'a' }] }, { A: { type: 'string' } });
  assert.equal(rule(partial).kind, 'unsupported');
  assert.ok(partial.diagnostics.some((d) => d.code === 'REFERENCE_NOT_EXPANDED'));
});

test('YAML response schema references compile from the same parsed document', () => {
  const yaml = [
    'openapi: 3.1.0', 'paths:', '  /orders/synthetic-1:', '    get:', '      responses:',
    '        "200":', '          content:', '            application/json:', '              schema:',
    '                $ref: "#/components/schemas/Order"', 'components:', '  schemas:',
    '    Order:', '      type: object', '      properties:', '        quantity:', '          type: integer',
  ].join('\n');
  const inventory = importOpenApiYaml(yaml, 'fixture.yaml');
  assert.deepEqual(inventory.diagnostics, []);
  assert.equal(assertRootSchema(rule(inventory), '{"quantity":1}').verdict, 'PASS');
  assert.equal(assertRootSchema(rule(inventory), '{"quantity":"1"}').verdict, 'FAIL');
});

test('reviewable local plans execute referenced schema against good and regressed HTTP fixtures', async (t) => {
  for (const mode of ['good', 'regressed']) {
    const fixture = await startShopFixture(mode);
    t.after(() => fixture.close());
    const inventory = parse(ref('Order'), { Order: { type: 'object', properties: { quantity: ref('Quantity') } },
      Quantity: { type: 'integer', minimum: 1, description: 'schema-private-canary' } });
    const environment = localEnvironment(fixture.origin);
    const previews = availableRequestPreviews(inventory, environment);
    assert.equal(previews.length, 1);
    const plan = createExecutionPlan('c'.repeat(32), inventory, environment, previews[0], Date.now());
    const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
    assert.equal(result.schema.verdict, mode === 'good' ? 'PASS' : 'FAIL');
    assert.ok(!JSON.stringify(inventory).includes('schema-private-canary'));
    assert.ok(!JSON.stringify(result).includes('fixture-only'));
  }
});

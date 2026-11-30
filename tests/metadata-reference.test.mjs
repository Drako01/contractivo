import assert from 'node:assert/strict';
import test from 'node:test';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';

const ref = ($ref) => ({ $ref });
const parse = (doc) => importOpenApiJson(JSON.stringify({ openapi: '3.1.0', ...doc }), 'api.json');

test('resolves bounded local references for parameters, request bodies, responses and security schemes', () => {
  const inventory = parse({
    paths: { '/alias': ref('#/components/pathItems/Orders') },
    security: [{ token: [] }],
    components: {
      pathItems: { Orders: { post: {
        parameters: [ref('#/components/parameters/Alias')],
        requestBody: ref('#/components/requestBodies/Order'),
        responses: { 201: ref('#/components/responses/Created') },
      } } },
      parameters: {
        Alias: ref('#/components/parameters/Id'),
        Id: { name: 'id', in: 'query', required: true },
      },
      requestBodies: { Order: { content: { 'application/json': {} } } },
      responses: { Created: { content: { 'application/json': {} } } },
      securitySchemes: { token: ref('#/components/securitySchemes/real'), real: { type: 'http' } },
    },
  });
  const operation = inventory.operations[0];
  assert.equal(operation.path, '/alias');
  assert.deepEqual(inventory.parameters[operation.id], [{ name: 'id', in: 'query', required: true }]);
  assert.deepEqual(inventory.content[operation.id], {
    request: ['application/json'], responses: [{ status: '201', mediaTypes: ['application/json'] }],
  });
  assert.deepEqual(inventory.security[operation.id].alternatives, [[{ name: 'token', type: 'http', scopesOrRoles: [] }]]);
  assert.deepEqual(inventory.diagnostics, []);
});

test('schema references remain explicit and are never expanded as metadata', () => {
  const inventory = parse({
    paths: { '/orders': { get: { parameters: [ref('#/components/parameters/Id')] } } },
    components: {
      parameters: { Id: { name: 'id', in: 'query', schema: ref('#/components/schemas/Id') } },
      schemas: { Id: { type: 'string' } },
    },
  });
  assert.deepEqual(inventory.parameters[inventory.operations[0].id], [{ name: 'id', in: 'query', required: false }]);
  assert.deepEqual(inventory.diagnostics, [{
    code: 'REFERENCE_NOT_EXPANDED', pointer: '/components/parameters/Id/schema/$ref',
  }]);
});

test('cycles, external paths and ambiguous siblings remain excluded with diagnostics', () => {
  const inventory = parse({
    paths: { '/orders': { get: {
      parameters: [ref('#/components/parameters/A')],
      requestBody: { $ref: '#/components/requestBodies/Body', description: 'ambiguous' },
      responses: { 200: ref('../external.json') },
    } } },
    components: {
      parameters: { A: ref('#/components/parameters/B'), B: ref('#/components/parameters/A') },
      requestBodies: { Body: { content: { 'application/json': {} } } },
    },
  });
  const operation = inventory.operations[0];
  assert.deepEqual(inventory.parameters[operation.id], []);
  assert.deepEqual(inventory.content[operation.id], { request: [], responses: [] });
  for (const code of ['REFERENCE_CYCLE', 'REFERENCE_EXTERNAL_UNSUPPORTED', 'PARAMETER_REFERENCE_UNSUPPORTED', 'CONTENT_REFERENCE_UNSUPPORTED']) {
    assert.ok(inventory.diagnostics.some((diagnostic) => diagnostic.code === code));
  }
});

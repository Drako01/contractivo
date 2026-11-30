import assert from 'node:assert/strict';
import test from 'node:test';
import { assertDeclaredStatus } from '../packages/core/src/http-assertions.ts';
import { evaluateDeclaredStatus } from '../packages/adapters/src/http-assertions.ts';
import { importOpenApiJson } from '../packages/adapters/src/openapi-json.ts';
import { manualInventory } from '../packages/adapters/src/manual-inventory.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { staticRequestPreview } from '../packages/core/src/request-preview.ts';
import { createExecutionPlan } from '../packages/adapters/src/execution-plan.ts';
import { executeLocalPlan } from '../packages/adapters/src/local-http.ts';
import { startShopFixture } from '../fixtures/shop/server.mjs';
import { renderPanel } from '../packages/extension/src/panel-html.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';

const observed = (status) => ({ outcome: 'observed', status, bytes: 0 });
const evaluate = (status, declared) => assertDeclaredStatus(observed(status), declared, true);

test('exact response precedes range, range precedes default, undocumented status fails', () => {
  assert.equal(evaluate(200, ['default', '2XX', '200']).matched, '200');
  assert.equal(evaluate(201, ['default', '2XX']).matched, '2XX');
  assert.equal(evaluate(404, ['default', '2XX']).matched, 'default');
  assert.equal(evaluate(404, ['200']).verdict, 'FAIL');
  assert.equal(evaluate(500, ['500']).verdict, 'PASS');
  assert.equal(assertDeclaredStatus({ outcome: 'redirect', status: 302, bytes: 0 }, ['302'], true).matched, '302');
});

test('unknown, missing and incomplete expectations never turn into PASS', () => {
  assert.equal(evaluate(200, []).verdict, 'SKIP');
  assert.equal(evaluate(200, ['2xx']).verdict, 'UNSUPPORTED');
  assert.equal(assertDeclaredStatus(observed(200), ['200'], false).verdict, 'UNSUPPORTED');
  for (const outcome of ['timeout', 'responseLimit', 'encoding', 'connection']) {
    assert.equal(assertDeclaredStatus({ outcome }, ['200'], true).verdict, 'INCONCLUSIVE');
  }
  assert.equal(assertDeclaredStatus({ outcome: 'blocked' }, ['200'], true).verdict, 'BLOCKED');
  assert.equal(assertDeclaredStatus({ outcome: 'cancelled' }, ['200'], true).verdict, 'CANCELLED');
  assert.equal(evaluate(999, ['default']).verdict, 'INCONCLUSIVE');
});

function setup(origin, responses, path = '/orders') {
  const inventory = importOpenApiJson(JSON.stringify({ openapi: '3.1.0', paths: {
    [path]: { get: { responses } },
  } }), 'fixture.json');
  const environment = localEnvironment(origin);
  const preview = staticRequestPreview(inventory.operations[0], environment);
  const plan = createExecutionPlan('b'.repeat(32), inventory, environment, preview, Date.now());
  return { inventory, environment, preview, plan };
}

test('real fixture status matches contract; missing route fails and different contract is unsupported', async (t) => {
  const fixture = await startShopFixture();
  t.after(() => fixture.close());
  const success = setup(fixture.origin, { 200: { description: 'ok' } });
  const failure = setup(fixture.origin, { 200: { description: 'ok' } }, '/missing');
  for (const [context, verdict] of [[success, 'PASS'], [failure, 'FAIL']]) {
    const observation = await executeLocalPlan(context.plan, new AbortController().signal);
    assert.equal(evaluateDeclaredStatus(context.inventory, context.plan, observation).verdict, verdict);
  }
  assert.equal(evaluateDeclaredStatus(failure.inventory, success.plan, observed(200)).verdict, 'UNSUPPORTED');
  const manual = manualInventory([{ method: 'GET', path: '/orders' }]);
  const preview = staticRequestPreview(manual.operations[0], success.environment);
  const plan = createExecutionPlan('c'.repeat(32), manual, success.environment, preview, Date.now());
  assert.equal(evaluateDeclaredStatus(manual, plan, observed(200)).verdict, 'SKIP');
});

test('localized status result explicitly distinguishes coverage from business success and hides restricted state', () => {
  const context = setup('http://127.0.0.1:8080', { 200: { description: 'ok' } });
  const observation = observed(404);
  const assertion = evaluateDeclaredStatus(context.inventory, context.plan, observation);
  assert.ok(Object.isFrozen(assertion) && Object.isFrozen(assertion.expected));
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const state = { trusted: true, hasWorkspace: true, project: 'fixture', ...context,
      observation: { hash: context.plan.sha256, observation, assertion } };
    const html = renderPanel('a'.repeat(32), labels, state);
    assert.ok(html.includes(labels.assertionUndeclared));
    assert.ok(html.includes(labels.assertionScope));
    assert.ok(!renderPanel('a'.repeat(32), labels, { ...state, trusted: false }).includes(labels.assertionScope));
  }
});

import { assertDeclaredMedia } from '../packages/core/src/media-assertion.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';

test('media essence rules are bounded, case insensitive and conservative', () => {
  const observation = { outcome: 'observed', status: 200, bytes: 5 };
  const status = assertDeclaredStatus(observation, ['200'], true);
  const check = (rules, values, obs = observation) => assertDeclaredMedia(status, obs, rules, values);
  assert.equal(check(['application/json'], ['Application/JSON; charset=utf-8']).verdict, 'PASS');
  assert.equal(check(['application/*'], ['application/problem+json']).verdict, 'PASS');
  assert.equal(check(['*/*'], ['text/plain']).verdict, 'PASS');
  assert.equal(check(['application/json'], ['text/plain']).verdict, 'FAIL');
  assert.equal(check(['application/json'], []).reason, 'missing');
  assert.equal(check(['application/json'], ['text/plain', 'application/json']).verdict, 'INCONCLUSIVE');
  assert.equal(check(['application/json'], ['text/plain, application/json']).verdict, 'INCONCLUSIVE');
  assert.equal(check(['application/*+json'], ['application/problem+json']).verdict, 'UNSUPPORTED');
  assert.equal(check(['application/json'], ['application/json'], { ...observation, bytes: 0 }).verdict, 'INCONCLUSIVE');
  assert.equal(check([], []).verdict, 'SKIP');
  assert.ok(!JSON.stringify(check(['application/json'], ['text/private-canary'])).includes('private-canary'));
});

test('real fixture selects exact response media rule without retaining headers', async (t) => {
  const fixture = await startShopFixture();
  t.after(() => fixture.close());
  const context = setup(fixture.origin, {
    200: { description: 'ok', content: { 'application/json': {} } },
    '2XX': { description: 'range', content: { 'text/plain': {} } },
  });
  const result = await executeDeclaredAssertions(context.inventory, context.plan, new AbortController().signal);
  assert.equal(result.assertion.matched, '200');
  assert.equal(result.media.verdict, 'PASS');
  assert.deepEqual(result.media.expected, ['application/json']);
  assert.ok(!JSON.stringify(result).includes('charset'));
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const state = { trusted: true, hasWorkspace: true, project: 'fixture', ...context,
      observation: { hash: context.plan.sha256, ...result } };
    assert.ok(renderPanel('a'.repeat(32), labels, state).includes(labels.mediaMatched));
    assert.ok(!renderPanel('a'.repeat(32), labels, { ...state, trusted: false }).includes(labels.mediaTitle));
  }
});

import { assertRequiredHeaders } from '../packages/core/src/header-assertion.ts';

test('required header presence is case insensitive, bounded and never implies value validity', () => {
  const observation = observed(200);
  const status = assertDeclaredStatus(observation, ['200'], true);
  const check = (expected, names, obs = observation) => assertRequiredHeaders(status, obs, expected, names);
  assert.equal(check(['X-Required'], ['x-required']).verdict, 'PASS');
  assert.deepEqual(check(['X-Required', 'X-Missing'], ['x-required']).missing, ['x-missing']);
  assert.equal(check(['X-Required'], []).verdict, 'FAIL');
  assert.equal(check(['X-Required'], undefined).verdict, 'INCONCLUSIVE');
  assert.equal(check(['X-Required'], [], { outcome: 'redirect', status: 302, bytes: 0 }).verdict, 'INCONCLUSIVE');
  assert.equal(check([], []).verdict, 'SKIP');
  assert.equal(check(['content-type'], []).verdict, 'UNSUPPORTED');
  assert.equal(check(['bad name'], []).verdict, 'UNSUPPORTED');
  assert.ok(!JSON.stringify(check(['X-Required'], ['x-private-canary'])).includes('private-canary'));
});

test('real fixture checks required header names by matched status, with localized privacy-safe results', async (t) => {
  const fixture = await startShopFixture();
  t.after(() => fixture.close());
  for (const [name, verdict] of [['X-Contractivo-Fixture', 'PASS'], ['X-Missing', 'FAIL']]) {
    const context = setup(fixture.origin, {
      200: { headers: { [name]: { required: true }, 'X-Optional': { required: false } } },
      '2XX': { headers: { 'X-Other-Rule': { required: true } } },
    });
    const result = await executeDeclaredAssertions(context.inventory, context.plan, new AbortController().signal);
    assert.equal(result.headers.verdict, verdict);
    assert.deepEqual(result.headers.expected, [name.toLowerCase()]);
    assert.ok(!JSON.stringify(result.headers).includes('cache-control'));
    assert.ok(!JSON.stringify(result.headers).includes('synthetic'));
    for (const locale of ['en', 'es-AR', 'pt-BR']) {
      const labels = labelsFor(locale);
      const state = { trusted: true, hasWorkspace: true, project: 'fixture', ...context,
        observation: { hash: context.plan.sha256, ...result } };
      const html = renderPanel('a'.repeat(32), labels, state);
      assert.ok(html.includes(verdict === 'PASS' ? labels.headersMatched : labels.headersMissing));
      assert.ok(!renderPanel('a'.repeat(32), labels, { ...state, trusted: false }).includes(labels.headersTitle));
    }
  }
});

import { assertDeclaredBody } from '../packages/core/src/body-assertion.ts';

test('body coverage distinguishes absence, undeclared bytes, optional content and unobserved payloads', () => {
  const check = (bytes, declared, code = 200, method = 'GET') => {
    const observation = { outcome: 'observed', status: code, bytes };
    return assertDeclaredBody(assertDeclaredStatus(observation, [String(code)], true), observation, method, declared);
  };
  assert.deepEqual(check(0, false), { verdict: 'PASS', reason: 'empty' });
  assert.deepEqual(check(3, false), { verdict: 'FAIL', reason: 'undeclaredBody' });
  assert.equal(check(3, true).verdict, 'PASS');
  assert.equal(check(0, true).verdict, 'INCONCLUSIVE');
  assert.equal(check(0, false, 204).verdict, 'SKIP');
  assert.equal(check(0, true, 200, 'HEAD').verdict, 'SKIP');
  assert.equal(check(3, true, 205).verdict, 'FAIL');
  const redirect = { outcome: 'redirect', status: 302, bytes: 0 };
  assert.equal(assertDeclaredBody(assertDeclaredStatus(redirect, ['302'], true), redirect, 'GET', false).verdict, 'INCONCLUSIVE');
  const cancelled = { outcome: 'cancelled' };
  assert.equal(assertDeclaredBody(assertDeclaredStatus(cancelled, ['200'], true), cancelled, 'GET', false).verdict, 'CANCELLED');
});

test('real body coverage reports undeclared bytes without retaining payload and renders in all locales', async (t) => {
  const fixture = await startShopFixture();
  t.after(() => fixture.close());
  const context = setup(fixture.origin, { 200: { description: 'no declared content' } });
  const result = await executeDeclaredAssertions(context.inventory, context.plan, new AbortController().signal);
  assert.equal(result.body.verdict, 'FAIL');
  assert.ok(!JSON.stringify(result).includes('fixture-only'));
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const state = { trusted: true, hasWorkspace: true, project: 'fixture', ...context,
      observation: { hash: context.plan.sha256, ...result } };
    const html = renderPanel('a'.repeat(32), labels, state);
    assert.ok(html.includes(labels.bodyUndeclared));
    assert.ok(!renderPanel('a'.repeat(32), labels, { ...state, trusted: false }).includes(labels.bodyTitle));
  }
});

import { assertRootSchema, compileRootSchema } from '../packages/core/src/schema-assertion.ts';

test('root schemas respect dialects, nullability and exact decimal integer membership', () => {
  const check = (raw, dialect, json) => assertRootSchema(compileRootSchema(raw, dialect), json).verdict;
  assert.equal(check({ type: 'object' }, '3.0', '{}'), 'PASS');
  assert.equal(check({ type: 'object' }, '3.1', '[]'), 'FAIL');
  assert.equal(check({ type: 'string', nullable: true }, '3.0', 'null'), 'PASS');
  assert.equal(check({ type: ['string', 'null'] }, '3.1', 'null'), 'PASS');
  assert.equal(check({ type: 'string', nullable: true }, '3.1', 'null'), 'UNSUPPORTED');
  assert.equal(check({ type: 'object', required: ['id'] }, '3.1', '{}'), 'FAIL');
  assert.equal(check({ type: 'integer' }, '3.1', '1.000000000000000000001'), 'FAIL');
  assert.equal(check({ type: 'integer' }, '3.1', '1.20e1'), 'PASS');
  assert.equal(check({ type: 'integer' }, '3.1', '1e-1000'), 'FAIL');
  assert.equal(check({ type: 'number' }, '3.1', '1.2'), 'PASS');
  assert.equal(check({ type: 'boolean' }, '3.1', 'not-json'), 'FAIL');
  assert.equal(check({ type: 'boolean' }, '3.1', undefined), 'INCONCLUSIVE');
  assert.equal(check({ type: 'object' }, 'unsupported', '{}'), 'UNSUPPORTED');
});

test('real JSON fixture evaluates selected schema and never retains payload or schema examples', async (t) => {
  const fixture = await startShopFixture();
  t.after(() => fixture.close());
  for (const [schema, verdict] of [[{ type: 'object', examples: ['schema-private-canary'] }, 'PASS'],
    [{ type: 'array' }, 'FAIL'], [{ type: 'object', properties: { orders: { type: 'array' } } }, 'PASS'],
    [{ type: 'object', properties: { orders: { type: 'array', minItems: 1 } } }, 'PASS']]) {
    const context = setup(fixture.origin, { 200: { description: 'ok', content: {
      'application/json': { schema }, '*/*': { schema: { type: 'array' } },
    } } });
    const result = await executeDeclaredAssertions(context.inventory, context.plan, new AbortController().signal);
    assert.equal(result.schema.verdict, verdict);
    assert.ok(!JSON.stringify(result).includes('fixture-only'));
    assert.ok(!JSON.stringify(context.inventory).includes('schema-private-canary'));
    for (const locale of ['en', 'es-AR', 'pt-BR']) {
      const labels = labelsFor(locale);
      const state = { trusted: true, hasWorkspace: true, project: 'fixture', ...context,
        observation: { hash: context.plan.sha256, ...result } };
      assert.ok(renderPanel('a'.repeat(32), labels, state).includes(labels.schemaTitle));
      assert.ok(!renderPanel('a'.repeat(32), labels, { ...state, trusted: false }).includes(labels.schemaTitle));
    }
  }
});

import { assertManualStatus, isStatusExpectation } from '../packages/core/src/manual-status-assertion.ts';
import { ProjectSessions } from '../packages/extension/src/project-sessions.ts';

test('manual status accepts only explicit bounded final-status rules', () => {
  for (const [rule, code, verdict] of [
    ['200', 200, 'PASS'], ['200,404', 404, 'PASS'], ['2XX', 299, 'PASS'],
    ['400-404', 404, 'PASS'], ['400-404', 405, 'FAIL'], ['200', 500, 'FAIL'],
    ['200,2XX', 204, 'PASS'], ['599', 599, 'PASS'], ['500', 500, 'PASS'],
  ]) assert.equal(assertManualStatus(rule, observed(code)).verdict, verdict);
  for (const rule of ['', 'default', '1XX', '600', '200\n', '2xx', '200, 404', '404-400',
    '200,200', '200,201,202,203,204,205,206,207,208', 200, null]) {
    assert.equal(isStatusExpectation(rule), false);
    assert.equal(assertManualStatus(rule, observed(200)).verdict, 'UNSUPPORTED');
  }
  assert.equal(assertManualStatus(undefined, observed(200)).verdict, 'SKIP');
  assert.equal(assertManualStatus('302', { outcome: 'redirect', status: 302, bytes: 0 }).verdict, 'PASS');
  for (const [outcome, verdict] of [['blocked','BLOCKED'], ['cancelled','CANCELLED'], ['timeout','INCONCLUSIVE'], ['connection','INCONCLUSIVE']]) {
    assert.equal(assertManualStatus('200', { outcome }).verdict, verdict);
  }
  assert.equal(assertManualStatus('2XX', observed(999)).verdict, 'INCONCLUSIVE');
});

test('manual HTTP status is independent of declared coverage, bound to consent and localized', async (t) => {
  const fixture = await startShopFixture();
  t.after(() => fixture.close());
  const context = setup(fixture.origin, { 200: { description: 'ok' }, 404: { description: 'missing' } }, '/missing');
  const preview = { ...context.preview, statusExpectation: '200,202' };
  const sessions = new ProjectSessions();
  sessions.reconcile(['one'], true); sessions.select('one'); sessions.inventory = context.inventory; sessions.environment = context.environment;
  sessions.preview = preview;
  const now = Date.now();
  const plan = sessions.buildPlan(now);
  assert.ok(sessions.approve(plan, now));
  const result = await executeDeclaredAssertions(context.inventory, plan, new AbortController().signal);
  assert.equal(result.assertion.verdict, 'PASS');
  assert.equal(result.manualStatus.verdict, 'FAIL');
  assert.equal(result.manualStatus.actual, 404);
  assert.equal(result.manualStatus.expected, '200,202');
  assert.ok(Object.isFrozen(result.manualStatus));
  sessions.preview = { ...preview, statusExpectation: '404' };
  assert.equal(sessions.isApproved(now), false);
  assert.notEqual(sessions.buildPlan(now).sha256, plan.sha256);
  const tampered = { ...plan, request: { ...plan.request, statusExpectation: '404' } };
  const blocked = await executeDeclaredAssertions(context.inventory, tampered, new AbortController().signal);
  assert.equal(blocked.observation.outcome, 'blocked');
  assert.equal(blocked.manualStatus.verdict, 'BLOCKED');
  for (const locale of ['en', 'es-AR', 'pt-BR']) {
    const labels = labelsFor(locale);
    const state = { trusted: true, hasWorkspace: true, project: 'fixture', ...context, preview, plan,
      observation: { hash: plan.sha256, ...result } };
    const html = renderPanel('a'.repeat(32), labels, state);
    assert.ok(html.includes(labels.manualStatusMismatch));
    assert.ok(html.includes(labels.manualStatusScope));
    assert.ok(html.includes(labels.manualStatusConfigure));
    assert.ok(!renderPanel('a'.repeat(32), labels, { ...state, trusted: false }).includes(labels.manualStatusScope));
  }
});

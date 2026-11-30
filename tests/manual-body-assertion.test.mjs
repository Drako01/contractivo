import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { assertBody } from '../packages/core/src/manual-body-assertion.ts';
import { manualInventory } from '../packages/adapters/src/manual-inventory.ts';
import { localEnvironment } from '../packages/core/src/environment.ts';
import { staticRequestPreview } from '../packages/core/src/request-preview.ts';
import { createExecutionPlan } from '../packages/adapters/src/execution-plan.ts';
import { executeDeclaredAssertions } from '../packages/adapters/src/http-assertions.ts';
import { renderPanel } from '../packages/extension/src/panel-html.ts';
import { labelsFor } from '../packages/extension/src/labels.ts';

test('body presence verdict requires explicit expectation and complete delivered payload evidence', () => {
  const observed = (bytes, status = 200) => ({ outcome: 'observed', bytes, status });
  for (const [expectation, bytes, verdict] of [['present', 1, 'PASS'], ['present', 0, 'FAIL'], ['absent', 0, 'PASS'], ['absent', 1, 'FAIL']]) {
    assert.equal(assertBody(expectation, 'GET', observed(bytes)).verdict, verdict);
  }
  assert.equal(assertBody(undefined, 'GET', observed(0)).verdict, 'SKIP');
  assert.equal(assertBody('absent', 'HEAD', observed(0)).verdict, 'INCONCLUSIVE');
  for (const status of [204, 304]) assert.equal(assertBody('absent', 'GET', observed(0, status)).reason, 'protocolSuppressed');
  for (const outcome of ['timeout', 'connection', 'responseLimit', 'encoding', 'redirect']) {
    assert.equal(assertBody('absent', 'GET', { outcome }).verdict, 'INCONCLUSIVE');
  }
  assert.equal(assertBody('absent', 'GET', { outcome: 'cancelled' }).verdict, 'CANCELLED');
  assert.equal(assertBody('absent', 'GET', { outcome: 'blocked' }).verdict, 'BLOCKED');
  assert.equal(assertBody('absent', 'GET', observed(-1)).verdict, 'INCONCLUSIVE');
});

test('explicit body assertion executes on real local responses without retaining payload and is localized', async (t) => {
  const server = createServer((req, res) => {
    if (req.url === '/empty') res.end();
    else if (req.url === '/suppressed') { res.writeHead(204); res.end(); }
    else res.end('private-body-canary');
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => { server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); });
  const environment = localEnvironment('http://127.0.0.1:' + server.address().port);
  for (const [path, expectation, verdict] of [['/empty', 'absent', 'PASS'], ['/empty', 'present', 'FAIL'], ['/full', 'present', 'PASS'], ['/full', 'absent', 'FAIL'], ['/suppressed', 'absent', 'INCONCLUSIVE']]) {
    const inventory = manualInventory([{ method: 'GET', path }]);
    const preview = { ...staticRequestPreview(inventory.operations[0], environment), bodyExpectation: expectation };
    const plan = createExecutionPlan('b'.repeat(32), inventory, environment, preview, Date.now());
    const result = await executeDeclaredAssertions(inventory, plan, new AbortController().signal);
    assert.equal(result.manualBody.verdict, verdict);
    assert.equal(result.assertion.verdict, 'SKIP');
    assert.ok(!JSON.stringify(result).includes('private-body-canary'));
    for (const locale of ['en', 'es-AR', 'pt-BR']) {
      const labels = labelsFor(locale);
      const state = { trusted: true, hasWorkspace: true, project: 'fixture', inventory, environment, preview,
        observation: { hash: plan.sha256, ...result } };
      const html = renderPanel('a'.repeat(32), labels, state);
      assert.ok(html.includes(labels.manualBodyScope));
      assert.ok(!html.includes('private-body-canary'));
      assert.ok(!renderPanel('a'.repeat(32), labels, { ...state, trusted: false }).includes(labels.manualBodyScope));
    }
  }
});

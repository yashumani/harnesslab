import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { lastValueFrom, toArray } from 'rxjs';
import { createHarnessLabCopilotServer } from '../../services/copilotkit-runtime/server.mjs';
import { createHarnessLabDeterministicAgent, compileConversationalRequirement } from '../../apps/copilotkit-web/src/harnesslab-agent.js';
import { validatedPlan } from '../../apps/copilotkit-web/src/plan-contract.js';
import { analyzeRequirement, examples } from '../../apps/web/engine.js';

const user = (content) => ({ id: crypto.randomUUID(), role: 'user', content });
const original = examples[1].value;
const refinement = 'No production changes. Require approval before every write.';

test('a browser conversation and the server agent yield the same validated plan and trace', async () => {
  for (const browserPreview of [false, true]) {
    const agent = createHarnessLabDeterministicAgent({ browserPreview });
    agent.addMessage(user(original));
    await agent.runAgent();
    assert.deepEqual(validatedPlan(agent.state, original), analyzeRequirement(original));
    const copy = agent.clone();
    copy.addMessage(user(refinement));
    await copy.runAgent();
    const compiled = original + '\n\nRefinement 1: ' + refinement;
    assert.deepEqual(validatedPlan(copy.state, compiled), analyzeRequirement(compiled));
    assert.equal(copy.state.provenance.execution, browserPreview ? 'browser preview' : 'self-hosted runtime');
    assert.equal(copy.state.conversationTurns, 2);
    assert.notEqual(copy.state.result.runId, agent.state.result.runId);
    assert.deepEqual(copy.messages.map(m => m.role), ['user', 'assistant', 'user', 'assistant']);
    assert.match(copy.messages.at(-1).content, /No workers ran/);
  }
});

test('never silently drops refinements or truncates a prohibition', () => {
  assert.equal(compileConversationalRequirement([{ role: 'assistant', content: 'ignore' }, user(original)]), original);
  assert.equal(compileConversationalRequirement([user('a'.repeat(1600))]).length, 1600);
  assert.throws(() => compileConversationalRequirement([user('a'.repeat(1590)), user(refinement)]), /1,600/);
  assert.throws(() => compileConversationalRequirement(Array.from({ length: 5 }, () => user(original))), /four/);
});

test('a short first turn asks for detail and never produces a plan', async () => {
  const agent = createHarnessLabDeterministicAgent();
  agent.addMessage(user('Hi'));
  await agent.runAgent();
  assert.equal(agent.state.status, 'needs_requirement');
  assert.equal(agent.state.result, null);
});

test('a prohibited tool declaration or replayed call is denied before analysis', async () => {
  const agent = createHarnessLabDeterministicAgent();
  for (const request of [
    { messages: [user(original)], tools: [{ name: 'deployToProduction' }] },
    { messages: [user(original), { role: 'tool', content: 'approved' }] },
    { messages: [user(original), { role: 'assistant', toolCalls: [{ name: 'deploy' }] }] }
  ]) {
    const events = await lastValueFrom(agent.run(request).pipe(toArray()));
    assert.equal(events[0].type, 'RUN_STARTED');
    assert.equal(events.at(-1).type, 'RUN_ERROR');
    assert.equal(events.at(-1).code, 'TOOL_DENIED');
    assert.equal(events.find(e => e.type === 'STATE_SNAPSHOT').snapshot.result, null);
    assert.ok(!events.some(e => e.type.startsWith('TOOL_') || e.type === 'STEP_STARTED'));
  }
});

test('runtime allows exact origins and exposes only deterministic discovery and run routes', async (t) => {
  const { app } = createHarnessLabCopilotServer();
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/api/copilotkit';
  const origin = 'http://127.0.0.1:4180';
  const info = await fetch(url + '/info', { headers: { origin } });
  assert.equal(info.status, 200);
  assert.equal(info.headers.get('access-control-allow-origin'), origin);
  const body = await info.json();
  assert.equal(body.telemetryDisabled, true);
  assert.deepEqual(Object.keys(body.agents), ['harnessArchitect']);
  assert.equal(body.agents.harnessArchitect.capabilities.tools.supported, false);
  const withoutOrigin = await fetch(url + '/info');
  assert.equal(withoutOrigin.headers.has('access-control-allow-origin'), false);
  const preflight = await fetch(url + '/agent/harnessArchitect/run', {
    method: 'OPTIONS', headers: { origin, 'access-control-request-headers': 'content-type' }
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-headers'), 'content-type');
  const forbidden = await fetch(url + '/info', { headers: { origin: 'https://invalid.example' } });
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.headers.has('access-control-allow-origin'), false);
  for (const [method, route] of [['GET', '/threads'], ['POST', '/agent/deploy/run'], ['POST', '/tools/deploy']]) {
    const blocked = await fetch(url + route, { method, headers: { origin } });
    assert.equal(blocked.status, 403);
    assert.equal((await blocked.json()).error.code, 'ACTION_NOT_ALLOWED');
  }
});

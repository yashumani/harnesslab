import assert from 'node:assert/strict';
import { analyzeRequirement, examples } from '../apps/web/engine.js';
import { assertHarnessResult } from '../apps/web/result-contract.js';

// Exercise the rendered CopilotKit composer and tabs, independently checking the plan.
export async function verifyPlanFlow(client, mode, requests) {
  const evaluate = async (expression) => {
    const response = await client.send('Runtime.evaluate', { expression, returnByValue: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || 'Browser action failed');
    return response.result.value;
  };
  async function until(expression, label) {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(expression)) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('Timed out waiting for ' + label + ': ' + await evaluate("document.querySelector('.action-status')?.textContent"));
  }
  async function send(text) {
    await evaluate("document.querySelector('[data-testid=copilot-chat-textarea]').focus()");
    await client.send('Input.insertText', { text });
    await until("document.querySelector('[data-testid=copilot-send-button]')?.disabled === false", 'send button');
    await evaluate("document.querySelector('[data-testid=copilot-send-button]').click()");
  }
  async function tab(view) {
    await evaluate("[...document.querySelectorAll('.artifact-tabs button')].find(b => b.textContent === " + JSON.stringify(view) + ").click()");
    await until("document.querySelector('.artifact-tabs .active')?.textContent === " + JSON.stringify(view), view);
    return evaluate("document.querySelector('.artifact-body').innerText");
  }
  const first = analyzeRequirement(examples[1].value);
  await tab('json');
  assert.deepEqual(assertHarnessResult(JSON.parse(await evaluate("document.querySelector('.json-view').textContent"))), first);
  const refinement = 'Limit review to synthetic issues. Deny production changes and retain the test evidence.';
  const expected = analyzeRequirement(examples[1].value + '\n\nRefinement 1: ' + refinement);
  await send(refinement);
  await until("document.querySelector('.artifact-header strong')?.textContent === " + JSON.stringify(expected.runId), 'refined plan');
  assert.equal(await evaluate("document.querySelectorAll('.message-assistant').length"), 2);
  assert.ok((await tab('overview')).includes(expected.architecture.kind));
  assert.ok((await tab('requirements')).includes(expected.requirementAnalysis.score + '%'));
  assert.ok((await tab('agents')).includes(expected.subagents[0].role));
  assert.ok((await tab('controls')).includes('Production deployment or deletion'));
  const beforeActions = requests.length;
  await send('/view evidence');
  await until("document.querySelector('.trace-list') && document.querySelector('.action-status').textContent.includes('Selected evidence')", 'navigation tool');
  const trace = await evaluate("[...document.querySelectorAll('.trace-list strong')].map(n => n.textContent)");
  assert.deepEqual(trace, expected.trace.map(event => event.event));
  await send('/deploy production');
  await until("document.querySelector('.action-status').textContent.includes('Action blocked')", 'blocked command');
  const blocked = await evaluate("document.querySelector('.action-status').textContent");
  await tab('json');
  const plan = assertHarnessResult(JSON.parse(await evaluate("document.querySelector('.json-view').textContent")));
  assert.deepEqual(plan, expected);
  assert.equal(requests.length, beforeActions, 'navigation or denied action made a request');
  const runs = requests.filter(r => r.method === 'POST');
  assert.equal(runs.length, mode === 'connected' ? 2 : 0);
  if (mode === 'preview') assert.equal(requests.length, 0, 'preview made a network request');
  for (const request of requests) {
    assert.equal(request.origin, 'http://127.0.0.1:8790');
    assert.ok(['GET /api/copilotkit/info', 'POST /api/copilotkit/agent/harnessArchitect/run',
      'OPTIONS /api/copilotkit/info', 'OPTIONS /api/copilotkit/agent/harnessArchitect/run']
      .includes(request.method + ' ' + request.path), 'unexpected runtime request');
  }
  return { first: first.runId, refined: plan.runId, validated: true, trace,
    planned: plan.subagents.length, navigation: 'evidence', blocked, planUnchanged: true, runs: runs.length };
}

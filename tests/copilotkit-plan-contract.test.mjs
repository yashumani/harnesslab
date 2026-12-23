import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeRequirement, examples } from '../apps/web/engine.js';
import { dispatchViewTool, validatedPlan, VIEWS } from '../apps/copilotkit-web/src/plan-contract.js';

test('only an exact selectHarnessView request can change the active plan tab', () => {
  const selected = [];
  const select = (view) => selected.push(view);
  for (const view of VIEWS) {
    assert.deepEqual(dispatchViewTool('selectHarnessView', { view }, select),
      { selected: view, mutatedHarness: false, externalAction: false });
  }
  for (const [name, args] of [
    ['deployToProduction', { view: 'overview' }],
    ['selectHarnessView', { view: 'controls', deploy: true }],
    ['selectHarnessView', { view: 'production' }],
    ['selectHarnessView', null]
  ]) {
    assert.throws(() => dispatchViewTool(name, args, select), /Action blocked/);
  }
  assert.deepEqual(selected, VIEWS);
});

test('a fabricated result, mismatched requirement, trace or changed permission cannot render', () => {
  const requirement = examples[1].value;
  const plan = analyzeRequirement(requirement);
  const state = {
    status: 'complete', requirement, result: plan,
    provenance: { provider: 'deterministic', model: 'none', networkRequestsToModels: 0, toolsExecuted: 0, externalActions: 0 }
  };
  assert.equal(validatedPlan(state, requirement), plan);
  for (const corrupt of [
    s => { s.result.trace = []; },
    s => { s.result.trace[0].event = 'deployment.succeeded'; },
    s => { s.result.permissions.find(p => p.capability === 'Paid model usage').policy = 'Allow'; },
    s => { s.requirement = examples[0].value; },
    s => { s.result = analyzeRequirement(examples[0].value); },
    s => { s.provenance.toolsExecuted = 1; },
    s => { s.provenance.networkRequestsToModels = 1; },
    s => { s.status = 'failed'; }
  ]) {
    const altered = structuredClone(state);
    corrupt(altered);
    assert.throws(() => validatedPlan(altered, requirement));
  }
});

import { analyzeRequirement } from '../../web/engine.js';
import { assertHarnessResult } from '../../web/result-contract.js';

export const VIEWS = ['overview', 'requirements', 'agents', 'controls', 'evidence', 'json'];

// The caller supplies only the tab setter, never a worker, provider or external tool.
export function dispatchViewTool(name, args, select) {
  if (name !== 'selectHarnessView' || !args || Object.keys(args).length !== 1
      || !Object.hasOwn(args, 'view') || !VIEWS.includes(args.view)) {
    throw new Error('Action blocked. Only /view followed by an available plan tab is allowed.');
  }
  select(args.view);
  return { selected: args.view, mutatedHarness: false, externalAction: false };
}

export function validatedPlan(state, requirement) {
  if (!state?.result) return null;
  const result = assertHarnessResult(state.result);
  // Schema validation alone would allow a changed permission or invented trace.
  if (state.status !== 'complete' || state.requirement !== requirement
      || state.provenance?.provider !== 'deterministic' || state.provenance.model !== 'none'
      || state.provenance.networkRequestsToModels !== 0 || state.provenance.toolsExecuted !== 0
      || state.provenance.externalActions !== 0
      || JSON.stringify(result) !== JSON.stringify(analyzeRequirement(requirement))) {
    throw new Error('The returned plan does not match the local deterministic analysis.');
  }
  return result;
}

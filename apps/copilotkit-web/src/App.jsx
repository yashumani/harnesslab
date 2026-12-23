import React, { useEffect, useMemo, useState } from 'react';
import {
  CopilotChatView,
  useAgent,
  useAgentContext,
  useCopilotKit,
  useFrontendTool
} from '@copilotkit/react-core/v2';
import { z } from 'zod';
import { analyzeRequirement, examples } from '../../web/engine.js';
import { assertHarnessResult } from '../../web/result-contract.js';
import { compileConversationalRequirement, createHarnessLabDeterministicAgent } from './harnesslab-agent.js';
import { dispatchViewTool, validatedPlan, VIEWS } from './plan-contract.js';

const AGENT_ID = 'harnessArchitect';
const DEFAULT_RUNTIME = 'http://127.0.0.1:8790/api/copilotkit';

function normalizeRuntimeUrl(value) {
  const url = new URL(value.trim());
  if (!['localhost', '127.0.0.1'].includes(url.hostname)
      || url.protocol !== 'http:' || url.username || url.password || url.search || url.hash
      || url.pathname.replace(/\/$/, '') !== '/api/copilotkit') {
    throw new Error('Use a local HTTP runtime at 127.0.0.1 or localhost with the /api/copilotkit path.');
  }
  return url.origin + '/api/copilotkit';
}

function icon(name) {
  const icons = {
    spark: '✦',
    architecture: '⌘',
    shield: '◇',
    agents: '◎',
    evidence: '≋',
    code: '</>',
    requirement: '▤',
    connect: '↗',
    back: '←',
    copy: '⧉',
    play: '▶'
  };
  return icons[name] || '•';
}

function Pill({ tone = 'neutral', children }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

function Header({ mode, onChangeRuntime }) {
  return (
    <header className="copilot-header">
      <a className="brand" href="../" aria-label="Back to HarnessLab">
        <span className="brand-mark">H</span>
        <span><strong>HarnessLab Copilot</strong><small>CopilotKit v2 · AG-UI</small></span>
      </a>
      <div className="header-center">
        <span className="header-kicker">Harness planner preview</span>
        <strong>Design a plan. No workers run.</strong>
      </div>
      <div className="header-actions">
        <Pill tone={mode === 'connected' ? 'success' : 'accent'}>
          {mode === 'connected' ? 'Local runtime' : 'Browser preview'}
        </Pill>
        {mode !== 'setup' ? <button type="button" className="icon-action" onClick={onChangeRuntime}>New plan</button> : null}
        <a className="icon-action" href="../">{icon('back')} Builder</a>
      </div>
    </header>
  );
}

function BoundaryStrip() {
  return (
    <div className="boundary-strip" aria-label="Pilot execution boundaries">
      <span>CopilotKit v2</span>
      <span>Plans only</span>
      <span>Deterministic provider</span>
      <span>0 model calls</span>
      <span>0 tools executed on server</span>
      <span>0 external actions</span>
    </div>
  );
}

function RuntimeSetup({ initialUrl, onConnected, onPreview }) {
  const [draft, setDraft] = useState(initialUrl);
  const [status, setStatus] = useState({ tone: 'neutral', message: 'Enter the self-hosted CopilotKit runtime endpoint.' });
  const [checking, setChecking] = useState(false);
  const sample = useMemo(() => assertHarnessResult(analyzeRequirement(examples[0].value)), []);

  useEffect(() => {
    document.body.dataset.copilotkitMode = 'setup';
    globalThis.__HARNESSLAB_COPILOTKIT_AUDIT__ = {
      ready: true,
      mode: 'setup',
      resultReady: false,
      providerKeysInBrowser: false
    };
  }, []);

  async function connect(event) {
    event.preventDefault();
    setChecking(true);
    try {
      const runtimeUrl = normalizeRuntimeUrl(draft);
      const response = await fetch(`${runtimeUrl}/info`, {
        method: 'GET',
        redirect: 'error',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
        cache: 'no-store'
      });
      if (!response.ok) throw new Error(`Runtime info returned HTTP ${response.status}.`);
      const info = await response.json();
      const agent = info.agents?.[AGENT_ID];
      if (agent?.className !== 'HarnessLabDeterministicAgent'
          || agent.capabilities?.tools?.supported !== false || info.telemetryDisabled !== true) {
        throw new Error('Start the local HarnessLab deterministic runtime with telemetry disabled.');
      }
      setStatus({ tone: 'success', message: 'CopilotKit runtime verified. Opening the conversational workspace…' });
      onConnected(runtimeUrl);
    } catch (error) {
      setStatus({
        tone: 'error',
        message: error instanceof Error ? error.message : 'Unable to verify the CopilotKit runtime.'
      });
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="setup-layout" data-copilotkit-root="ready">
      <section className="setup-copy">
        <Pill tone="accent">CopilotKit v2 preview</Pill>
        <h1>Turn a requirement into a <span>harness plan.</span></h1>
        <p>Describe a use case, refine it, then review the proposed architecture, permissions and trace. Use synthetic examples. No model or worker runs.</p>
        <button type="button" className="preview-start" disabled={checking} onClick={onPreview}>Start in this browser</button>
        <p className="preview-detail">Analysis stays in this tab. No account, network request or key is needed after the page loads.</p>
        <form className="runtime-form" onSubmit={connect}>
          <label htmlFor="runtime-url">Optional self-hosted runtime for local testing</label>
          <div className="runtime-input-row">
            <input
              id="runtime-url"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="http://127.0.0.1:8790/api/copilotkit"
              spellCheck="false"
              autoComplete="off"
            />
            <button type="submit" disabled={checking || !draft.trim()}>{checking ? 'Checking…' : 'Connect runtime'}</button>
          </div>
          <div className={`connection-message connection-${status.tone}`} role="status">{status.message}</div>
        </form>
        <div className="local-command">
          <span>Local deterministic runtime</span>
          <code>npm ci --ignore-scripts &amp;&amp; npm run copilotkit:runtime</code>
          <small>Connected mode sends this conversation to your local server. A secured server runtime is required for production use.</small>
        </div>
      </section>

      <section className="preview-card" data-copilotkit-result="preview">
        <div className="preview-head">
          <span><i /> Read-only artifact preview</span>
          <Pill tone="neutral">Runtime disconnected</Pill>
        </div>
        <div className="preview-score-row">
          <div><span>Architecture</span><strong>{sample.architecture.kind}</strong></div>
          <div><span>Evaluation</span><strong>{sample.evaluation.overall}<small>/100</small></strong></div>
          <div><span>Planned specialists</span><strong>{sample.subagents.length}</strong></div>
        </div>
        <h2>{examples[0].label}</h2>
        <p>{examples[0].value}</p>
        <p>{sample.recommendation}</p>
        <div className="preview-flow" aria-label="CopilotKit integration flow">
          {['Conversation', 'AG-UI runtime', 'Requirement intelligence', 'Harness contract', 'Structured UI'].map((item, index) => (
            <React.Fragment key={item}>
              <span>{item}</span>{index < 4 ? <i>→</i> : null}
            </React.Fragment>
          ))}
        </div>
        <div className="preview-note">
          This example shows a plan. The listed specialists and tools have no execution access.
        </div>
      </section>
    </div>
  );
}

function EmptyArtifact({ onSample, ready, running }) {
  return (
    <div className="empty-artifact">
      <span className="empty-glyph">{icon('architecture')}</span>
      <h2>Your validated plan will appear here</h2>
      <p>Send a requirement or choose a sample. You can refine the draft and review its permissions and planning trace.</p>
      <button type="button" onClick={onSample} disabled={!ready || running}>
        {icon('play')} {running ? 'Architecting…' : 'Run sample requirement'}
      </button>
    </div>
  );
}

function ScoreCard({ label, value, detail, tone }) {
  return (
    <article className={`score-card score-${tone}`}>
      <span>{label}</span><strong>{value}</strong><small>{detail}</small>
    </article>
  );
}

function RequirementsView({ result }) {
  const analysis = result.requirementAnalysis;
  if (!analysis) return <p className="empty-copy">This saved result predates requirement intelligence.</p>;
  return (
    <div className="requirements-view">
      <div className="readiness-summary">
        <ScoreCard label="Readiness" value={`${analysis.score}%`} detail={analysis.status} tone="blue" />
        <ScoreCard label="Covered" value={analysis.counts?.covered ?? 0} detail="requirement dimensions" tone="green" />
        <ScoreCard label="Partial" value={analysis.counts?.partial ?? 0} detail="needs refinement" tone="amber" />
        <ScoreCard label="Missing" value={analysis.counts?.missing ?? 0} detail="not supplied" tone="rose" />
      </div>
      <div className="dimension-grid">
        {(analysis.dimensions || []).map((dimension) => (
          <article key={dimension.id} data-status={dimension.status}>
            <div><strong>{dimension.label}</strong><Pill tone={dimension.status === 'covered' ? 'success' : dimension.status === 'partial' ? 'warning' : 'neutral'}>{dimension.status}</Pill></div>
            <p>{dimension.summary}</p>
            {dimension.evidence?.length ? <blockquote>{dimension.evidence[0]}</blockquote> : null}
          </article>
        ))}
      </div>
      {(analysis.contradictions || []).length ? (
        <section className="contradiction-list">
          <h3>Contradictions to resolve</h3>
          {analysis.contradictions.map((item) => <article key={item.id}><strong>{item.statement}</strong><p>{item.question}</p></article>)}
        </section>
      ) : null}
    </div>
  );
}

function OverviewView({ result }) {
  return (
    <div className="overview-view">
      <div className="score-grid">
        <ScoreCard label="Complexity" value={result.scores.complexity} detail="system coordination" tone="blue" />
        <ScoreCard label="Risk" value={result.scores.risk} detail="required controls" tone="rose" />
        <ScoreCard label="Confidence" value={result.scores.confidence} detail="decision confidence" tone="green" />
        <ScoreCard label="Evaluation" value={result.evaluation.overall} detail={result.evaluation.verdict} tone="violet" />
      </div>
      <article className="architecture-card">
        <div><Pill tone="accent">Recommended topology</Pill><Pill tone="success">Validated result</Pill></div>
        <h2>{result.architecture.kind}</h2>
        <p>{result.architecture.reason}</p>
        <blockquote>{result.recommendation}</blockquote>
      </article>
      <div className="protocol-grid">
        {(result.protocols || []).map((protocol) => (
          <article key={protocol.name}>
            <div><strong>{protocol.name}</strong><Pill tone="neutral">{protocol.decision}</Pill></div>
            <p>{protocol.rationale}</p>
          </article>
        ))}
      </div>
      <div className="stage-list">
        {(result.stages || []).map((stage, index) => (
          <article key={stage.name}><span>{String(index + 1).padStart(2, '0')}</span><div><strong>{stage.name}</strong><p>{stage.purpose}</p><small>{stage.mode}</small></div></article>
        ))}
      </div>
    </div>
  );
}

function AgentsView({ result }) {
  if (!result.subagents?.length) return <p className="empty-copy">This use case does not justify temporary specialists.</p>;
  return (
    <div className="agent-grid">
      {result.subagents.map((agent, index) => (
        <article key={agent.id}>
          <header><span>{String(index + 1).padStart(2, '0')}</span><div><small>{agent.id}</small><h3>{agent.role}</h3></div><Pill tone="neutral">planned</Pill></header>
          <p>{agent.objective}</p>
          <dl>
            <div><dt>Context</dt><dd>{agent.context}</dd></div>
            <div><dt>Permissions</dt><dd>{agent.permissions}</dd></div>
            <div><dt>Timeout</dt><dd>{agent.timeoutSeconds}s</dd></div>
            <div><dt>Return artifact</dt><dd>{agent.returnArtifact}</dd></div>
          </dl>
          <footer><span>{agent.tools?.length ? agent.tools.join(', ') : 'No tools'}</span><strong>{agent.childSpawning ? 'Child spawning allowed' : 'No child agents'}</strong></footer>
        </article>
      ))}
    </div>
  );
}

function ControlsView({ result }) {
  return (
    <div className="controls-view">
      <div className="permission-table" role="table" aria-label="Proposed permission policy">
        <div className="permission-row permission-head" role="row"><span>Proposed capability</span><span>Policy</span><span>Enforcement</span></div>
        {(result.permissions || []).map((permission) => (
          <div className="permission-row" role="row" key={permission.capability}>
            <strong>{permission.capability}</strong><span>{permission.policy}</span><small>{permission.enforcement}</small>
          </div>
        ))}
      </div>
      <section className="constraint-list">
        <h3>Safety and operating constraints</h3>
        {(result.constraints || []).map((constraint) => <p key={constraint}><span>✓</span>{constraint}</p>)}
      </section>
    </div>
  );
}

function EvidenceView({ result }) {
  return (
    <div className="evidence-view">
      <section>
        <h3>Plan artifacts</h3>
        <div className="artifact-grid">
          {(result.artifacts || []).map((artifact) => (
            <article key={artifact.id}><span>{artifact.type}</span><strong>{artifact.id}</strong><small>{artifact.status} · {artifact.retained ? 'retained' : 'transient'}</small></article>
          ))}
        </div>
      </section>
      <section>
        <h3>Planning trace</h3>
        <div className="trace-list">
          {(result.trace || []).map((event) => (
            <article key={`${event.sequence}-${event.event}`}><span>{event.sequence}</span><div><strong>{event.event}</strong><p>{event.detail}</p></div><small>{event.offset} · {event.status}</small></article>
          ))}
        </div>
      </section>
    </div>
  );
}

function ArtifactPanel({ result, activeView, setActiveView }) {
  const [copied, setCopied] = useState(false);

  async function copyJson() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(result, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="artifact-panel" data-copilotkit-result="ready">
      <header className="artifact-header">
        <div><span>Validated harness plan</span><strong>{result.runId}</strong></div>
        <div><button type="button" onClick={copyJson}>{icon('copy')} {copied ? 'Copied' : 'Copy JSON'}</button></div>
      </header>
      <nav className="artifact-tabs" aria-label="Harness artifact views">
        {VIEWS.map((view) => <button type="button" key={view} aria-pressed={activeView === view} className={activeView === view ? 'active' : ''} onClick={() => setActiveView(view)}>{view}</button>)}
      </nav>
      <div className="artifact-body">
        {activeView === 'overview' ? <OverviewView result={result} /> : null}
        {activeView === 'requirements' ? <RequirementsView result={result} /> : null}
        {activeView === 'agents' ? <AgentsView result={result} /> : null}
        {activeView === 'controls' ? <ControlsView result={result} /> : null}
        {activeView === 'evidence' ? <EvidenceView result={result} /> : null}
        {activeView === 'json' ? <pre className="json-view"><code>{JSON.stringify(result, null, 2)}</code></pre> : null}
      </div>
      <footer className="artifact-footer">
        <span>Validated against the HarnessLab result contract</span>
        <span>0 workers run · 0 external actions</span>
      </footer>
    </section>
  );
}

function ConnectedWorkspace({ onChangeRuntime }) {
  // Subscribe to the registered runtime agent. The SDK creates a fresh thread per provider.
  const { agent, isReady } = useAgent({ agentId: AGENT_ID });
  const { copilotkit } = useCopilotKit();
  const [view, setView] = useState('overview');
  useAgentContext({
    description: 'Read-only plan view and preview limits',
    value: useMemo(() => ({
      view, toolsAllowed: false, childAgentsAllowed: false, externalActionsAllowed: false
    }), [view])
  });
  useFrontendTool({
    name: 'selectHarnessView',
    description: 'Select one read-only plan tab in the browser.',
    parameters: z.strictObject({ view: z.enum(VIEWS) }),
    handler: async (args) => dispatchViewTool('selectHarnessView', args, setView)
  });
  return <Workspace mode="connected" agent={agent} ready={isReady} run={() => copilotkit.runAgent({ agent })}
    view={view} setView={setView} onChangeRuntime={onChangeRuntime} />;
}

function BrowserPreview({ onChangeRuntime }) {
  const [agent] = useState(() => createHarnessLabDeterministicAgent({ browserPreview: true }));
  const [view, setView] = useState('overview');
  return <Workspace mode="preview" agent={agent} ready run={() => agent.runAgent()}
    view={view} setView={setView} onChangeRuntime={onChangeRuntime} />;
}

function NoAttachmentButton() { return null; }

// Use the same text-only CopilotKit view for local AG-UI and the optional server.
// Never interpret generated Markdown as an instruction, action or remote embed.
function Conversation({ messages }) {
  return <div className="conversation" role="log" aria-label="Requirement conversation">
    {messages.filter(({ role }) => role === 'assistant' || role === 'user').map(({ id, role, content }) => (
      <article key={id} className={'message message-' + role}>
        <strong>{role === 'user' ? 'You' : 'HarnessLab'}</strong>
        <p>{typeof content === 'string' ? content : ''}</p>
      </article>
    ))}
  </div>;
}

function Workspace({ mode, agent, ready, run, view, setView, onChangeRuntime }) {
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState(null);
  const [messages, setMessages] = useState([]);
  const busy = running || !ready;
  const select = (tab) => dispatchViewTool('selectHarnessView', { view: tab }, setView);

  async function submit(text) {
    const value = text.trim();
    if (busy || !value || agent.isRunning) return;
    setNotice('');
    try {
      if (value.startsWith('/')) {
        const [command, ...args] = value.split(/\s+/);
        if (command === '/view' && !result) throw new Error('Generate a plan before selecting a tab.');
        const action = dispatchViewTool(command === '/view' ? 'selectHarnessView' : command,
          { view: args.join(' ') }, setView);
        setNotice('Selected ' + action.selected + '. No plan changes.');
        return;
      }
      const user = { id: crypto.randomUUID(), role: 'user', content: value };
      const requirement = compileConversationalRequirement([...agent.messages, user]);
      setRunning(true);
      setResult(null);
      agent.addMessage(user);
      setMessages(previous => [...previous, user]);
      await run();
      const plan = validatedPlan(agent.state, requirement);
      if (!plan && agent.state?.status !== 'needs_requirement') throw new Error('No validated plan was returned.');
      // Publish the reply only after the snapshot has passed the browser's validation gate.
      const reply = agent.messages.at(-1);
      if (reply?.role !== 'assistant') throw new Error('Missing planning response.');
      setMessages(previous => [...previous, { id: reply.id, role: reply.role, content: reply.content }]);
      setResult(plan);
      setView('overview');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to validate this plan.');
    } finally {
      setRunning(false);
    }
  }

  useEffect(() => {
    document.body.dataset.copilotkitMode = mode;
    globalThis.__HARNESSLAB_COPILOTKIT_AUDIT__ = {
      ready: true, mode, agentReady: ready, running,
      resultReady: Boolean(result), runId: result?.runId || null,
      architecture: result?.architecture.kind || null, providerKeysInBrowser: false
    };
  }, [mode, ready, running, result]);

  return (
    <div className="copilot-shell" data-copilotkit-root="ready">
      <Header mode={mode} onChangeRuntime={onChangeRuntime} />
      <BoundaryStrip />
      <main className="workspace-grid">
        <section className="chat-panel">
          <div className="panel-title">
            <div><span>{mode === 'preview' ? 'Browser preview · no network' : 'Local runtime · AG-UI'}</span>
              <h1>Describe your use case</h1></div>
            <Pill tone={busy ? 'warning' : 'success'}>{running ? 'Planning' : ready ? 'Ready' : 'Connecting'}</Pill>
          </div>
          <div className="starter-actions">
            {examples.map(({ label, value }) => <button type="button" key={label}
              disabled={busy} onClick={() => submit(value)}>{label}</button>)}
          </div>
          <div className="chat-frame dark">
            <CopilotChatView input={{ addMenuButton: NoAttachmentButton,
              textArea: { disabled: busy, placeholder: 'Describe or refine the plan', 'aria-label': 'Requirement or command' } }}
              messages={messages} isRunning={running} messageView={Conversation}
              onSubmitMessage={submit} welcomeScreen={false} />
          </div>
          <div className="chat-boundary-note">
            <div className="action-status" role="status">{notice}</div>
            Up to four messages and 1,600 characters per plan. Use /view evidence to switch tabs.
            Only planning and tab selection are available. Proposed agents never run.
          </div>
        </section>
        {result ? <ArtifactPanel result={result} activeView={view} setActiveView={select} /> : (
          <section className="artifact-panel" data-copilotkit-result="waiting">
            <EmptyArtifact onSample={() => submit(examples[1].value)} ready={ready} running={running} />
          </section>
        )}
      </main>
    </div>
  );
}

export function App({ CopilotProvider }) {
  const [mode, setMode] = useState('setup');
  const [runtimeUrl, setRuntimeUrl] = useState(DEFAULT_RUNTIME);
  const [providerError, setProviderError] = useState('');
  function changeRuntime() {
    setMode('setup');
    setProviderError('');
  }
  if (mode === 'setup') return (
    <div className="copilot-shell">
      <Header mode="setup" />
      <BoundaryStrip />
      <main className="setup-main">
        <RuntimeSetup initialUrl={runtimeUrl} onPreview={() => setMode('preview')}
          onConnected={(url) => { setRuntimeUrl(url); setMode('connected'); }} />
      </main>
    </div>
  );
  if (mode === 'preview') return <BrowserPreview onChangeRuntime={changeRuntime} />;
  return (
    <CopilotProvider runtimeUrl={runtimeUrl} showDevConsole={false} credentials="omit"
      onError={() => setProviderError('Local runtime unavailable. Check the server and start a new plan.')}>
      {providerError ? <div className="provider-error" role="alert">{providerError}</div> : null}
      <ConnectedWorkspace onChangeRuntime={changeRuntime} />
    </CopilotProvider>
  );
}

# HarnessLab CopilotKit preview

CopilotKit v2 is the **interactive copilot layer**. HarnessLab remains authoritative for the plan, permissions, trace, evidence and validation. This companion route leaves the root planner, saved projects and separate bounded Architecture Critic intact.

## Try the candidate locally

Use Node 22.12 or newer and Python 3. The optional build needs the packages in the lockfile.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run check
npm run test:copilotkit
npm run smoke:copilotkit
npm run build:copilot
npm run stage:pages
python3 -m http.server 4180 --bind 127.0.0.1 --directory dist/pages
```

1. Open <http://127.0.0.1:4180/> and choose **HarnessLab Copilot**. The setup page shows an example until you select a mode.
2. Choose **Start in this browser**. The loaded page works offline. Select **Safe software delivery** or enter a synthetic requirement.
3. Add a refinement such as “Require a second reviewer and keep all source data read-only.” Review the readiness score, planned specialists, proposed controls and trace.
4. Enter `/view evidence` to select that tab. Try `/deploy production` and verify the refusal. The JSON stays unchanged. **New plan** discards the displayed conversation and returns to setup.
5. To test the server path, start `npm run copilotkit:runtime` in another terminal and choose **Connect runtime** at the default loopback address. Repeat the same conversation. Only use synthetic data.

## How planning works

Both modes use the CopilotKit v2 `CopilotChatView` composer with a plain-text message view and the same AG-UI agent. The browser preview runs the deterministic agent directly in memory. It needs no server, external network request after load, account or credential. It does not use `agents__unsafe_dev_only` or `selfManagedAgents`.

Connected mode uses `CopilotKitProvider`, `useAgent` and the supported self-hosted runtime adapter. It sends the conversation to the selected local server only after an explicit connection. The SDK creates a fresh thread for each workspace. A shared hard-coded thread ID would violate the pinned SDK's hook contract. The runtime keeps thread state in memory until shutdown. Starting another plan does not erase the server process's memory.

The agent combines at most four user turns into 1,600 characters, including refinement labels. It rejects excess input before analysis so that a prohibition cannot silently disappear. It runs `analyzeRequirement()` and `assertHarnessResult()`, then emits an AG-UI state snapshot and assistant text. The browser validates the snapshot against the local deterministic result for this exact conversation before showing or copying the plan. Changed permissions, missing trace entries and nonzero execution counts fail closed. The preview does not save projects.

The only frontend tool, `selectHarnessView`, accepts exactly one known tab name. It can change a tab and has no authority to mutate a plan or invoke a server tool. The trace describes planning. Proposed specialists, approved sources, tool permissions and worker artifacts are design output. No specialist, external tool, model, child agent or production action runs in this flow. The Architecture Critic remains a separate explicit action in the builder.

## Runtime and hosting boundaries

- The optional runtime listens at `http://127.0.0.1:8790/api/copilotkit` by default. The browser accepts a local HTTP endpoint on `127.0.0.1` or `localhost` only, with no embedded credentials, query or fragment. URL parameters cannot auto-connect or auto-run a sample.
- Express handles exact-origin checks and preflight. The SDK's duplicate wildcard CORS middleware is disabled. The server exposes health, agent discovery and the architect run route. Although the SDK advertises thread inspection metadata, Express rejects those endpoints and unsupported actions. Runtime telemetry is disabled before the SDK loads.
- Pages serves static assets only. `stage:pages` copies the web directory into `dist/pages` and serves the planner's pinned React, ReactDOM and HTM scripts with their licenses from the same origin. This removes the browser CDN dependency for the staged site. The original no-build checkout still uses its pinned CDN URLs. The launcher stays hidden when the optional route is absent.
- Production deployment would require a secured server runtime and a separate review. Rate-limit and authenticate it, isolate thread storage, set an HTTP framing policy and review allowed origins before any public runtime hosting. Chromium ignores a meta-only `frame-ancestors` directive. The pilot has no production authentication or durable thread service.

## Regression checks and rollback

The foundation job runs the locked install, application checks, runtime tests, direct AG-UI smoke, build and staged Chromium audits. It checks setup, offline preview and loopback mode at 1440×1000, 1024×900 and 390×844. The preview test switches Chromium offline after page load. Both interactive tests refine a sample, compare JSON with the engine, inspect all six views and reject a deployment command without a request. The planner audit uses 1440×1100, 1024×900 and 390×844.

To roll back the review candidate, keep the existing preview on main and stop the local test servers. The candidate changes no saved-project schema. The standalone planner still runs with `npm run serve -- --bind 127.0.0.1` from a clean checkout.

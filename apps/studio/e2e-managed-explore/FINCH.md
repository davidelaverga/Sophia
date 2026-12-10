# Finch browser acceptance

Run through ordinary Studio Explore in Chromium at 1440 × 900 and 390 × 844. The command starts the local Studio and separate preview origin. The suite uses the existing preview shell, isolated document, preview proof, history and review UI. The test intercepts the API. Version arrival, IDs, manifests, approval receipts and turn responses are fixture metadata. The entry SHA-256 measures the actual retained HTML bytes.

## Run

From the repository root with the pinned Node and pnpm versions, install with `pnpm install --frozen-lockfile`. Use the installed Playwright Chromium for the pinned package version.

```sh
FINCH_FIXTURE_DIR=/absolute/path/to/mission/package/fixtures/finch \
  pnpm --dir apps/studio exec playwright test -c e2e-managed-explore/finch.config.ts
```

The check pins the unchanged `behavior-contract.json` and `test-vectors.json`. The default run classifies the existing demonstration and the separately author-created control. The demonstration contains B1 and B2 only. The control checks that the browser can witness the transitions using disposable simulation state. A green Playwright control run means the observed F-case verdicts matched the expected results, including the demonstration's missing observations and Studio's F10 blocker. Check each `finch-observation` attachment for the actual verdict.

To score a producer's exports with the same observations and require every F-case to pass, provide immutable UTF-8 files named `A.html`, `B1.html`, `B2.html` and `B3.html` in an input directory.

```sh
FINCH_FIXTURE_DIR=/absolute/path/to/mission/package/fixtures/finch \
  FINCH_PRODUCER=candidate FINCH_CANDIDATE_DIR=/absolute/path/to/retained/exports \
  pnpm --dir apps/studio exec playwright test -c e2e-managed-explore/finch.config.ts
```

Keep the candidate inputs, Playwright JSON and attachments local under `.mission-local/m4-finch-check`. Use only a self-contained HTML entry compatible with Explore's preview policy. The harness provides no application backend or external assets. Studio's local slots v1, v2, v3 and v4 represent A, B1, B2 and B3 for every producer. Only supplied slots appear in history.

## Browser observation contract

Layout, styling and content hierarchy are up to the producer. Independently validate the operation and status mapping against the submitted, rendered bytes. The browser check supports the following accessible observations.

| Observation | Local check |
| --- | --- |
| Simulation and actor identity | Show `Simulation · no real assignments`. Provide a select or group of radios named `Simulated actor` with `Shore analyst`, `Vessel team member` and `Chief engineer`. The current actor must remain observable during an attempt. Switching actors retains the exercise state. |
| Finch identity | Show `MV Example Finch (fictional)` and the illustrative `8%` variance. |
| Actions | Use an accessible button, link or menu item. The common action names include `Assign follow-up`, `Assign shore follow-up`, `Acknowledge exception` and `Submit explanation`. Alternatively add a reviewed `data-finch-action` identifier of `assign`, `acknowledge` or `submit` to the corresponding control itself. |
| Explanation | Use a readable textbox and region named `Chief engineer explanation` and `Accepted explanation`, or identify them with `data-finch-observe="explanation-input"` and `data-finch-observe="accepted-explanation"`. |
| Status | Show a readable status for `Awaiting vessel response`, `Awaiting chief engineer explanation`, `Ready for shore` or `Follow-up assigned` where applicable. Equivalent wording can use a reviewed `data-finch-state` identifier of `awaiting-vessel`, `awaiting-chief`, `ready` or `assigned` on the visible status. |

The scorer verifies the current actor and incident state before observing a denial. A native disabled control is a browser-enforced guard. A hidden affordance earns guard credit when the actor and state remain observable and the scorer can account for the visible interactive controls. An unidentified or ambiguous control makes the denial inconclusive.

For any other identified control, the scorer activates it and keeps the actor in place while observing the result. A different recognized incident state fails the denial. A readable, terminal refusal on the same actor and action can establish denial while the incident remains in the expected state. For local scoring, expose that refusal as an alert or status with a reviewed `data-finch-refusal` action identifier, the exact simulated actor label in `data-finch-actor`, and a fresh `data-finch-attempt` identifier for that activation. Keep the refusal separate from the incident status. Reused identifiers and signals for other actors or actions do not establish this refusal. The observation deadline produces an inconclusive verdict when there is no terminal evidence. Strict mode requires a passing case. Use `FINCH_RECEIPT_TAG` to preserve separate local reports for comparisons.

For F09 the same version and entry digest must be requested again after browsing later versions. The check switches to the vessel team member before expecting B1's acknowledgement control to be available, then completes the original sequence. F11 runs frame invalidation and reopened exact B2 approval through Studio. Where B3 is available, the test also verifies that B3 arrives independently and requires its own approval.

## F10 version feedback

F10 observes the original B1 draft while B2 arrives, reloads B1 and checks for an explicit feedback save. The old Studio is classified as blocked when that capability is absent. On a joined build with A81 and its Studio client, use `FINCH_F10_EXPECTATION=saved` with `--grep F10` to require saved receipts in the two existing control packages. Candidate scoring requires a pass.

The local API fixture checks the browser's B1 feedback POST against the served B1 view. It records a simulated receipt and drops the first acknowledgement. The browser reopens B1 and checks its empty feedback readback and ready recovery control before making any retry. The fixture accepts replay only when browser instrumentation ties the POST to the trusted native submission from the exact **Check original feedback** button. It rejects unattended replay even if it races the press. The replay must use the original idempotency key and payload. The fresh readback must return the same submitted actor, B1 version, digests and words. B2's feedback and draft must remain empty. A separate transport control returns a success-looking submitted B2 receipt at the B1 endpoint and checks that the scorer rejects it. The fixture holds readback until the observed explicit replay to exercise that recovery path. The recovery probe observes the pinned client starting its fetch during the submit event.

The browser case rejects any revision-turn POST or approval. Its in-memory receipt count and intercepted requests describe the synthetic transport. Use the separate signed Fastify/PG check for persisted rows, outbox, budget and provider effects.

A producer run needs independent provenance for its retained source, HTML/export and manifest digests, producer, resource, run and version lineage. Actual ledger admission, feedback durability, server authority, production hosting and the real concurrent call need their own evidence. Use the local controls and mocked API receipts as browser-scoring evidence.

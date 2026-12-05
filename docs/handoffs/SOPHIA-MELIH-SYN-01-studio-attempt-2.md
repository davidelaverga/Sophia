# SOPHIA-MELIH-SYN-01 · Studio Work journey · attempt 2

- Starting SHA `c649b290c22ac255601853763a8417e315f46c66` in the detached Studio worktree. Origin
  `https://github.com/davidelaverga/Sophia.git`.
- Human owner Davide Laverga. Studio implementation is limited to `apps/studio` and this handoff. The coordinator owns
  integration with the API lane and the independent review and acceptance receipts.
- A70 uses the generated contracts from API commit `5e0a0ef4e36da9e6ef22447e0c27f9eeef176449`. The local cherry-pick is
  `61693dc9226307de4265de91c0dc3fd84880e6ee`. Keep the API lane's original contract lineage when integrating.
- The chat handback carries the exact Studio-only commits and tree.

## Visible Work journey

Build with `VITE_SOPHIA_CONVERSATIONS=1`, `VITE_SOPHIA_CONVERSATION_INPUT_ADDRESSING=1`, and
`VITE_SOPHIA_SOURCE_BOUND_WORK=1` against the local A70 API. A project writer reads the selected report version in
Knowledge, selects text in a paragraph, list item, table cell, or code block, and chooses **Ask in Work**. The selection
belongs to the rendered version, so switching versions requires a fresh selection. The first sheet confirms the exact whole
words A70 can locate, up to 60, and asks for an **Existing Work conversation**. **Continue to Work** opens that named
thread with a separate **Ask about this passage** composer. The sheet labels its audience before **Send question**.
Existing ordinary conversation draft text is kept independently.

The addressed request holds the question and coordinates. An input receipt alone does not establish an answer. The
thread distinguishes pending and running work from a saved reply, and tells the reader about source changes,
unavailability, denial and retryable failures. A response lost during Send can be checked with the same request and
idempotency key in the open sheet or through the normal conversation's **Send** recovery after reload. The
local held-write restore refuses a malformed passage rather than recovering it as a legacy record-only send.

A stored Sophia reply exposes **Knowledge passage** and **GitHub fixture** links. The first reopens the exact version
and locator. **GitHub fixture** opens a source sheet using a fresh authenticated GET for that saved answer. It checks
the returned receipt against the stored coordinates and displays the bounded excerpt with the canonical permalink
as text. Closing discards the excerpt. A fresh access refusal discards any visible source material and refreshes the
conversation list and transcript from the API. No Work request goes through Room Chat.

## Author check and seed requirements

Run the following against the ordinary loopback Studio build connected to its real local API and disposable
PostgreSQL database, using the API lane's synthetic seed. The test expects the normal **Synthetic report delivery**
thread, its editor identity, a published two-day v1 report and the normal fixture range 2–5. It blocks all nonlocal
requests and verifies that repeated GitHub fixture clicks read the authenticated local API. It drops a single browser
response after the real API accepts it to exercise reload recovery. With the optional control environment, it publishes
v2, tests the switch from the active v1 selection, and makes and restores an actual disposable repo restriction. Use a
fresh served session for the complete run. The deny test holds the rereads to verify immediate removal before their
responses. The suite uses a local deterministic source and answerer.

```sh
SOPHIA_KNOWLEDGE_WORK_ORIGIN=http://127.0.0.1:<studio-port> \
SOPHIA_KNOWLEDGE_WORK_IDENTITY='Synthetic Member' \
SOPHIA_KNOWLEDGE_WORK_PROJECT=<project-id> \
SOPHIA_KNOWLEDGE_WORK_CONVERSATION=<conversation-id> \
SOPHIA_KNOWLEDGE_WORK_TITLE='Synthetic report delivery' \
SOPHIA_KNOWLEDGE_WORK_ARTIFACT=<artifact-id> \
SOPHIA_KNOWLEDGE_WORK_V1=<first-version-id> \
SOPHIA_KNOWLEDGE_WORK_PASSAGE='A Studio request becomes a rendered report in two days.' \
SOPHIA_KNOWLEDGE_WORK_V2=<second-version-id> \
SOPHIA_KNOWLEDGE_WORK_CONTROL=<absolute-path-to-apps/api/scripts/synthetic-work-control.ts> \
SOPHIA_KNOWLEDGE_WORK_SESSION=<private-synthetic-session-json> \
pnpm --filter @sophia/studio test:browser --config=playwright.knowledge-work.config.ts
```

Unit checks for the held request, transcript, and passage helpers passed 187 tests. Existing Knowledge fixture
checks passed 2/2. Existing Room passage, passage link, and Ask instead checks passed 28/28. The chat handback carries
the current normal-app and exact-head gate results. Independent P1–P6 acceptance belongs to the tester on the
integrated head. P7, production audio, PR, push, deployment, external services and outreach remain out of scope.

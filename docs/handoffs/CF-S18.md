# CF-S18 local Finch authoring supervisor

The local signed stock API uses the CF-P18 `finch-pilot-v1` profile and one fictional Work actor, project and open conversation. The worker, installed runtime, native admission and result routes, and private viewer keep their existing contracts. The supervisor uses the native attempt authority and synthetic grant and reservation records on a disposable PG16.16 database. It shares bridge-generation binding with the private Finch router. This run uses the fixture sender and native uncertain accounting. The funded sender and payer path remain separate.

## Run the signed integration

Use the repository's recorded `.artifacts` and cached dependencies. Use Node 24.21.0, pnpm 11.7.0 and set `SOPHIA_DISPOSABLE_DATABASE_URL` to an already-running disposable TCP PG16.16 cluster at literal `127.0.0.1` with an explicit port. Use the local cached pinned pnpm bin directory first on PATH.

```sh
pnpm toolchain:check
pnpm --filter @sophia/dsh-bundle run build
SOPHIA_TEST_SIGNED_FINCH_PILOT=1 SOPHIA_TEST_LOCAL_FINCH_SUPERVISOR=1 \
  node --test --test-timeout=240000 tests/integration/native-finch-result.test.mjs
```

This suite starts the actual signed stock API and uses the ordinary worker. It opens Work and admits both authoring phases through signed HTTP. A test control relay withholds the first publication acknowledgement and triggers Stop before an attempted publication. The actual native publisher owns exact-body replay. Omit both selectors to run the existing legacy suite.

## Launch from the independent app fixture

Start the signed stock API and its separate viewer using the [CF-P18 fixture recipe](CF-P18.md). Prepare a fresh installed dsh home and a fresh project runtime registration. Start the scripted model with `startPrivateMockLlm()` from `tests/support/mock-llm.mjs`, and pass the returned object as `sender`. Its private receiver has a separate capability kept in the fixture process. The child receives only its own two capabilities for the supervisor.

```js
const authoring = await prepareSupervisedLocalFinchAuthoring({
  mode: 'local-deterministic-v1',
  layout, apiUrl, databaseUrl: db.ownerUrl, sender,
  runtimeId, projectId, actorId, conversationId,
  authorization: 'Bearer ' + signedFixtureActorToken,
  expiresAt: Date.now() + 300_000,
})
const runtime = await authoring.launch(runtimeToken)
await runtime.waitReady()
```

Import `prepareSupervisedLocalFinchAuthoring` from `tests/support/local-finch-authoring.mjs`. Use `authoring.closure` and the measured phase policies in `authoring.phases.b1` and `.b2` to issue the same disposable fixture grants and exact releases used in the integration suite. The receiver accepts a fresh registration on a fixture database named `sophia_t_<12 hex>` and confirms the signed subject, project and Work conversation with the stock API. The only optional endpoint override, `bridgeUrl`, is an explicit TCP loopback runtime relay for the integration fault controls. The supervisor's signed scope and database authority reads remain independent of it. Omit the mode or use `off` for disabled startup.

Capture `authoring.evidence()` after `waitReady()`. It records the child PID, recorded bundle and loaded closure identities, the independently compared role pins, and the accepted hello/ready status. `authoring.calls()` correlates phase, grant, delivered command, authority epoch and reservation. `authoring.snapshot()` is append-only. Each successful model call emits `dispatch`, `response`, and `settled_uncertain` with the same project, runtime, attempt, phase, reservation and ordinal. With the fixture's two B1 and four B2 requests this gives two and four of each event respectively. B3 mapped save runs without model calls.

Call `await runtime.stop()` while the signed API is still listening, and close the sender during fixture cleanup. Also register `authoring.stop()` immediately after preparing the supervisor, so a failed grant setup cleans up the listener. Subsequent `evidence()` shows child exit, listener closure, and whether the native API accepted the not-ready lease report. Drop the disposable database and private home using the fixture's teardown. If a disconnection interrupts native settlement, the durable reservation remains for recovery.

The measured closure and accepted command/reservation checks qualify this local fixture path. The launcher uses pinned bytes, a private home, application-level bearer authentication and literal loopback listeners. It does not impose kernel filesystem or egress isolation against hostile native code or attest a hosted generation.

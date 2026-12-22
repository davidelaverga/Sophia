# CF-P18 local signed Prototype authoring

Davide authorized attempt 2 on `private/creator-prototype-dec18-local` from `6efb5198b502847fdc15cee4c568b7e6b01f4546`. The coordinator owns staging, the candidate commit and independent qualification.

## Run the author suite

Use Node 24.21.0, pnpm 11.7.0, the cached recorded runtime and bundle under `.artifacts`, and a fresh TCP loopback PostgreSQL 16.16 cluster. The test makes and drops its own database and database logins on that cluster. Configure `SOPHIA_DISPOSABLE_DATABASE_URL` using the cluster's temporary fixture login. Use literal `127.0.0.1` and an explicit port. The authority suite must use the recorded database catalog.

```sh
pnpm toolchain:check
pnpm --filter @sophia/dsh-bundle run build
SOPHIA_TEST_SIGNED_FINCH_PILOT=1 node --test --test-timeout=240000 tests/integration/native-finch-result.test.mjs
```

This suite starts the stock API as its own process. It opens fictional Work with a signed request before activating the pilot. Each admitted attempt comes from the signed product route. A normal worker dispatches it to the pinned dsh subprocess, whose real native tools read released inputs and submit the authored entry. Its model endpoint is the deterministic, loopback-only fake provider. It issues actual signed private preview permits and runs the guarded content handler against the restricted database login. Browser acceptance uses the same launcher and API contract with its own Studio and viewer.

## Connect the app fixture

1. Start `node apps/api/src/server.ts` with `NODE_ENV=test`, `HOST=127.0.0.1`, the disposable restricted `SOPHIA_API_DATABASE_URL`, local JWT issuer and fixture secret or local JWKS, and the local Studio origin. Set `SOPHIA_CONVERSATIONS=on` and `SOPHIA_CONVERSATION_INPUT_ADDRESSING=on`. The preview origin is HTTPS with a distinct loopback hostname. Leave `SOPHIA_CREATIVE_FLOW_LIVE_PROTOTYPE` off.
2. Open one enabled fictional Work conversation, bind all three `SOPHIA_CREATIVE_FLOW_PILOT_*_ID` settings to the exact signed subject, project and conversation, and set `SOPHIA_LOCAL_CREATIVE_FLOW=finch-pilot-v1`. Restart the stock API with those settings. Run the existing private preview listener on its distinct origin for browser readback. Its transport must match the API and Studio.
3. Create a fresh private dsh home with `homeLayout` and the existing offline `installProfile`, after `assertRecordedArtifacts`. Register the fictional project's runtime using the standard fixture. Call `prepareLocalFinchAuthoring({ layout, bridgeUrl, modelUrl })` from `tests/support/local-finch-authoring.mjs`, passing the literal loopback API URL and the URL from `startMockLlm`. Use the measured closure and route/tool digests in the exact fictional grants and source releases. Call `launch(runtimeToken)` and wait for the real runtime readiness receipt. The suite shows grant and source-release setup for both routes. A separate disposable worker consumes the existing outbox. Call the runtime's `stop()` during cleanup.

The subprocess uses an isolated working directory and home, the pinned runtime and overlay, and a fresh project runtime capability. It receives no database login, JWT secret, ambient credentials or real provider route. Those process and tool restrictions support the trusted local fixture. Kernel-level egress enforcement and hostile-code isolation require separate qualification. The existing grant and lease checks remain authoritative, including the runtime heartbeat's normal freshness window after an unexpected disconnect. The hosted startup guard, hosted overlay, paid sender and database migrations are outside this change.

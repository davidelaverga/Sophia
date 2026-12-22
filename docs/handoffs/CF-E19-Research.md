# CF-E19 private Research operator

The local Research entry starts the recorded dsh runtime and installs a single Research bridge. It verifies the recorded runtime tree and installed profile/archive. Executor measurement v2 covers the selected runtime, profile inputs, launcher, Research implementation, private Responses guard and factory, and operator bootstrap bytes. Re-measure and separately authorize the v2 digest for the exact executor. The separately qualified Research executor, grant, tariff and funding ledger still authorize the operation in PostgreSQL. Measuring an installation grants no authority.

The stock worker continues its normal outbox delivery path. It imports no private sender bootstrap, connector or vault. The operator's private bridge accepts an authenticated, loopback signed API binding and one admitted attempt. It refuses recovered bindings and other attempts. It forwards only the native lifecycle calls and the model-only Research tools. Ordinary web and rendering routes are closed.

Each model turn requires a new committed 0204 claim at its own reservation. The gateway checks the exact task, attempt, executor, payer, quote and policy. A later turn also requires the predecessor's metered settlement to be visible to the scoped API reader. After the committed claim and live authorization check, the measured adapter creates a fresh one-shot Responses request bound to the exact bytes and earliest applicable expiry. Stop, the fixed deadline, a closed grant or an unconfirmed turn fences later sends. The existing PostgreSQL cap counts reservations and uncertain exposure alongside settled spend.

## Local launch contract

Use an operator-owned private layout containing the offline installed profile and exact recorded artifact. The trusted absolute bootstrap module exports `openPrivateResearchRuntime(launch, stop)`. It returns the signed loopback API binding, the advertised Research policy, `operation()`, `openSender()` and `close()`. The operator supplies `operation()` from the exact signed admission receipt before delivery. It is empty until that receipt exists, then supplies `{ attemptId, taskId, maxCalls }` for one operation. `openSender()` supplies the two scoped database connectors, enrolled lease and policy, private vault, and explicit `promotionalCutoff` of January 9, 2027 at 23:00 UTC or earlier. The measured adapter owns the transport. The process receives no ambient provider credential.

```sh
node apps/worker/src/creative-flow-research-run.ts --measure "$ROOT" "$BOOTSTRAP"
node apps/worker/src/creative-flow-research-run.ts "$ROOT" "$BOOTSTRAP" "$EXPIRY" "$EXECUTOR_DIGEST"
```

The expiry is an operator-issued timestamp within fifteen minutes. The command keeps result status unresolved until the caller reads the signed task. Process cleanup or a lost acknowledgement supplies no authority to retry a send. For a qualified publication, read the exact task, result source ID and SHA-256 through the signed API.

With the recorded artifacts installed, use a fresh disposable loopback PG16.16 cluster and its fixture-only `SOPHIA_DISPOSABLE_DATABASE_URL`. Run the two files serially because schema installation and teardown use shared fixture role names.

```sh
node --test --test-concurrency=1 --test-timeout=240000 \
  apps/worker/src/creative-flow-research-installed.db.test.mjs \
  apps/worker/src/creative-flow-research-sender.db.test.ts
```

The tests use a deterministic Responses adapter at the external provider boundary. The installed bridge reads the signed task and its reviewed sources, writes a draft, and publishes it. The API reloads the report and cited passage with exact byte hashes. Replaying the original idempotency key retains that version without a second delivery or model call.

The local process is measured with application-level model-only and loopback route checks. It does not qualify hosted ingress, OS-enforced egress or filesystem isolation, provider-backed grant-only billing, vault installation, managed database grants or production deployment.

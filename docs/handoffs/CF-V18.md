# CF-V18 local Finch verifier

Use a private, disposable PostgreSQL 16.16 cluster at literal `127.0.0.1`, the existing signed `finch-pilot-v1` API, the installed recorded runtime, and the deterministic private mock sender. Keep Node 24.21.0 and the cached pnpm 11.7.0 binary first on PATH. The application migrations and hosted entry points retain their existing contracts.

## App fixture launch

After creating the fictional Work scope and fresh runtime registration, provision the verifier from the fixture owner process. Give the supervisor only the returned credential.

```js
import { provisionLocalFinchVerifier } from './tests/support/local-finch-verifier.mjs'
import { prepareSupervisedLocalFinchAuthoring } from './tests/support/local-finch-authoring.mjs'

const scope = {
  projectId, actorId, conversationId, runtimeId, runtimeUnitId,
  expiresAt: Date.now() + 300_000,
}
const verifier = await provisionLocalFinchVerifier(db.ownerUrl, scope)
let authoring
try {
  authoring = await prepareSupervisedLocalFinchAuthoring({
    ...scope, verifierUrl: verifier.verifierUrl,
    mode: 'local-deterministic-v1', layout, apiUrl, sender, authorization,
  })
  // Issue the fixture's exact phase grants and releases using authoring.closure and authoring.phases.
  const runtime = await authoring.launch(runtimeToken)
  await runtime.waitReady()
  // Run the signed fixture and collect the CF-S18 observations.
} finally {
  try {
    await authoring?.stop()
  } finally {
    await verifier.close()
  }
}
// Drop the disposable database after verifier.close().
```

The owner connection creates a short-lived LOGIN and two SQL functions in one transaction on the named fixture database. The login has no application role memberships, schema-creation privilege, direct application table access, or access to the native runtime routines. It has schema USAGE and EXECUTE on its own two functions. Those functions use the fixture database owner's authority with `search_path=pg_catalog` and explicit names. Both have exact actor, project, conversation, runtime, unit and expiry predicates. The verifier qualifies the effective role, the exact function bodies and the function ACLs before launching the child. Keep `verifierUrl` in memory and exclude it from logs and browser state.

The disposable database's existing PUBLIC CONNECT provides the login's ordinary connection access. PostgreSQL's standard system-catalog access remains available. Setup temporarily removes PUBLIC TEMP on that fixture database and teardown restores its prior value after retiring the function schema and login. Provisioning allows one verifier at a time per disposable database.

The second lookup checks the current runtime token, bridge and lease against the delivered create, active native grant, exact command and reservation. It uses the existing native authority locks through model dispatch initiation and rechecks after the response. The grant, verifier, signed JWT and supervisor deadlines bound the ten-second send window. The verifier deadline is checked on every lookup, including existing connections. Stop, native uncertain accounting and exact publication replay use the CF-S18 paths. The verifier credential and owner credential stay outside the child.

## Verification

Run the signed integration from this checkout with `SOPHIA_DISPOSABLE_DATABASE_URL` set by a temporary private cluster with a cleanup trap.

```sh
SOPHIA_TEST_SIGNED_FINCH_PILOT=1 SOPHIA_TEST_LOCAL_FINCH_SUPERVISOR=1 \
  node --test --test-timeout=240000 tests/integration/native-finch-result.test.mjs
```

The suite checks effective privileges, refused setup from a non-owner login, expiry on an open connection, refused privileged or mismatched bindings, both signed authoring phases, Stop, recovery, and verifier teardown before the database drop. This fixture establishes local application and database authorization for fictional data. Kernel confinement, hosted qualification and real provider execution are outside this run.

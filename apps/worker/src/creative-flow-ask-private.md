# CF-07D private Ask sender

The trusted operator launcher invokes one already admitted operation using the reviewed worker artifact and an absolute, operator-controlled bootstrap module. Keep the module and its delivery binding outside the application source. The launcher is the sole entry point.

```sh
/absolute/path/to/node-24.21.0 apps/worker/src/creative-flow-ask-run.ts \
  /absolute/path/to/operator-owned/ask-bootstrap.mjs OPERATION_UUID
```

The bootstrap exports `openPrivateAskSender(operationId, stopSignal)` with the `OpenPrivateAskSender` contract in `creative-flow-ask-private.ts`. Return null unless the operation has an active, reviewed sender lease for this host. The bootstrap owns authorization and resource cleanup until it returns a session. The executable closes the returned session's pool. Use a single-attempt, abort-aware bootstrap and transport. SIGINT, SIGTERM and the supplied lease's revocation signal stop the invocation. Once final SQL authorization could have committed, a lost result must be reconciled under the original operation.

## Operator bindings

- **Private sender connection.** Supply the exact standalone login name and a pool opened directly as that login. Review it for schema USAGE and EXECUTE on the four 0198 routines only. The runtime verifies the login, checks for role membership, broad rights, direct data access and generic 0194 send access, and checks that PUBLIC, the ordinary API role and the ordinary worker role lack execution rights on the 0198 routines. This source change provisions no role.
- **Approval and exact request proof.** Acquire one revocable lease for the already signed operation, project, isolated payer, pinned executor artifact and named vault locator. Supply its expiry, exact route and model, and a reviewed quote covering the SHA-256 of the UTF-8 bytes serialized by `responsesBody`. The bound must include provider framing, qualified pricing and a maximum reservation. 0198 independently requires a current private egress approval row for the operation and exact source. The host compares the serialized digest, pricing and token ceiling with that approval and checks the committed reservation before vault resolution. The bootstrap has to consume verified proof from the operator's approval system.
- **Scoped vault and egress.** Supply the named vault port with `read(request, control)`. Check the lease ID, operation, project, payer account, vault locator, provider organization and project, approved route and expiry before releasing the credential. Return the same scope and the vault source name. Supply a reviewed, abort-aware single-attempt HTTPS transport for the pinned Responses endpoint with redirects and retries disabled. The bootstrap is executable server code and must be part of the reviewed host binding.

The executable prints an operation ID and a narrow result. Exit 0 means SQL settled and reports the publication disposition. Exit 2 means blocked or refused. Exit 3 means held or uncertain and requires reconciliation. Successful admission and process exit alone give no authority to issue a fresh Ask.

A deployed approval/lease source, reviewed artifact binding, provider-side isolated funding evidence, named vault implementation, and private login provisioning are operator holds. The disposable fixture supplies its own private test login and vault double. Release requires a separate operator verification of those bindings.

Signed admission uses A107. The sender requires the 0198 transaction interface with the exact 0202 metering catalog. For Luna Standard and default cache retention, the reviewed rates in micro-USD per million tokens are 100,000 ordinary input, 10,000 cache reads, 125,000 cache writes, and 500,000 output. Release evidence must establish that the actual route, retention, price and framing match these terms, and that usage includes both cache counters even when one is zero. Any credentialed release follows the [release-trust amendment](../../../docs/coordination/SOPHIA-INC-2026-11/RELEASE_TRUST_AMENDMENT.md) through the authorized operator.

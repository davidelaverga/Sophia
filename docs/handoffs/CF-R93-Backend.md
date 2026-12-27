# CF-R93 signed Work digest approval

Davide owns CF-R93. The Codex backend specialist started from `82feccb1f` in the dedicated backend worktree. The backend candidate is recorded in the local release handoff.

## Outcome

The enrolled owner can review the pinned packet locally and submit explicit consent for its exact digest in signed Work. The database binds the packet, B2 revision and signed actor to the original project and conversation. The API returns one immutable receipt during the active window. The receipt contains a transfer and approval identifier, the attempt identifier, timestamp and digest. The receipt authorizes no Build execution.

The operator enrollment supplies scope identifiers, expiry, version and package digest. It grants at most an hour on the sole active project creator's Work. Current audience, membership, conversation settings and erasure revisions continue to gate every operation. Exact same-key recovery returns the original approval while the grant is valid. Work erasure removes all three digest records. Early operator close prevents further reads or approval.

Migration 0214 takes exclusive locks on the three predecessor tables and refuses any existing 0213 history before retiring the archive functions and content fields. The signed API replaces the predecessor URLs. It offers a scope read, one consent attempt and one seal under `/api/v1/projects/{projectId}/explore/retained-b2-digest/{conversationId}`. The browser uses a scope read when an acknowledgement is lost. After a durable consent attempt with no receipt, a reload can recover only by reading. Before consent, ordinary reload can reselect and verify the same local packet.

## Evidence

- The exact v2 envelope was rebuilt from the prior unsigned request, original reviewed files and archived provenance in the private workspace. Its SHA-256 and the three scope pins match 0214. A changed byte no longer matches the package pin. No archive bytes are in this repository.
- Two signed Fastify cases passed against a disposable PostgreSQL 17.6 cluster using a private Unix socket. They covered the stock enrollment refusal, window limits, signed route and payload denials, same-key concurrency, readback on a fresh instance, audience revision, immutable approval, close, erasure and rollback on legacy evidence.
- The positive fictional case replaced only the internal pin predicate in its disposable database. Independent Studio/browser verification remains a separate handoff.
- Three catalog tests passed on PostgreSQL 17.6, covering exact relations, permissions and routine checksums plus rejection of catalog drift. OpenAPI, generated types and validators matched, both feature package typechecks passed, and focused type-aware lint passed.

## Next bounded action

Use the integrated local candidate for independent signed Studio verification. Managed installer compatibility, release authorization and an actual owner seal remain separate gates.

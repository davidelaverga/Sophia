# CF-E19 · Signed Work Ask delivery

- Goal and attempt — CF-E19 Ask, local implementation.
- Human owner — Davide. Executor — assigned local Codex worktree. Native session ID unavailable.
- Starting commit — `0075aff9822129f1784b469b1f3f9795caaf89ed`.
- Runtime unit — separate Node 24.21.0 Ask launcher under an operator-controlled binding. The ordinary worker is unchanged.

## Outcome

The launcher takes one named, already approved delivery. Migration 0206 resolves the exact signed project, actor, conversation, reply and request key against the existing egress approval and executor pin. It returns only a still-queued operation UUID after the current signed Ask authorization passes. The launcher then asks the operator for that exact delivery and operation lease and uses the same restricted sender pool for resolution, claim, final authorization and settlement. A new signed messages read displays a successful answer in the original conversation. Same-key recovery keeps the original message and reply. A consumed or ambiguous send cannot be dispatched again.

The launcher keeps the existing one-operation executable and Responses adapter. It retains the four-rate quote, exact serialized request, project vault boundary, Stop and revocation, provider response receipts, the database exposure limits and their fixed deadlines.

## Evidence

Resolver source SHA-256 `fe98e3ce5eed3967b0b63ce0a0e7bbc5d79bb8ea80d48866cae02d57a9031351`. With `search_path=pg_catalog` its PostgreSQL definition MD5 is `f27bacceaf9b5b05a1c314af235b24d9` and SHA-256 is `ddf203136f1abd66a52ff2da41c0ba1667576aa2656fb6c04ae95151cf020582`. Default ACL is owner-only. The resolver is SECURITY DEFINER with `search_path=pg_catalog,sophia,pg_temp`.

The focused proof uses signed Fastify routes over IPv4 loopback, the actual default-deny resolver and dispatch SQL, and a separate Node process running the launcher. Disposable operator fixtures supply approval, a one-use delivery and lease, a fictional vault answer and a deterministic Responses transport. The user's Work request, resource control, reply, replay and readback use real application handlers. [Operator contract](../../apps/worker/src/creative-flow-ask-private.md) · [Executable tests](../../apps/worker/src/creative-flow-ask-ledger.db.test.ts)

## Remaining obligations

The catalog owner must review the exact 0206 function and both operator activation checks. A separately authorized operator must qualify the private sender login and explicit non-grantable fifth EXECUTE, the authenticated delivery and lease source, the scoped vault broker, the exact outbound host and provider grant-only assurance. The migration issues no grant. No API route, stock worker activation, hosted action, provider call or delivery of real data is part of this candidate. Independent combined end-to-end testing and approval precede deployment.

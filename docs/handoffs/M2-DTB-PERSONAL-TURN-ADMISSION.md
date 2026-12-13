# M2 Personal turn admission

Davide Laverga owns the Personal resource lane. This attempt starts from merged `5794d9bba3aac192274b3cddb0dddffe1059a570`. Coding, database fixtures and verification used the local checkout and a disposable PostgreSQL instance.

## Observed and corrected

With the live adapter already mounted, the exact base advertised live in both Personal space reads after the operator held its payer. A fresh ordinary A10 send and a fresh A53 send both returned 202 and stored a turn. Launch remained separately fenced.

Both views now read the current owner-scoped payer eligibility and verify that the admission fence is installed on a database with 0157. For fresh A10 and A53 writes, 0159 takes a shared row lock on the authenticated owner's payer after the Personal space and epoch fence. It returns the current hold state. The API makes the decision in that same write transaction. A hold or reassignment that wins first prevents an affected admission. The reservation and one-shot launch still have their separate checks for work that was admitted first.

Held owner sends and fresh retries refuse with 503. Existing exact keys replay their original outcome, and a conflicting body keeps its conflict response. The A53 input for a formerly assigned, now unavailable payer can still be recorded as waiting under the existing contract. It cannot admit paid work without the current payer lock. A53 cancellation remains available. Private notes and retained history stay owner-scoped. The A10 recovery path can publish a previously settled answer without requesting another model call.

## Rollout and verification boundary

Apply additive 0159 before relying on the new readiness and admission behavior. A candidate process with 0157 installed and 0159 absent reports new answers unavailable and retains recovery. A code rollback keeps both migrations and the payer hold. A prior API can still show the original mounted readiness and accept a turn before 0157 blocks launch, so keep the production companion unset across rollback. The 0159 migration adds only EXECUTE on its own actor-scoped function to the API. It grants no table access, worker execution or new payer authority.

The focused suite exercises actual Fastify, the API database role and PostgreSQL. It covers the mounted hold, both space reads, historical receipt replay, revocation and waiting, held cancellation, incomplete migration, and a real hold transaction blocking new A10 and A53 admissions before commit. No production settings, provider credentials, account changes or spending were involved.

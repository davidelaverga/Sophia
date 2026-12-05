# SOPHIA-MELIH-SYN-01 / GitHub Source and Work API / attempt 2

- Starting SHA `c649b290c22ac255601853763a8417e315f46c66` from Sophia main `8535f0a4b2eae8a811aeaf7395d279cbe2978c6a`. Origin verified as `https://github.com/davidelaverga/Sophia.git`.
- Human owner Davide Laverga. Assigned Codex GPT‑6.2 Sol / High. Native picker and session identity unverified.
- Initial interface commit `5e0a0ef4e36da9e6ef22447e0c27f9eeef176449`. The API candidate is the descendant containing this handoff. Write scope is the API, A70 and generated contracts, migration 0145, persistence, the shared Markdown resolver, and local test tooling.

## Work request and saved answer

Only the explicit `knowledgePassage` field on a Send to an existing Work conversation requests the synthetic reply. A63 and A64 retain their record-only forms. Disabled and replay-only compositions refuse the new intent before writing or observing. The stock server never enables the synthetic route.

The existing input, reply and answer identities are reused. The addressed writer and source-bound settlement share the project's writer transaction and lock. Work settings, writer role, current local reply grant and its cohort and call capacity, and the selected project repository scope gate retrieval. Inline Knowledge bytes must match the exact published version, canonical byte length and SHA-256. The resolver uses the viewer's Markdown blocks and whole-word coordinates. The synthetic fixture supports paragraphs, list items, table cells and code blocks. Heading marks and nested quote containers are excluded as targets because the viewer can add labels or cross a rendered block boundary.

The original idempotency key recovers the same input and current reply projection. Identical concurrent and committed retries create one member message, one reply, one answer, and one initial GitHub read. A changed request under the same key returns 409. A fully rolled-back transaction can recompute local work on retry. It has no provider effects.

`message.ask` reports pending/running for admitted work, blocked with `source_unavailable`, `source_changed`, or `denied`, failed with `retryable`, and answered only with an answer message committed. The Sophia message carries versioned `sourceReceipts` and the existing `replyTo`. Migration 0145 binds the exact receipt to its input and reply. It validates range, UTC timestamp and canonical permalink at settlement. The older message body stores a neutral marker to protect rolled-back readers and native context. Derived text, receipts and the list preview use the current membership, Work grant, repo binding and version eligibility in the protected projection. Withdrawing the message clears its protected body and receipts.

`GET /api/v1/conversations/{conversationId}/messages/{answerId}/source-excerpt` takes the saved answer identity and returns `{ github, excerpt }` with `Cache-Control: no-store`. This is a fresh authorized read of the stored exact synthetic coordinates. There is no client-supplied repo, ref or line range. An explicit open leaves the initial Work retrieval count unchanged. For opening the Knowledge citation, use the existing exact-version authorization read before using viewer bytes.

## Local launch for independent browser testing

From a clean integrated checkout with Node `24.21.0`, pnpm `11.7.0`, a frozen install, and the coordinator's disposable local PostgreSQL connection in `SOPHIA_DISPOSABLE_DATABASE_URL`:

```sh
session_dir=$(mktemp -d /private/tmp/sophia-work-browser.XXXXXX)
node apps/api/scripts/synthetic-work-served.ts --session "$session_dir/session.json"
```

Run this launcher by itself on its PostgreSQL cluster. Migration 0070's cluster-wide assembler role rejects a concurrent database installation, so use a separate disposable cluster for parallel browser and backend runs. The launcher migrates a unique database, validates the restricted API login, starts the actual Fastify app on loopback port 5299, and serves the ordinary Studio Vite bundle on loopback port 5298 with the exact commit marker and `/version.json`. Both ports are configurable. The private session file contains synthetic identity tokens, the database/run identity and version IDs. Give that path to the tester, not the contents. Use `Synthetic Member` as the editor's dev identity in the browser runner. The same file provides viewer, nonmember, guest, and admin test identities. Ctrl+C shuts down the API and Studio, drops this run's database and roles, and removes its private session and bundle. Restart with a fresh private session path for a clean run.

The seeded conversation is **Synthetic report delivery**. The report is **Synthetic Studio report turnaround**. V1 is published, and v2 starts as a candidate. Select the complete turnaround sentence in either version. Its locator is `{ block: 2, word: 0, count: 10 }`. V1 says **two days**, and v2 says **five days**. The fixture GitHub repo ID is `900000000000000001`, commit `9d41c423bb1f8edf72386fe00182790e1ea3a157`, file `src/report-flow.ts`, lines 2–5. The `instruction` scenario opens lines 2–6. The receipt includes the known synthetic UTC time and permalink. Excerpts are opened in the local app.

Use `node apps/api/scripts/synthetic-work-control.ts <private-session.json> <action> [value]`:

| Action | Values and effect |
| --- | --- |
| `publish-v2` | Publish v2 and advance the ordinary project feed. V1 stays readable until separately revoked. |
| `mode` | `normal`, `provider_denied`, `timeout`, `rate_limited`, `no_supporting_lines`, or `instruction`. Use a new input for each scenario. |
| `member`, `github`, `repo`, `ref`, `grant`, `knowledge`, `digest` | `allow` or `deny`. The member control uses the seeded admin to remove or invite the synthetic editor, who accepts locally. The control leaves Work grants alone. Repository binding and grant changes invalidate their old authority. `knowledge` and `digest` target v1. |
| `context <answerId>` | Read-only proof using the native conversation formatter. It reports whether the neutral marker or derived text entered the projection, and whether the assembler can read the protected sidecar. There is no native dispatch. |
| `evidence` | Redacted input, message, reply and answer IDs, outcome, retrieval count, receipt coordinates, and outbox, reservation and native-attempt counts. |

## Evidence and remaining gates

- PostgreSQL 16.16 tests cover duplicate Send and reload, v1/v2 publication, source digest and locator rejection, roles and project scope, grant expiry during settlement, rollback confidentiality, precise receipt consistency, withdrawal, and unauthorized citation reopening. Package and exact-head command results are returned in the API handoff chat.
- The author smoke served application commit `b43b52fb60fd6188c602b06679260d747e658b3b` and Studio version `e7b7bc017f1abc6c`. Readiness, proxied list, addressed Send and code reopening returned 200, 200, 202, and 200. The reply was persisted as answered. One initial retrieval, zero outbox rows, zero reservations and zero native attempts were observed. Membership removal returned 422 on citation reopening. The read-only native formatter probe saw the marker and reported no derived answer or assembler access.
- The API's PostgreSQL and launcher evidence is local author evidence. Independent source review and exact integrated browser P1–P6 remain with their assigned owners. P7 and production spoken audio remain held.
- No GitHub writes, PR, push, paid provider, credentials, deployment or external outreach. The coordinator owns integration and the programme ledger.

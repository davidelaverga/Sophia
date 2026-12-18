# S1-06 slice 1b: image jobs, allowance and candidates

Status: in progress, 18 Dec 2026. **Changed the same day (Davide): no key registration and no allowance for now; images run on the deployment's own Google key.** Built: records, admission, claim and settle (db/migrations/0206), the runner inside the API (apps/api/src/images/), startImageJob and getImageJob (A114), tested end to end with a stand-in for Google (apps/api/src/routes/image-jobs.db.test.ts). The allowance, monthly cap and per-project key below are kept as the later design, not built. Builds on slice 1a (#661). Owner: Davide.

## Decisions this rests on

- Images are paid from a **Google key registered for the project**, with a **monthly cap**. A member confirms an **image allowance once per session**; jobs inside it start without another press (Davide, 18 Dec 2026, so images can start mid-conversation in cooperation mode).
- The default model is Nano Banana 3 (`image-google`, #660). Comparison across vendors stays an explicit job (D15, `comparison_is_explicit`).
- A job is stateless at Google (`store:false`) and never retried after it was sent (architecture 07 §5).

## Records

| Record | Holds | Written by |
| --- | --- | --- |
| `image_resources` | Project, registering admin, Google project label, `secret_ref` (vault locator, never a key), monthly cap in micros, price revision, revoked time | Owner operation (as creative-flow resources) |
| `image_prices` | Per model and size: micros per image, from Google's price page, with its read date | Migration; a change is a new revision |
| `image_allowances` | Member, project, resource, cap in micros (at most the resource's remaining month), price revision, confirmed and expiry time (session end, at most 12 h), state `active`, `closed`, `exhausted` | The member's one confirmation |
| `image_jobs` | The `ImageRequest` as asked (route, model, operation, size, aspect, background, count, brief source, references, region), allowance, reserved micros, settled micros, lease, claims, provider interaction id, outcome | Admission, then the worker |
| `image_candidates` | Job, index, stored source object (write-once bytes), MIME, width, height, SHA-256, edited-from candidate | The API, under the job's lease |
| `image_selections` | Which candidate the project uses for a direction or a design layer, by expected version | A member |

All are row-secured: members read their project's rows; nothing is written by a plain member session except the allowance and the selection, through checked functions.

## Job states

```text
admitted ──claim──▶ sending ──answer──▶ succeeded (≥1 candidate stored)
   │                  │          └────▶ refused   (finished, no image; HTTP 4xx)
   │                  ├──lost──────────▶ outcome_unknown (timeout, network, unreadable 2xx)
   │                  └──store failed──▶ outcome_unknown (bytes returned but not kept)
   └──cancel/expired allowance──▶ cancelled (never sent: nothing billed)
```

- **Admission** checks, in one transaction: the member is an active editor or admin; the allowance is active, not expired, and has room for this job's **reservation** (count × the price of the asked size); the resource's month has room for it; every reference, base and mask is an eligible image in the same project; a region's mask is PNG and the base's size (rechecked by the worker on bytes). Refusals are stable codes, nothing reserved.
- **Claim** takes one admitted job under a 5-minute lease. A job is claimed for sending **once**; a lease lost before the send puts it back, a lease lost after the send makes it `outcome_unknown`.
- **Settle** records the outcome, the provider's interaction id and usage, and turns the reservation into the settled amount: the price for each stored image, zero for a refusal or HTTP error, the full reservation for `outcome_unknown` until reconciled by hand.
- **Allowance exhausted**: the next admission is refused with `allowance_exhausted`; the client offers a new confirmation. Running jobs finish.
- **Stop or Hold** (project controls) cancels admitted jobs; a job already sending is allowed to settle, and its candidates are kept but not announced.

## Bytes

As built: `image_resources.credential_ref` names an environment variable on the worker that holds the key (no vault yet). One request returns one image, so a job asking for N candidates sends N requests at once after one `image_mark_sent`. A job the worker cannot send as asked (bytes changed since admission, a mask of another size) is cancelled before sending (`image_cancel_unsent`). Without the key or with the store away the job waits; after three claims the database cancels it.


The worker holds no storage credential. It posts each returned image to the API's internal candidate upload under the job's lease token (the renderer upload pattern: bounded body, write-once key, SHA-256 checked). The API creates the source object and the candidate row together. Upload limit: 32 MB per image, 4 per job.

## Reads (slice 1c exposes them)

- `GET …/image-jobs/{jobId}`: state, request as asked, candidates with signed URLs.
- `GET …/image-jobs?direction=…`: a direction's jobs, newest first, for Explore and the gallery.
- `GET …/image-allowance`: the member's active allowance, spent and left, for the session header and Sophia.

## What Sophia gets (stage 5)

A settled job emits one event with its candidate ids; the media bridge sends each new candidate's bytes once to the live model, tagged with its id, at the next pause.

## Failures checked by tests

Pressed twice (same idempotency key: one job), two admissions racing for the last of an allowance, the month's cap reached by another member, a reference withdrawn between admission and send, a mask of the wrong size, lease expiry before and after the send, the API refusing an upload, a refusal with text, a 429, a timeout, Stop while sending, an allowance expiring while a job runs.

## Not in this slice

The API routes and Studio (1c), OpenAI routes, comparisons, reconciliation tooling for `outcome_unknown`, and the selection UI.

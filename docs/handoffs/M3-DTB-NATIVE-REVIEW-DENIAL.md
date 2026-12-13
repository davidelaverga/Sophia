# M3 native review launch denial

Davide Laverga owns this M3 repair. The starting commit was `5d8ffad2aa787acb785773820a2e9ea5c6d10000` and its tree was `15928044d292c7396f39dc6c8770b7fab7ee3e5d`. The native review, capture and payer in the tests were disposable fixtures.

A terminal denial of a pending native static review now settles that review, its candidate and its parent design. The database keeps the denial reason and records the review as blocked before launch with no reviewer call. The normal design failure path preserves the prior report, paid accounting and admission receipt. It issues no replacement or unreviewed publication. A rotated runtime is refused before its readiness could defer the admitted review indefinitely. The worker’s checked dispatcher checks the exact runtime instance the original receipt admitted under the live outbox lease. The shared eligibility function retains its original definition and privileges.

An upgrade to `0153` also settles the same denied, never-launched state already stored by `0152`. The repair requires a cancelled review with a failed attempt and settled binding, a denied create and no issued or outstanding create. The replay is a no-op. A live review and an unrelated legacy review retain their original states.

The local run reproduces the parent stuck in review on the prior schema. With `0153`, ordinary API and worker tests exercise egress revocation, a newer Brief and replacement of the pinned runtime. The successful control still requires inspected captures and a passing independent review. The SQL smoke suite includes the #621 runtime-selector and reserve checks. No external provider, funded model call, renderer comparison, credentials, or deployment was used.

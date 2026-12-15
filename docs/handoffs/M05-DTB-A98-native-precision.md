# M05 native precision backend

M05-DTB uses A98 and migration 0180. The rehearsal uses a disposable, signed native Explore lineage.

## Contract

- Inspect the mapped label with `GET …/versions/:versionId/precision-edit/explanation_label`. The response identifies B2 by version, entry, preview manifest and package digests, and binds the mapping revision and current property values. The supported base is the reviewed standalone B2 at entry SHA-256 `e77eb460dc1e132cb48541227f95d477a2849f7ecd76eaa3b9e66a30d4b55016`, with the frozen Finch behavior and vectors. The mapping is content-addressed so signed replays can receive fresh project, session and version IDs.
- Preview by posting the returned `base` and an `after` object with one line of label text and integer `spacingPx` in 0–64. The server applies the two scoped replacements and runs the checked-source validator. Discard drops the transient response. The preview HTML is inert JSON for an isolated script sandbox.
- Save with the same patch, `previewEntrySha256`, `confirmed: true`, and a stable `Idempotency-Key`. The save recomputes under current source, membership and head authority. The saved package records the base, old and new values, adapter revision, actor, member role and revision, operation and commit time. A retry of the confirmed operation returns the original receipt under current visibility. A competing operation fails after B3 wins the head.
- Use the existing source-package and preview-permit routes to reopen B3. Its own served view authorizes a separate explicit approval with the existing session revision and the B3 manifest digest. `lineageRevision: 3` identifies the retained version. The native session revision is the value returned by the session view.

## Evidence and limits

The signed database tests publish the prepared bytes through the normal child result route. They exercise untouched B1/B2 records, exact F12 text and spacing, repeatable draft bytes, no draft writes, the delayed commit, same-key retry, competing save, membership revocation, source-package readback and separate served-view approval. The B3 rendition SHA-256 is `90481806a29ef18d868b3c127cca02f26851190de0d17ecdb03fffb43fe0d0ac`. The authored script element retains SHA-256 `9d079cb27dc89fdd4ce43877996ef826d09396fafeb5ea31bc4d54d2c88ca38b`.

The signed replay saved B3 under its exact B2 parent and approved its separate view. Chromium 153 ran F03–F08 and B1 acknowledgment on the exact signed rendition bytes at 1440 and 390 CSS pixels in an offline script sandbox. Both widths showed the label text change and a measured gap of 24 → 16 px. The signed API test separately checked document serving and view authority.

Verification ran with Node 24.21.0, pnpm 11.7.0 and disposable PostgreSQL 16.16. `pnpm test:sql` passed 153 migrations and 16 SQL test files. Five signed native cases passed, covering A93 retention, A94 approval, both A98 save cases and A95 transfer compatibility. Twelve signed legacy, authored-package and feedback cases also passed. Workspace typecheck, generated contracts, build, targeted formatting and product lint passed. The signed test file still reports two lint findings reproduced at the starting commit. The broad unit run reported 5,702 passes, 70 skips and five failures outside A98. The custody and design-tool files passed 38 tests on recheck after building and using a private canonical temporary directory.

The F12 manifest and the M05 brief and artifact contract supplied the source and lifecycle requirements. The fixture uses synthetic authority. This candidate has no provider, metering, Build or production effects.

## Next bounded action

Review the private backend candidate and wire the native Studio selection and draft preview to this contract. The Studio slice needs the visible B2 address, isolated draft rendering, save and discard controls, retry with the same operation key, retained B3 comparison and context grounding. In-app and release acceptance remain open.

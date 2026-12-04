# Implementation-session handoff

- Goal and attempt: #499 local HTML citation repair, attempt 1
- Human owner and integration: Davide, with Luis owning integration
- Executor: Codex Studio lane. GPT-6.2 Sol with high effort requested for the viewer follow-up. The worker's native
  session ID and any runtime model setting change were not exposed.
- Starting worktree and commit: detached `citation-499` checkout at `6e06ddd870221dc0360d807a664ad8193578eb2a`.
  Verified origin `https://github.com/davidelaverga/Sophia.git`.
- Ending commit and tree: the local detached commit containing this record, with exact identities in the chat handback

## Outcome

Report citations navigate within the sandboxed HTML report. Close and Back to side panel traverse the outer viewer's own
history entries. Closing returns focus to the Knowledge cover that opened the report, including when a search rendered a
replacement card. A browser without the required history feature can open the same report version in Markdown or its
PDF when available. The HTML download still uses the checked original bytes.

## Evidence

- Inputs were the independent clean Chrome baseline and synthetic harness from the tester's #499 evidence directory,
  plus the local old draft head `b799e46fe16ce5b068297faecbe0c8c98071e529` as a read-only reference.
- Frozen install succeeded with Node 24.21.0 and pnpm 11.7.0. Studio typecheck and focused type-aware lint passed.
- `CI=1 pnpm --filter @sophia/studio test:browser e2e/report-html-citation.spec.ts --project=desktop --workers=1`
  passed 4/4 in Playwright Chromium 153.0.8010.12. This exercised the Studio fixture view, same-document scrolling and
  stable outer URL, downloaded bytes and the browser's sandbox attributes, Close with the original Knowledge search,
  Forward and Back, Enlarge and a single return to the panel, and focus restoration. The fallback test simulated absent
  browser navigation support and verified the Markdown version ID, its citation, and keyboard focus.
- The parser check exercised a detached HTML template, including a resource reference that never loaded, an encoded
  fragment requiring fallback, and stylesheet selectors that depend on the original href.

## Decisions and changes

Only the verified HTML display copy rewrites same-document hrefs. The copy is checked against an inert parse and refused
when it cannot preserve the expected document, or when CSS depends on href. The iframe retains the empty sandbox and
no-referrer policy. The report's existing CSP, source hash, download path and report cover remain in use.

## Remaining obligations

The independent candidate review and browser retest are separate from this author run. Stable Safari was unavailable to
the baseline tester for remote automation. Hosted review, CI, production, pilot acceptance and human approval are
outside this local repair.

## Next bounded action

Coordinator hands the immutable local SHA to the independent source reviewer and browser tester. No push or merge is
requested.

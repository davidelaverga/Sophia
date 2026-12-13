# Design to Build M2 project Resources

| Binding | Recorded identity |
| --- | --- |
| Goal and attempt | M02 Resource Choices, project Resources disclosure, attempt 1 |
| Owner and executor | Davide Laverga, Codex resource lane |
| Native session | Unrecorded |
| Starting source | Public #623 at `350da9f39da77c19387418bdc9c0285741ed992b`, tree `14f6e76576bd49b0e2e3930bed5c1b1a19c36417`, which carries the #621 A77 API and the Studio Brief entry |
| Local candidate | The single commit containing this handoff. The coordinator has the actual commit and tree. |

## Outcome

The signed-in Resources view shows Design and conversation before the existing repository coding catalog. A ready A77 preflight shows the signed-in requester, named executor, operator-reported payer, USD cap for the current accepted Brief, and the time Studio received the check. A missing, refused or unfamiliar response provides no payer, cap or ready state. The saved-conversation read can report what the existing reply capability says, including an exhausted call allowance or an unavailable grant. Its response supplies no payer or spend cap.

The view distinguishes owner API grants and purchased funds, a general Sophia project allocation, and the owner's signed-in Codex checkout. The API funds and general allocation remain unverified in this view. The catalog continues to attribute enrollment by owner and preserve owner-private recorded host, connection and capability evidence. It does not expose live sign-in or remaining subscription usage. Opening the Brief uses the ordinary project navigation and leaves design confirmation and owner-operated Build in their existing flows. [Resources view](../../apps/studio/src/features/resources/ProjectResourceChoices.tsx), [catalog boundary](../../apps/studio/src/features/resources/ProjectResources.tsx), [project navigation](../../apps/studio/src/features/studio/project-go.tsx).

## Decisions and changes

The slice reuses the A77 client, validator, existing served Brief flag and authenticated project preflight. It retains the full Work conversation read in the existing client and keeps only its capability in the Resources query, with a matching project check. Addressed conversation mode retains conversation-specific readiness rather than implying that the older project-level capability authorizes every new reply. Catalog refusal dismisses these details with the existing Resources view. [A77 client](../../apps/studio/src/api/native-static-design.ts), [A77 contract](../../packages/contracts/amendments/A77-native-static-design.json), [conversation client](../../apps/studio/src/api/conversations.ts).

The UI opens the Brief without a page reload or request submission. The eventual M1 draft and return behavior remains owned by its existing project navigation and composers. This slice changes only Resources and its tests. The reviewed #518 advisory logic, #519 runtime proposal, standalone #619 and #622 fixes, and M1 admission or provider controls keep their own integration and review. A77 provides one conditional native design observation. It establishes no general funded Sophia allocation or separate OpenAI or Claude API eligibility.

## Evidence

- Eleven signed-in synthetic browser cases passed. The four new cases passed again after the fixture cleanup. They exercise the ordinary Resources view on desktop and a 390 px phone. They cover reported design terms and a known conversation grant status, an older API with no A77 or capability projection, unchanged enrolled tools, and the in-place Brief arrival. They assert that the only relevant network requests are authenticated reads. Existing catalog cases cover member refusal, owner privacy, calls and sign-out. [Browser cases](../../apps/studio/e2e/app-native-resources.spec.ts).
- The focused catalog and API fixture unit slice passed 88 tests. Both Studio copy checks passed. Removing the new panel slot in a disposable copy made the reported-terms browser case fail because the Resources section was missing. Use `node --test apps/studio/src/features/resources/{native-catalog,resource,status-words,resource-sheet-css}.test.ts apps/studio/src/api/native-resources.test.ts` at the repository root.
- The base #623 merge trees already conflict with #617 and #618 in held-storage and generated contracts, and with #622 in generated contracts. The resource patch changes none of those paths.
- The normal Playwright entry is `cd apps/studio && pnpm exec playwright test -c playwright.config.ts e2e/app-native-resources.spec.ts`. The author used a private runner with the same desktop and phone projects and the spec's own Vite workers to avoid the shared fixed fixture port. The coordinator holds the actual logs.

## Remaining obligations

The positive A77 disclosure is exercised using a fixture. It needs the accepted A77 backend and Studio feature to be installed and an actual qualified owner-scoped record. An older backend stays unverified. Work reply availability and its payer are separate from a Brief. Independent source and signed-in testing, candidate-specific UI approval, and any production rollout remain separate.

No grant, allocation, provider key, hosted state, paid action or Build permission was changed.

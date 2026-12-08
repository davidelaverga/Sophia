# Design to Build M1 conversation handoff

- Goal and attempt — M1-DTB, conversation author attempt 1
- Human owner and executor — Davide Laverga, GPT‑6.2 Sol high specialist
- Native runtime session — none. This was a Codex source assignment.
- Starting branch — `design-build/dec08-conversation`
- Initial development base — `7b3a310d7325a92cba0c88728390f0f9d64cb074`
- Final publication parent — corrected A74 `f775ec739e05306749188eddb0eed77f747a6609`
- Candidate source — the commit containing this handoff. The changed paths are Studio composer, draft continuity and associated checks.

## Outcome

Saved Work displays the Sophia and team recipients with project visibility before send. Unavailable or unverified Sophia requests stay in the composer. The check action reads the current project's observed reply capability. Switching to the team is explicit. Before dispatch, the Team preview explains that sending posts to the conversation without requesting a Sophia reply. The keyboard tip defers if it would cover the readiness text. The new-conversation and quick-ask paths enforce the same rule. A blocked A33 receipt labels the saved project message separately from the reply outcome. An unconfirmed A33 start or message preserves its original key and input, including across reload. Studio permits a same-key POST only when it can be admitted for the original action. The existing addressed read-only replay path remains available, and exact reply and artifact version guards still govern fresh addressed writes.

The Personal composer identifies the private recipient. It uses the owner's existing Personal read and epoch, including when a stale Personal projection is still displayed. Check availability reads the space again. The lock continues to use the existing authentication flow.

Room Chat identifies the durable discussion audience and the live typed exchange separately. The room draft carries its original recipient, room reply or exchange and input epoch using the existing tab scope. Old tab words without a recipient ask for confirmation. If the original reply target can no longer be shown, the restored draft stays hidden and Discard draft opens an empty room composer. This action is scoped to the unsent draft. Live send revalidates the draft and exchange after text mode changes. An attempted live packet leaves only scoped delivery identifiers in the tab while its reply is uncertain. After reload the composer can identify uncertainty without restoring sent text as a draft. The local room fixture uses a simulated connection and replies.

## Evidence and continuation

The [A74 handoff](M1-DTB-CONTRACTS-attempt-1.md), December 8 mission's M1 and UI board, and December 7 baseline governed the change. The author verified the candidate on isolated Chromium fixtures, including request counters and keyboard actions. Local screenshots and check logs are in the coordinator's mission-local `m1-conversation-candidate` directory. They are candidate evidence for Davide's review.

A33 exposes no authoritative admission-key receipt read to Studio. A same-key retry whose original action has lost readiness waits. A fresh scoped read can still display the conversation's authoritative message and reply states. An ephemeral room packet has no durable replay or reconciliation route.

Advance through candidate-specific design acceptance, independent review and app verification using the mission's integration and release gates. This work was local source and fixtures with no push, production operation, provider call or spend.

## Room reply recovery follow-up

The additive follow-up to `bb5e34411e038a8d153bdc39a15646217314f75c` restores the author and excerpt above a recovered draft when the same reply target is visible in the current room discussion. Stop replying and Escape detach the draft while keeping its text and room audience. The recovered preview does not move focus. Unavailable targets continue to hold the hidden draft for explicit discard. The separate receipt and original key govern any message already attempted. A prior receipt leaves any newer draft to the same parent intact.

An explicit Reply press binds the room and exact parent before the composer takes focus. When a draft already belongs to Sophia or still needs a recipient, the composer holds Send and offers Return to draft. The rapid typing regression covers a room message arriving while the recipient is being set and checks that no typed packet reaches Sophia.

## Chromium regression repair

The shard 3 follow-up keeps the shared room draft value independent of the room UI, so the signed-out shell can clear viewer drafts without loading the signed-in API client or contract validators. The Work destination note shares the field and quick asks’ horizontal alignment. The Context and Send icon checks use the composer’s accessible Send to Sophia name and still check the original size, icon and focus behavior.

When the capability refresh hides the quick asks, a lost reply gives focus to the original-request retry. A refused quick ask returns focus to its chip once it is available again. The thread keeps a just-sent note in view when the composer changes height. The withdrawal and delayed-receipt checks now select Message team explicitly and exercise the same receipt and cache rules.
A successful open-thread read and the existing writer checks allow a team message while the conversation list’s refresh is failing. Asking Sophia still requires a current reply capability. A refused conversation read continues to hide the composer and its cached messages.

The separate A70 served receipt test uses Send original request again after reload. The original addressed request and its idempotency key remain the same, and the ordinary conversation draft stays separate.

A held A70 request identifies Sophia, the original Knowledge passage, and project visibility before replay. The recovery action waits for a successful thread read and verified conversation access. The ordinary draft stays separate, and its Enter key stays in the field while the passage retry is shown. The retry preserves the body, exact passage coordinates, and idempotency key and uses the addressed endpoint’s existing access checks.

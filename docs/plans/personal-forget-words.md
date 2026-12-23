# Forgetting a private note forgets its words too

> 2026-12-23 · Davide, from Sophia's memory design (step 0): the first thing to build is «the Forget fix», so that
> forgetting a private note also removes its words from the conversation. He reviews it before it goes live.

## What was measured

- Forget in the notes (`personal-forget-note.md`) used the same call as the «Kept» notice's Undo: 0021's
  `forget_personal_note`, «the undo of keeping it». It deletes the note and nothing else.
- The message the note came from and Sophia's answer stayed. `readCompanionContext` gave both to the model before the
  next answers, and a note she had suggested was offered again.
- Undo needs exactly that behaviour, so the two can't share one call.

## What changes

- **Forget has its own operation** (0210, A115). `forget_personal_note` is not edited and stays the Undo.
- **What goes** is decided by one function, `sophia.personal_forget_reach`, read by the preview and by the write:
  - the message the note was kept from, and the reply that suggested it;
  - every message, hers or the person's, that repeats the note by the project ledger's own rule (0018,
    `mission_repeats`): six words in a row, or the whole of a note of three to five words;
  - the rest of each of those exchanges: a question with its answers, an original with its replacement (0103).
- **Shown first.** Forget lists every message that goes, whole, then «Keep it» (focused) or «Forget it». The write names
  that list by its digest. If anything else would go by then, it is refused (409) and nothing goes.
- **Deleted, not blanked**, by the cascades an erasure already uses. Kept, withheld and staged answers that repeat the
  words go too, and so does a suggestion not yet kept. The requests that wrote what went keep no digest of it.
- **Refused while Sophia is writing**: that answer was asked from the old conversation and could bring the words back.
- After it, the page drops everything it had read of the space and reads it again, as after an erasure.

## Checks

- `personal-forget-words.db.test.ts`: the words are in no table afterwards, by a scan of every row of the schema; the
  companion is not given them; Undo is what it was; another person and a project admin reach nothing; a changed list,
  an answer on its way and a carried note are refused; retries.
- `personal-answer-controls.db.test.ts`: an original, its replacement and its withheld answer go together.
- `personal.db.test.ts` (API), `forget-view.test.ts` and `personal-forget-note.spec.ts` (Studio).

## Left

- A message that says the same **in other words** stays. The confirmation says so.
- A note of one or two words takes only the message it came from: the words alone are too common to look for.
- Another note with the same words stays, in sight in the notes, to be forgotten on its own.
- The database's own backups and write-ahead log keep what was deleted until they expire.
- Sophia could suggest the same thing again if the person says it again: remembering a «no» is step 1 of the design.
- Another device already showing the conversation keeps it on screen until it reads the space again.

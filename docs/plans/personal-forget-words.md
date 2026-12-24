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

- **Forget has its own operation** (0211, A115). `forget_personal_note` is not edited and stays the Undo.
- **What goes** is decided by one function, `sophia.personal_forget_reach`, read by the preview and by the write:
  - the message the note was kept from, and the reply that suggested it;
  - every message, hers or the person's, that repeats the note: six words in a row, or the whole of a shorter note, one
    word included. Accents, capitals and punctuation don't matter; in scripts written without spaces (Chinese, Japanese,
    Thai) the letters are compared;
  - the rest of each of those exchanges: a question with its answers, an original with its replacement (0103).
- **Other copies go too** (`personal_forget_copies`): a suggestion not yet kept, an answer kept aside, and an answer of
  hers kept or staged that never reached the page.
- **Shown first.** Forget lists everything that goes, whole and with no limit, then «Keep it» (focused) or «Forget it».
  An answer that never reached the person is counted, not shown. The write names the list by its digest, which covers all
  of it. If anything else would go by then, it is refused (409) and nothing goes.
- **Deleted, not blanked**, by the cascades an erasure already uses. The requests that wrote what went keep no digest of
  it.
- **Refused while Sophia is writing**: that answer was asked from the old conversation and could bring the words back. An
  answer whose wait has lapsed loses its claim as the note is forgotten, so it can't land afterwards.
- **The page never guesses** (`forget-write.ts`). When no clear answer comes back it reads the space and says which it is:
  gone, still there, or nobody can tell yet. What went leaves the page at once, by its ids; what is being typed stays.
- **Another tab or device** lets the words go the next time it reads the space: when a note or a turn is gone from it,
  the earlier days read back are read again (`wentSince`).

## Choices

- The space's epoch doesn't move, as it does in an erasure: the decisions on the inputs that stay are bound to it
  (0101 to 0103).
- `/ready` doesn't require 0211. On a database without it Forget answers 503 and deletes nothing, and Undo works.

## Checks

- `personal-forget-words.db.test.ts`: the words are in no table afterwards, by a scan of every row of the schema; the
  companion is not given them; Undo is what it was; another person and a project admin reach nothing; a changed list,
  an answer on its way and a carried note are refused; retries; short notes, accents and other scripts; a stalled answer
  and a stalled greeting; more than 100 messages.
- `personal-answer-controls.db.test.ts`: an original, its replacement and its withheld answer go together, listed first.
- `personal.db.test.ts` (API); `forget-view.test.ts`, `forget-write.test.ts` and `conversation-view.test.ts` (Studio).
- `personal-forget-note.spec.ts` on the fixture page, and `app-personal-forget.spec.ts` on the actual app: a lost answer,
  no connection, a second tab, typing meanwhile, 60 messages.

## Left

- A message that says the same **in other words** stays. The confirmation says so.
- A note of one common word takes every exchange with that word. They are all shown first, and nothing narrower would
  keep the promise.
- Another note with the same words stays, and the confirmation says so.
- The database's own backups and write-ahead log keep what was deleted until they expire.
- Sophia could suggest the same thing again if the person says it again: remembering a «no» is step 1 of the design.
- Two windows side by side: the second shows the words until it reads the space (coming back to it, or any write).
- A space with controlled inputs (off by default) is read again whole after a Forget, so its list redraws.
- On a very long conversation (20,000 messages, 4,000 of them going) the list takes about 2 seconds and the Forget 3.

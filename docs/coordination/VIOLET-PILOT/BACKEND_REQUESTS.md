# Violet pilot · backend requests

Written in VP-08 (Studio loop) for the Design-to-Build mission. **The pilot builds none of this.** Each request names
the behaviour a person would see once it is served, and what the pilot does today in its place. Everything the pilot
does in their place is simulated and says so on screen.

What exists today, read at the pilot's branch: feedback on a version is scoped by version, manifest and entry checksum
and by the view shown (`saveExploreFeedback`, `ManagedExploreFeedbackRequest`); a revision is started from **one**
saved feedback with a quote, a grant and terms (`startRevision`, `NativeInteractiveRevisionStartRequest`). Nothing
stamps element ids into generated HTML, and no request carries one.

## 1. The generator stamps a stable id on every element

**Ask.** Every element of a generated page carries a stable id (for example `data-el-id`), and an element that
survives into the next version keeps its id. With it, a way for the Studio to learn where each element sits in a
render without reaching into the frame: an element map per version and entry checksum (id, a name in words, and its
box in the fixed viewport), produced when the version is rendered.

**What it unlocks.** A person points at the note field and says "make this required", and the comment stays on that
field. On the next version the same comment can be shown on the same field, or said to be on an element that is gone.

**Today in the pilot.** The pilot asks for `GET …/explore/sessions/{sessionId}/versions/{versionId}/elements?entrySha256=`
and expects `{ elements: [{ id, label, x, y, w, h }] }` with the box as fractions of the frame. No deployment serves
it, so only the fixture answers, from a recorded map. Where nothing answers, the page says a comment cannot be pinned
to an element of that version. The path and shape are a proposal, not a contract.

## 2. Preview feedback accepts an optional element id

**Ask.** `ManagedExploreFeedbackTarget` gains an optional `elementId` beside `viewId`, `manifestSha256` and
`entrySha256`, validated against the version's element map, and returned on the saved feedback.

**What it unlocks.** A pinned comment is one record that everyone in the project sees pinned to the same element, on
any device. Today only the words are shared; where they are pinned is known to one browser.

**Today in the pilot.** The words are saved through the existing feedback client against the version and its
checksums. The element id is kept with the pin on the person's device (`sophia.next.studio.pins.v1.<account>.<project>`)
and is simulated. A pin made on another device is not seen, and comments by other people do not appear in the column.

## 3. A new version from a set of pinned comments

**Ask.** A route that asks for a new version of a design from the comments pinned to one exact version (its id and
both checksums), each comment with its element id, under the same admission, funding and idempotency rules as a
revision today. It answers with the receipt of the work started, and the new version arrives in the session with the
version it came from as its parent.

**What it unlocks.** "Regenerate" on the comment column: several pinned comments become one new version, the old one
stays beside it for comparison, and each comment can be marked as answered by the version that answered it.

**Why the existing route does not fit.** `startRevision` takes a single `feedbackId` and needs a quote, a grant and
terms the pilot has no surface for. Sending several comments as several revisions would make several versions and
spend several times.

**Today in the pilot.** The pilot posts the comments to
`POST …/versions/{versionId}/pinned-revisions` (`{ entrySha256, manifestSha256, comments: [{ elementId, text }] }`).
No deployment serves it, so the button's result says in words that a new version cannot be asked for yet and that
nothing was sent. Only the fixture answers, with a recorded version, and the page calls that a replay.

## Also needed, smaller

- **Which design a project's Build shows.** Nothing tells the Studio which design session is the project's current
  one. The pilot takes it from an Explore result's address, or from `?loop=<sessionId>` in a link. A person cannot
  reach the loop from the lens bar alone until a project names its current design.
- **Comments by everyone.** A read of the feedback saved on a version, by every member, with authors' names, so the
  column can show the team's comments and not only the person's own pins.

## Working live with Sophia (cooperation mode)

The pilot shows what working side by side with Sophia on a design would be: she is on the Build stage, one press shows
what a live session costs and how it is bounded, and during the session she proposes a pin aloud and makes a version in
the background that is offered, never shown by itself. All of it is a recording in the pilot (`GET
…/explore/sessions/{sessionId}/cooperation` is answered by the fixture alone, and everywhere else the page says the
mode is not served). The pilot builds none of the four requests below. **Their owner is the duplex voice experiment,
outside this pilot**; the pilot hands over the surface and the words.

### 4. Sophia receives what is on screen as live context

The viewed version, its checksum, the pins on it and where the person points, sent to the live session as they change.

**Unlocks.** "This button" and "the note here" mean something to her; she talks about the version the person is
looking at and not about the newest one; a pin made by hand is something she can answer at once.

### 5. A declared tool for a spoken pin, with a confirm

A tool the live model may call with `{ versionId, entrySha256, elementId, text }` that creates a **proposal**, not
feedback. The person's confirm writes the feedback (requests 1 and 2); a dismissal writes nothing.

**Unlocks.** "Pin that" while talking. Nothing is pinned in a person's name without their press, and a proposal about a
render that is no longer on screen cannot be confirmed.

### 6. Session start and stop with a budget, a pause on quiet, and caps; the cost shown before start

A read of the terms before anything starts (cost a minute, who pays, the session's budget, the quiet after which it
pauses, what is left under the month's caps per person and per project), a start that only an explicit press makes, a
pause after the quiet, a stop at the budget, and the running cost while live.

**Unlocks.** The opt-in the cooperation mode was decided with: a person sees the spend before choosing it, a forgotten
session stops costing after 45 s of quiet, and no session outruns its 20 minutes or the month's cap.

### 7. Progress of a background revision as events

When Sophia starts a version during a session: an event that it started, from which version and comments; progress;
and an event when it is there, with its id. The Studio offers it and never switches to it.

**Unlocks.** "Sophia is editing · B3 on the way" while the talk goes on, and "B3 is ready · Compare" the moment it is,
without the person waiting on a spinner or losing the version they were looking at.

In the pilot this is one read, `GET …/explore/sessions/{sessionId}/cooperation/edit`, answered by the fixture alone.
The pilot never asks for a version on the person's behalf during a session.

### Also for «Tell Sophia»

A typed message to Sophia from Build reaches her today only inside the room's live exchange. The pilot therefore puts
the words in the room's chat as a draft without a recipient and opens the chat on it. A route that takes a typed turn
about `{ versionId, entrySha256, pins }` outside a call would let the composer send from where the person is, with the
version and the pins travelling with the words.

### A note on prices (18 December 2026)

The pilot's page names no price. Before a session starts it says only that live mode uses credit faster, with a link
to a page of prices that is still to be written. What a session costs the provider is not what a customer pays, so no
per-minute figure, payer or cap belongs on this screen; where requests 4 to 7 above speak of showing a cost, read
"showing that live mode uses credit faster, and where to read more". The budget and the pause on quiet stay as
behaviour.

### 8. A typed turn inside a live session, and her spoken reply as text while she says it (18 December 2026)

A live session has two modes in the pilot, voice and text, and both are simulated. For either to be real:

- **A typed turn reaches her in the session under way.** In text mode the person types to Sophia without leaving the
  session. Today the page keeps the words on the page and a recording answers with its next recorded answer; nothing is
  sent. Needed: the session accepts a typed turn (the words, with the same `{ versionId, entrySha256, pins }` context as
  request 4) and treats it as a turn of the same conversation as the spoken ones, in order, with the same reply path.
  A typed turn counts as activity for the pause on quiet (request 6).
- **Her reply as text, as it is spoken.** In voice mode her words appear under her light while she says them. The pilot
  draws a recorded line word by word on the session's clock. Needed: the transcript of her reply as incremental events
  aligned with the audio (partial text, then a final event carrying the whole turn), so the page shows the words as
  they are said and reads the finished turn out once. In text mode the same reply is wanted as text without audio:
  switching mode must not start a second session or lose the conversation.
- **The person's spoken turns as text**, final only, so the one turn on the stage and the conversation card can show
  what was heard.

Switching mode is a client matter and needs nothing from the service, provided one session carries both kinds of turn.

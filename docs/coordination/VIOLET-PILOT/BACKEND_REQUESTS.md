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

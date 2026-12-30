# VP-08 · Studio loop · attempt 1

Branch `violet-pilot/all`. Goal: docs/missions/2026-12-16-violet-pilot/06_GOALS.md, "VP-08 · Studio loop".

## What is built

In a project with the pilot on, the room's lens bar offers **Converse** and **Build**. Build is the Studio loop
(`apps/studio/src/next/studio/`):

- **Version bar.** B1, B2, B3 as pills; the line "You are viewing B2 · approved: none" always names both. The version
  on screen is held by its id: a version that arrives later changes neither it nor the approved one. The first look is
  the approved version, else the newest there is at that moment.
- **Preview.** Each version in a frame whose address is the permit's own, checked by the Studio's `previewAddress`
  for exactly that version's checksums on the content origin. The frame is `sandbox=""` and `no-referrer`; its page is
  fixed at 1280 × 800 and scaled to its box. The frame's name carries the entry checksum.
- **Comment pins.** `{versionId, outputChecksum, elementId}` (`pins.ts`). A pin is *here* (drawn as a numbered marker
  above the frame), *elsewhere* ("on B1" while B2 is on screen, not drawn) or *stale* (same version, another
  checksum: said in words, not drawn, not moved, not asked from). Pins are kept per account and project on the device.
- **Comment column.** Each pin is the catalog's `PinNote`. A comment is placed by choosing an element in the preview
  or by name, then writing it.
- **Regenerate.** Asks for a new version from the pins on the version on screen. The old version stays and the two
  are shown side by side. Any two versions can be compared.
- **The way into the room** is today's dock ("Join the room"), which stays on the stage under the loop, and the
  room's chat. The pilot's own Room entrance pill and composer are not repeated here (see gaps).
- `docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md`: the three requests, and two smaller ones found on the way.

## Touches outside `src/next`

- `features/studio/viewer-state.ts`: `lensesShown` offers `build` where the pilot is on (the binding map's proposal).
- `features/studio/ProjectShell.tsx`: one lazy, build-guarded mount beside the room.
- `features/studio/LensSwitcher.tsx` (added in the review round): the bar draws the lenses offered (`lensesShown`)
  instead of all three. Under the vision flag that is all three as before; without it and without the pilot the bar is
  not drawn at all, so nothing changes with the pilot off.
- `vite.next.config.ts`, `fixtures/next-app.tsx`, `fixtures/next-studio.ts`, `fixtures/next-studio-data.ts`.

## Evidence, per step

Everything here was run against fixtures: **simulated**.

| Step | Here | With a local stack |
|---|---|---|
| Reading the design session and its versions | simulated (fixture API) | live (local): `getExploreSession` |
| Showing a version by permit and checksum | simulated (fixture content origin) | live (local): `mintExplorePreview`, `previewAddress` |
| Saving a comment's words against version and checksum | simulated (fixture API) | live (local): `saveExploreFeedback` |
| Element map, element picking, markers | simulated | simulated: nothing serves it (request 1) |
| The element a comment is pinned to | simulated, kept on the device | simulated (request 2) |
| Regenerate | simulated: unavailable in words, or a replay | simulated: unavailable in words (request 3) |

The three versions are **not recorded Finch output**: the repository holds none. They are three small pages of a
fictional Finch form written for the fixture (`fixtures/next-studio-data.ts`), with element ids stamped there.

## Checks

Unit: `src/next/studio/*.test.ts` (16), boundary and viewer-state tests. Browser: `e2e-next/studio.spec.ts` (12): the
named version is the framed one by checksum; a pin is saved against version and checksum, survives a reload and reads
"on B2" from B1; a changed checksum makes it stale; a script and an image in B1's page that try to leave the frame do
not run or load; an unavailable regenerate is said in words with the simulated label; a replayed B3 leaves B1
approved; flag off and preference off show today's Studio with no Build lens.

## Deviations from the coordinator's decisions

- **Displayed-view proof not bound.** The existing bridge (`bindPreviewFrame`, `fixedPreviewTarget`) needs scripts in
  the frame and the trusted shell. The pilot frames the permit's address with nothing allowed, so no script runs at
  all. The checksum guarantee is `previewAddress` refusing a permit for other checksums; the "this exact view is on
  screen" challenge is not asked before a comment is saved.
- **Where the loop is drawn.** The lens lives inside today's room, so the mount in `ProjectShell` watches the room
  for the Build lens and draws on the room's stage through a portal; a small sheet hides the stage's own centre
  meanwhile. (The first attempt also hid the Explore tab with that sheet; since the review the bar itself draws
  only the lenses offered.)
- **Two routes that do not exist are called.** The element map and the pinned revision (requests 1 and 3) are asked
  of the API by the paths proposed in the requests. On any deployment they answer 404 and the page says so.
- **Which design.** The session comes from an Explore result's address or from `?loop=<sessionId>`. Without either,
  Build says the project has no design open here yet.

## Known gaps

- No composer and no luminous Room pill on Build: today's dock and chat serve as both.
- Pins are the person's own, on one device, per design; other people's comments are not shown; a pin cannot be resolved or deleted.
- On a phone the frame is small (the fixed page scaled down), so elements are chosen by name more easily than by touch.
- While Build is the lens, the people's tiles and captions of a live call are hidden on that person's stage.
- Contrast not measured. `pnpm check` not run (no Docker). Story tests not added for the loop's own components.
- Approval and the Build handoff are VP-09.

## Independent review, 18 December 2026

Eleven findings on the first commit. What was done with each:

| # | Finding | Now |
|---|---|---|
| 1 | After no reply, the next press resent the first comment but pinned what the form held by then (another version, element, words); Regenerate named the wrong source the same way | Fixed. A press after no reply carries the open intent itself (`intent.ts`): that comment is sent under its key, against its own version and view, and that comment is pinned; what the form holds stays in the form. With the form closed, "Send that comment again" does it. Browser check with a lost reply (`feedback-lost`) |
| 2 | "Nothing was sent" on an unavailable Regenerate, though the request was made | Fixed: the page says the request was made and turned away, and that no version was made |
| 3 | The version on screen could jump to one that arrived later (a held id that was not there yet) | Fixed. What is held is always a version that is there (`heldAfter`); the answer to a Regenerate is shown only once the read that follows it has it. Unit and browser checks for a version arriving on its own |
| 4 | A new permit, and a reloaded frame, each time the window was looked at | Fixed: the permit is not asked again on focus or reconnect. When it runs out the frame gives way to words and "Show B2 again" |
| 5 | The Build tab's tip named key 3; the key was 2 | Fixed with 6 |
| 6 | Explore was only hidden by a sheet set by the lazy chunk, so it showed while the chunk loaded or if it failed | Fixed for the bar: it draws the lenses offered. **Stays:** while the loop's chunk loads, or if it fails to load, the Build lens shows today's "coming" words for Build |
| 7 | Pins of another design listed as "on a version no longer here" | Fixed: pins are kept per account, project and design. Pins kept under the first attempt's key are not read |
| 8 | Wrong causes in words | Fixed: a map that could not be read says so (not "not served"); a comment pressed before the membership is known is not sent and says why |
| 9 | A full store dropped the pin silently | Fixed: asked before sending; nothing is sent, the words stay, the page says why |
| 10 | Comment words stay in `localStorage` after sign-out or lock | **Stays.** Sign-out and the lock forget through `app/` modules the pilot may not edit, and the pilot is given no sign-out moment on Build. Another account never reads them (the key carries the account) |
| 11 | In fixed preview mode no version can be shown | **Confirmed by reading, stays.** `previewAddress` accepts only `/v1/previews/<id>/index.html` on the content origin; a fixed-mode permit names `/preview/entry` (`fixedPreviewAddresses`), which needs the trusted shell and scripts in the frame. On a deployment in fixed mode every version reads "This version cannot be shown here" |

Checks changed with it: the frame test also asserts what the host itself guarantees (no `allow`, `name`,
`allowfullscreen` or `srcdoc`), a second one serves the recorded page without its own policy and shows that the host's
frame alone still lets nothing run; the policy filter no longer depends on letter case; the pilot-off check fails if the
loop's chunk is fetched or its mark set for a person who has not turned the pilot on.

Seen while running: `e2e-next/room-entry.spec.ts:41` failed at its last line in two of four full runs of the suite on
this machine and passed alone and in the other two. Not looked into here.

## Candidate: Sophia on the Build stage and working live with her, 18 December 2026

Asked for after the first look at the loop: it did not show where Sophia is invoked, nor how a "cooperation mode" to
iterate live with her is entered.

### What is built (`src/next/studio/coop/`, `Side.tsx`, `Tell.tsx`, `tell.ts`)

- **Sophia's card** leads the column beside the stage: her light (the paper orb, small), and one line saying what she
  is doing for this design ("Sophia is here · B2 on screen", "Sophia is making B3 from 1 comment", "B3 is ready · B2 on
  screen").
- **"Work live with Sophia"**, the one glowing control. The press opens the terms in place, before anything starts:
  what it is, cost a minute, who pays, the session's budget, the pause on quiet, what is left under the month's cap,
  with **Start** and **Not now**.
- **The session**: her light in `speak`, `listen` or `work`; what she says as a caption; the clock toward the budget
  with the cost so far; a microphone line that says it is simulated; Pause and End; the pause after 45 s of quiet with
  Resume; the end at the budget, in words.
- **A spoken pin**: she proposes a pin on an element. It stands in her card as a pending note with "Pin it" and
  "Dismiss". Nothing is pinned without the confirm, and it can be confirmed only on the render she proposed it about.
- **A background edit**: a strip over the stage says she is editing and that the version on screen stays; when her
  version is there it is offered ("Compare", "View B3") and never shown by arriving. The viewed and approved versions
  keep the guarantees of the first build.
- **"Tell Sophia"** under the comments.
- **In the room's call** the card says so and has "Back to the room" (it presses the room's own Converse tab).

### Simulated, and live

Everything of the session is **simulated** and says so on screen: the terms, what she says, the proposal, the clock and
cost, and the edit (the same replayed B3 as Regenerate). No voice model runs, `getUserMedia` is never called, no call
is joined. The session is read from `GET …/explore/sessions/{id}/cooperation`, which only the fixture answers; on any
real deployment the card says "Working live with Sophia is not served here yet" and offers no way in.

Live locally, as before: a confirmed proposal is saved as the person's comment through the feedback client. "Tell
Sophia" uses only the browser.

### Deviations

1. **"Tell Sophia" does not send.** `useRoomChatSend` needs the room's live exchange, its snapshot and its draft
   state, none of which the mount has, and a typed turn reaches Sophia only inside a call. So the words go to the
   room's chat as a draft without a recipient (the tab's draft store, as Room entry does) and the page loads again
   with the chat open on them, the loop still beside it. It refuses in words, and keeps the words typed, while in a
   call or joining one (the load would end it), when the chat already holds a draft, and while anything on the page
   would be lost by the load: a comment being saved, a comment written and not pinned, a question of the page not
   answered, a live session or its terms, a proposal of hers not answered. The note says the version and pins do not
   travel with the words.
2. **A page load** is how the chat picks the draft up: the room reads its draft only as it opens.
3. **The proposal stands in Sophia's card**, not in the comment list: there it was below the fold at the moment she
   says it.
4. **One more prop through `ProjectShell.tsx`** (`inCall`), for the in-call line. It is the shell's own meaning of
   being in a call (`callOn`: live, reconnecting, joining), plus rejoining, plus a call kept in another project. The
   instant between "join on open" being asked and the room starting to join is not in it: the shell's body does not
   carry that.
5. **No token added.** The card, the pill and the strip use the tokens Home already has.

### Gaps

- In the room's call on Build, the people's tiles and captions are still hidden; only the dock and the card's line say
  a call is on.
- The proposed pin is not drawn on the frame before it is confirmed.
- Paused time is not costed in the recording; whether a real session bills standby is for the duplex experiment.
- A session does not survive a reload. "Tell Sophia" still reloads the page, and so refuses while a session is on.
- On a phone Sophia's card comes after the frame, so the way in is one scroll down.
- The light's modes look alike on paper in the pilot (`orb.css` draws the orb at rest); the mode is set and tested,
  not yet distinct to the eye.
- No stories.

### After the review of `8d30149`

Nine findings, all taken.

- **The edit never writes.** The scripted edit used to ask for a version under a fresh key. It now only reads `GET
  …/explore/sessions/{id}/cooperation/edit` (fixture alone; 404 says none is served, any other failure says the
  outcome could not be read and that nothing on screen changed). With no comment pinned she says she is changing
  nothing and no edit starts. The read is aborted on unmount; End while she edits says the edit stopped with the
  session.
- **The recording plays once.** A session started again continues where the last one stopped: a confirmed proposal is
  not proposed again and a second version is not asked for.
- **Ending settles everything**: the strip, her line and her light return to rest on End and on the budget.
- **The clock** is monotonic and takes a last step on Pause and End.
- **Focus**: the terms' heading on opening, the session's state line on Start, the pill again on Not now, End and the
  budget. Her caption is a polite live region.
- **A ready strip without its version** says the version is not in the list and can be dismissed.
- **A proposal that cannot be pinned says why**: shown about another version, or this version has no element map.
- **A cooperation read that stops answering mid-session** ends the session in words.
- **"Tell Sophia"**: see deviations 1 and 4.

Not held by a test: the last clock step on Pause and End and the monotonic clock; the ready strip without its version;
"Tell Sophia" while reconnecting or joining (the expression in `ProjectShell.tsx` is asserted, the live call is driven).

Found on the way, in Room entry: see `VP-07-attempt-1.md`, "Back before the room's look has loaded".

## After the comment on the terms (18 December 2026)

The terms shown before a live session are now one note: "Live mode uses credit faster", with the place for a link to a
page of prices (`COOP_MORE_HREF` in `coop/words.ts`, null until that page exists; the note says a page is coming). No
price, payer or cap is on screen anywhere, the clock shows time only, and the fixture carries no price. The figures
earlier sections of this handoff mention are gone from the product and stay here only as history. The 20 minute budget
and the 45 s pause on quiet still act, and are said when they happen.

## Live mode in focus (18 December 2026)

After two more comments on the candidate: live mode should put the design in full focus with Sophia's animated orb at
the bottom and only the last conversation turn in view, and her progress should be a small element that shows the main
update, each next one over the last, both expandable into a card beside the design.

### What changed

- **Focus layout** (`Body.tsx`, `live.css`). From Start until the session ends, the column (Sophia's card, Brief,
  Comments, Tell Sophia) stands back and the viewed version's frame is alone and centred in the loop's area, sized by
  a container query to the height that is left, with its caption and the version bar unchanged. Pin markers stay. End,
  the budget and a session that stops being served restore the layout with pins and versions as they were. The column
  is hidden, not unmounted, so words typed in it before the session are still there after it.
- **Sophia at the foot of the stage** (`coop/Focus.tsx`): one light bar, her orb in its centre with a ring that shows
  what her voice is doing (slow while she listens, quick while she speaks, a turning arc while she thinks or works,
  still when paused), the session on one side (state, Simulated, the time alone, "Microphone not used", Pause or
  Resume, End) and the talk on the other. The loop's root ends above the room's dock, and on a phone above its corner,
  so the bar is never on either.
- **Last turn only** (`coop/talk.ts`). Exactly one turn is on the stage, hers or the person's, in a polite live
  region; the same words by the same voice are not said twice. "Show the conversation" opens the whole talk as a card
  beside the design, where the column was; the frame makes room. On a phone the card is a sheet over the lower stage.
- **Her progress as one small element** (`coop/Progress.tsx`): on the frame's top edge, with Simulated, showing only
  her latest step, then what the edit came to; a version she made is offered inside it (Compare, View) and never
  shown by arriving. Its expand control turns it into a card with every step and its time. The two cards stack in one
  column, conversation above activity. The words for stopped, unavailable, unknown outcome and a missing version are
  the ones from the review, inside this element and its card.
- **A spoken proposal** stands with her last turn (Pin it, Dismiss) and is drawn on the frame as a dashed, hollow
  marker with a dashed outline of the element, only where it could be pinned. It is not a pin until confirmed.
- **Keyboard**: Start puts focus on the bar's state line, the end of a session on the way in again; opening a card
  moves focus to its heading, closing it returns focus to what opened it (or to the state line if that is gone); Esc
  closes the card opened last and never ends the session.
- **Reduced motion**: every entrance is a fade and no ring moves.
- Three motion tokens were added for the rings (`motion.duration.orbListen`, `orbSpeak`, `orbWork`).

### Simulated

Everything a session says or does is still the recording in `fixtures/next-studio-data.ts`. It gained two turns of
"the person" (labelled simulated on the stage and inside the card) and three steps of her work. No voice model runs,
no microphone is asked for, no call is joined, nothing is written by the recording, and no price is on screen.

### Deviations

1. The frame in focus is as large as it was beside the column, not larger, on a laptop screen (880 px wide at 1440
   by 900 in both): the frame is bounded by height, and Sophia's bar needs some of it. Focus comes from the design
   being alone and centred. To give that height back the loop's root reaches 12 px nearer the dock while live
   (`studio-room.css`), and the frame and the loop have less padding. On a taller or wider window it grows.
2. While she proposes a pin, the bar grows by one row and the frame gives it that height.
3. "Tell Sophia" is not on the stage during a session, so its refusal "End the session first" can no longer be
   reached from the page; the rule stays in `tell.ts` under its unit test.
4. The time is shown alone, without the budget beside it, as asked. The budget still ends the session in words.

### Gaps

- The engine's own orb is at rest in the pilot (`theme/orb.css`), so what her voice is doing is drawn by the ring
  around it, not by the orb itself.
- On a phone, a tall bar (a proposal, or her element in two rows) lies over the bottom of the frame until the stage
  is scrolled, and an open sheet covers most of the frame: the stage there is about 530 px tall.
- Her element rides on the frame's top edge only where the frame is wide enough for it beside the caption (a stage
  480 px tall for a step, 530 px for a version offered); below that it is a row of its own over the frame, and the
  frame gives it that height.
- Not held by a test: the turn of the ring itself (only its mode and that it is still under reduced motion); the
  conversation card's scroll to the newest turn; the cap of 200 kept turns in the page (unit test only).

## Voice mode and text mode (18 December 2026)

After the comment on the live stage: by voice the orb takes the focus and the text box is gone, her words stream in
under the orb and fade when the next stream comes, with an icon to the whole conversation; by text the box takes the
focus and the orb stays small at its side, saying "Click to activate voice mode" on hover.

### What changed

- **Two modes of one session** (`coop/mode.ts`, `use-coop.ts`). `mode` is `voice` or `text`, starts as `voice` at
  every Start, and is only how the bar is drawn: changing it does not touch the session, its clock, the talk, the
  pins, her proposal or her work. `data-mode` on the bar says which is on.
- **Voice** (`coop/Focus.tsx`, `coop/Said.tsx`). The bar's centre is her light at 72 px (48 px before; 48 px on a
  phone), standing 12 px out of the bar over the gap under the design and never on the design, with the rings of
  listening, speaking, thinking and working around it as before. There is no text box. Under the light is the one
  turn: her line comes in word by word on the session's clock (250 ms of quiet, then a word every 120 ms), so a pause
  stops it mid-line. The whole line is in the page from its first word and only its unseen words are transparent, so
  the polite live region reads the turn once, when it changes, never word by word. When the next turn begins the one
  before fades out over the same lines and is removed; at rest exactly one is there. What the person says in the
  recording shows in the same place, whole, labelled "You · simulated".
- **Text** (`coop/Type.tsx`). The box "Message Sophia" stands where the light was and takes the keyboard on entering.
  Her light is 40 px at its start, a button named "Activate voice mode" whose tip "Click to activate voice mode"
  shows on hover and on keyboard focus (`aria-describedby`); click, Enter or Space goes back to voice. Above the box
  is only the last turn, whole. Enter sends, Shift+Enter is a new line, nothing typed sends nothing, and a message
  holds 4,000 characters as on Home. What is in the box is kept across a change of mode.
- **A typed message** becomes the person's turn on this page ("You", not "simulated": it is theirs) and the recording
  answers 900 ms of live time later with its next recorded answer (`replies` in the fixture), then with one line
  saying it has no more. No request is made and nothing is written; the note under the box says "Simulated: your
  message stays on this page". Typing is speaking: it breaks the quiet, and a paused session goes on.
- **The controls** are one quiet group at the bar's end in both modes: "Type instead" (voice only, an icon with its
  name as a tip), the icon that opens the whole conversation beside the design, Pause or Resume, End. What the session
  is stays at the bar's start: its state line, Simulated, the time, "Microphone not used".
- **Focus.** Start puts the keyboard on the state line, as before. To text: the box. To voice: "Type instead". Esc
  closes an open card and does nothing else in either mode.
- **Reduced motion.** Her line is there whole as the turn begins, no turn fades out over another, no ring moves and
  no word has a transition.
- **Phone.** By voice: the light centred, her words under it, then one row with the session's state and the four
  controls. By text: the box across the bar with the small light at its start and Send at its end.

### Simulated

All of it. No voice model runs, no microphone is asked for, no call is joined. A typed message goes nowhere, and the
answers to it are recorded lines that do not read what was typed (the first says so). No price is on screen.

### Deviations

1. **The recording's answer to a typed message is not "its next scripted line".** The script's lines are tied to
   moments of the session (the proposal at 6 s, the edit at 12 s); pulling the next one forward on a typed message
   would say "Pin it here?" with no proposal, or skip the edit. The recording has a separate short list of answers
   for typed messages instead.
2. **The conversation icon is with the controls, not beside the words.** Beside the words it made the words' row
   taller and pushed them off the light's centre; with the controls it is in the same place in both modes.
   "Type instead" comes before it so that nothing moves under the pointer when the mode changes.
3. **In focus the design is a little smaller than it was beside the column on a short screen** (about 93% of its
   width at 1280 by 800), because a light that is the focus with words under it needs about 30 px more than a
   one-line bar, and the light is not allowed to lie on the design. The e2e check that asked for "no smaller" now asks
   for nine tenths and that her light is under the frame. With a proposal waiting, and in text mode, the bar is
   taller still (deviation 2 of the section above).
4. **The length cap is the box's own `maxlength`** (4,000): a longer paste is cut by the browser, without the "over
   by" line Home's composer shows.
5. `TALK_OPEN` now reads "The conversation is open." (it is over the bar, not beside the design, on a phone), and on
   a phone the bar does not say it at all: the sheet is right above.

### Gaps

- The streaming is word by word on a 250 ms clock step, so two or three words arrive per step; a real transcript
  would come at the pace of her voice (BACKEND_REQUESTS.md, request 8).
- On a phone, text mode with a proposal waiting is the tallest the bar gets (about 330 px) and lies over the lower
  half of the frame until the proposal is answered.
- The tips do not close on Esc while the pointer stays over the control.
- A recorded answer to a typed message that was due when a session ended is not said in the next session.
- Not held by a test: the fade of the previous turn as an animation (only that it is gone at rest and absent under
  reduced motion); that the draft in the box survives a change of mode.

## Activity as a state line, and the voice bar tidied (18 December 2026)

After the comment on the activity card: by default only Sophia's current state in clear words with an icon and no
time; a press opens it as a card, which should look better than the list of timestamps it was.

### What changed

- **Steps have a kind** (`coop/script.ts`, `coop/talk.ts`). A `step` beat of the recording says what it `does`:
  `reading`, `editing` or `checking` (`editing` where it names none). `progressNow` gives the element its words and
  the kind of sign in front of them; an edit that ended adds `ready`, `stopped` and `unavailable` (a version that
  could not be made, could not be read, or is no longer here). `activity` returns rows with a kind and a state
  (`done`, `now`, `end`) in order and with no time; before her first step the row she is on is "Starting B3".
- **Collapsed, the default** (`coop/Progress.tsx`). One small element: a round mark with the state's sign, her state
  in words, a chevron. The words with their sign are a single button named "Sophia's activity: (state). Show all".
  "Simulated" stays beside it as a quiet word. With a version ready, Compare and View B3 stand next to the button,
  never inside it. Nothing opens the card but a press, and a session that starts closes it (`coop/use-cards.ts`).
- **Expanded** (`coop/Cards.tsx`). A line of marks joined by a thin line: finished steps are quiet with a tick, the
  step she is on has a violet mark with a slow breath around it (still under reduced motion) and `aria-current`,
  and the last row says what the edit came to and carries Compare / View B3 or Dismiss. No row has a time. Each row
  says "Done", "Now" or "Then" to a screen reader. Where the card is too short the newest row is the one in view.
  With both cards open the conversation gives way first, so the activity keeps its whole height.
- **Signs** (`coop/icons.tsx`): six drawn for the pilot in its line style, `currentColor`, no dependency.
- **Voice bar** (`live.css`). Her light is 56 px (72 px before) and whole inside the bar: its widest ring ends just
  inside the bar’s top edge. Her words are one centred block right under it, as wide as the whole turn from its
  first word, so no word moves as the rest come in; a long turn wraps at 520 px.
- **Text mode.** The tip "Click to activate voice mode" opens under the small light, over the bar's empty corner on
  a desktop and over the quiet note on a phone, and no longer over what she proposes.

### Frame width in focus

Measured, frame width at rest and live by voice with one line of words: 1440 by 900, 880 px and 822 px (93%);
1280 by 800, 720 px and 662 px (92%). The bar is 100 px tall. The e2e bound is 91% (it was 90%).

### Deviations

1. **Her light by voice is 56 px, not 72 px.** At 72 px with its ring inside the bar, the bar would take about 18 px
   more of the design's height. The e2e check that asked for 72 px, and for twice the size of the icon beside it,
   now asks for 56 px and 1.7 times.
2. **Finished steps show a tick, not the sign of their kind.** The kind's sign is on the step she is on and on how
   the edit ended; a column of ticks reads faster than a column of different signs.
3. **The frame did not get its full width back.** A light with words under it cannot be as low as a one-line bar.

### Gaps

- With a proposal waiting by voice the bar is 152 px and the frame 579 px wide at 1280 by 800.
- A turn longer than one line makes the bar one line taller while it is on the stage.
- Not held by a test: the breath around the current mark as an animation; the connecting line; the tip's place on a
  phone.

## Review of the modes: ten findings fixed (18 December 2026)

An independent review of `94cb0c3..cb4006b` found ten things. All ten are fixed in one commit. Everything stays
simulated: the session is a recording, nothing is sent, no microphone is used.

### What changed

1. **Long text.** The turn on the stage is three lines at most, in either mode. A word with no break in it breaks
   anywhere. A turn that is cut shows "The rest is in the conversation" under it, which opens the Conversation
   card where the turn is whole. The box and the turns take the direction of their text (`dir="auto"`).
2. **Turns that land close together.** What is read out is no longer the turn drawn but a list beside it
   (`Heard` in `coop/Said.tsx`): each turn is added once, whole. So a line of hers that falls due in the same step
   as a typed message is read out, then the message, and both are in the conversation in that order. A line of
   hers (a recorded line, an answer to what was typed, her line about a version) never cuts the line she is still
   saying: it waits for that line's last word (`freeAt` in `coop/talk.ts`). This is the same by voice and by text.
3. **Closing a card.** The keyboard goes back to what opened the card only if it was inside the card. Esc while
   typing leaves the keyboard in the box with what is in it.
4. **Conversation card.** The recording's "You" lines say "You · simulated", as on the stage; typed ones say "You".
   The note reads: "Lines marked simulated are the recording's. What you type is yours: it stays on this page and
   is sent nowhere."
5. **"B3 is ready".** Her line about a version is placed at the session time it lands, after anything said while
   the version was being read.
6. **Back to voice.** A word once shown stays shown: a line seen whole by text is whole by voice.
7. **Controls on a narrower window.** The bar's two sides are equal and each keeps 245 px, which its controls need
   at their widest; the focus between them gives way instead. Checked at 1024, 1100, 1180, 1280 and 1440 wide, by
   voice, paused and by text, and at 390. The bar's most is 1156 px (1120 px before) so that the focus keeps its
   600 px on a wide window. "Microphone not used" has a line of its own at every width.
8. **Her activity element.** Its status region holds her state's words alone. The button, the Simulated word and
   Compare / View are outside it.
9. **A comment being placed.** While a session is live nothing on the design can be picked. The comment waits with
   its element and its words, and is there again after End.
10. **Conversation list.** Each turn has its own number, used as its key, and the card scrolls to the newest turn
    by which turn it is, so it still does once the list is full (200 turns).

### Tests

Assertions the review called unable to fail are now real: what is read out is counted through a
`MutationObserver` on the live bar (one entry for each turn added, and for any change inside what was read); a
turn fading is recorded by the same observer instead of being looked for after it has gone; focus after Esc and
the draft surviving a change of mode are asserted; "nothing is sent" also listens for every `fetch`, XHR, beacon,
event source and web socket the page makes and compares both browser stores before and after; "no microphone"
also counts permission queries, device listing, and any recorder, recogniser or audio context made.

The fixture has one new switch, `edit-slow`: her version is read two seconds after it is asked for.

### Deviations

1. **The bar is 36 px wider on a wide window** (1156 px, was 1120 px), so that the controls fit beside a 600 px
   focus without spilling.
2. **Her line about a version, and her line as an edit starts, wait for her last word** like her other lines. The
   review asked this of answers only.

### Gaps

- A turn already partly said that is hidden behind the Conversation card and shown again by voice goes on from the
  clock, not from "whole".
- Not checked with a screen reader: that one added list item is one announcement is the browser's contract, and
  the test counts the items, not speech.
- A long turn with a proposal waiting makes the bar tall on a phone (about half the screen).
- Right-to-left text is marked `dir="auto"` and not otherwise tested.

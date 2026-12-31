# Violet pilot · backend requests

Written in VP-08 (Studio loop) for the Design-to-Build mission. **The pilot builds none of this.** Each request names
the behaviour a person would see once it is served, and what the pilot does today in its place. Everything the pilot
does in their place is simulated and says so on screen.

What is connected by now, and where in the code each of these is plugged in: [FRONT_TO_BACK.md](FRONT_TO_BACK.md).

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

## Approval and the Build report (VP-09, 18 December 2026)

Approval and the handoff use routes that exist: `sendExploreApproval` records one exact version, the Build record of an
approval is read with `getAvailableBuildDestination`, and the handoff is the `exports` action of `sendBuildAction`.
Two things the report needs are served nowhere; the pilot simulates the first on its fixture page and does without the
second.

### 9. The run of a Build as ordered events

- **What the person gets.** The report moves from «Handed over» to «Building» to «Returned» to «Checked» while they
  look at it, and says when a builder claims to have finished before anything came back.
- **Today.** The Build record changes only when someone reports a return or a check; nothing says that a builder
  accepted the handoff, started, or says it is done. The page reads the record again every twenty seconds once a
  handoff exists.
- **Needed.** Per approval, a stream (or a read `?after=<seq>`) of events with a sequence number from 1 with none
  missing: `accepted`, `started`, `provider_done`, `returned`, `checked`. A whole-run read for after a gap. The events
  are prompts only: the page marks a stage done from the Build record alone, so an event never has to be trusted as a
  result. The pilot's fixture answers `GET …/handoff/{approvalId}/events?after=N` and `&snapshot=1`; any shape with
  the same guarantees will do.
- **Also wanted on the record:** when the handoff, each return and each check were recorded, so a stage can say when.

### 10. A Build's stage as something Home can show

- **What the person gets.** On Home, a card for each Build of theirs that is out or just came back, on any device.
- **Today.** Home is built from needs (`/api/v1/me/needs`), and no need speaks of a Build. The pilot's card knows only
  the handoff made from the same browser, kept in that browser.
- **Needed.** Either a need kind for «a Build you handed over changed stage» carrying the project, the design session
  and the approval, or a per-person read of open Builds with the same three identifiers.

### 11. Who builds an approved version

- **What the person gets.** Before approving and before handing over: which resource will build it, whose it is, how
  much of a subscription's window is left and when it resets, and where the work runs (cloud, an owner's computer, a
  virtual machine). The same is kept on the card and in the Build report.
- **Today.** Nothing names a Build's resource. The record of a handoff says only `transport: manual_owner_codex` (an
  owner's own Codex, by hand, in their checkout), and only after the handoff. The native resource catalog
  (`/api/v1/projects/{id}/native-resources`) gives a resource's tool and owner but is not tied to a Build, carries no
  quota and no execution environment; the Studio's quota observations (`sophia.capacity.observation.v1`) are served by
  no route (Resources passes an empty list).
- **Needed.** Per design session (and, once handed over, per approval): the resource chosen or `null` while none is,
  with its tool, whether it is a subscription, its owner (label, `isYou`), the quota window that will be charged
  (percent left, reset time, both nullable) and the execution environment (`cloud`, `owner_computer`, `vm`). The
  pilot's fixture answers `GET …/explore/sessions/{sessionId}/build-resource`; any shape with these facts will do. No
  price is wanted: a quota is a share of the subscription's own window.
- **Open for the owner.** Whether a spent quota should hold the handoff. The pilot only warns.

### Also for «What changed»

The report's «What B2 changes» is drawn from the version's own summary and, where element maps exist (request 1), from
which elements are new, moved, resized or gone between a version and its parent. What the *Build* changed in the
repository, said from component up to page instead of as commits, has no record: it would need the return to carry a
short structured list (level, name, changes) written by the builder and kept with the return.

## Research as it happens (21 December 2026)

The Studio's research card can list each search and each page as Sophia opens it. The pilot's fixture page answers the
read below; no API serves it, and the card shows it only where the build sets `VITE_SOPHIA_LIVE_SOURCES=1`.

### 12. A research task's steps

- **What the person gets.** While she researches, a row for each search and each page: under way, then its title and how
  much of it was read, or why it brought nothing. When the report is out, which of them it cites.
- **Today.** The card says «3 of 8 reads · 2 of 5 searches», read every 15 seconds. The sources are listed only once the
  report is published (`GET /api/v1/artifacts/{id}/versions/{id}/sources`).
- **What the records already hold**, read in the migrations and not run: `research_reservations` keeps every search and
  read with its state, its `query` or `target_url` and when it began (0024, 0025), and members may read it;
  `source_provenance` keeps what each brought, by its reservation, with title, address and coverage (0024, 0027); the
  source is written for the whole project and eligible from the start (`put_text_source`, 0012). No migration seems
  needed.
- **Needed.** `GET /api/v1/projects/{id}/native-tasks/{id}/steps`, members only, in the order they began:
  `{ steps: [{ id, kind: 'search' | 'read', state: 'under_way' | 'done' | 'failed', query, url, sourceId, title,
  coverage, results, originHttpStatus, startedAt }], thinking }`. `thinking` is true while a model call is reserved and
  no search or read is. Any shape with these facts will do.
- **How often it is read.** Every 2 seconds while the task runs and the tab is in sight, every 8 after a failure, and
  once more when it ends; for a task that ended before, only when the person asks. An event in the project's stream when
  a step begins or ends would take the place of the polling.
- **Open for the owner.** Whether a search's own words are shown to every member (they are the agent's, drawn from the
  question every member can already read). A withdrawn source must leave this list as it leaves the report's.

## Asking from the project's map (21 December 2026)

The Studio can draw a project as a map (`docs/plans/project-map.md`). Everything on it is read from what the API serves
today, except the question asked there and her reading of the project's own records. The pilot's fixture page answers
both; the ordinary build has no map (`VITE_SOPHIA_MAP`).

### 13. A question that begins a research

- **What the person gets.** They write a question over the map and press Enter. Her research appears where its report
  will stand, reads the project's own reports in their places, then pages around it, and turns into the report.
- **Today.** A person's question reaches Sophia in a conversation or in the room, and she decides whether to research.
  No route begins one from a question alone.
- **Needed.** `POST /api/v1/projects/{id}/research`, editors and admins, with an `Idempotency-Key`:
  `{ question, goalId: string | null }` → `{ taskId }`. The task then arrives in the snapshot as any other research, with
  its `goalId` when it was asked inside a goal. The same key again answers with the same task: the map sends it again
  after no reply, and says in words why when it is refused.
- **And in request 12's steps.** When what she reads is a record of the project, `sourceId` and `title` from the moment
  the read begins, and `sourceId` the same one the report's version carries. That is what tells the map which piece she
  is on; without it the read is a row in the list and nothing moves on the map.
- **Open for the owner.** Whether a question typed here spends from the same allowance as one asked in the room, and how
  many may run at once in a project.

## Made on the board of the room (24 December 2026)

What Sophia makes for a project is made on the board of its room (`docs/plans/made-on-the-board.md`): what was asked is there, and becomes the
page, the report or the prototype before whoever is in the room. The pilot's fixture page answers it, and the board says
«Simulated»; the ordinary build has none of it (`VITE_SOPHIA_MAKINGS`).

### 14. What she makes, step by step

- **What the person gets.** Which step it is at, for how long, what it looks like so far, and in the end the thing itself,
  or where it stopped, why, and what trying again takes. They ask for a change at one part of it, and see who else is
  looking at which part.
- **Today.** `NativeTaskDetail.design` has the state, the reason and whether the owner's approval allows another try, and
  the Studio maps all of that already (`map/make/making.ts`, `fromDesign`). What is missing is below.
- **Needed.** `GET /api/v1/projects/{id}/makings`, members only: per thing, what was asked as separate lines, its
  standing and step, `beganAt`, `endedAt` and `heardAt`, its leaves (`{ id, label, picture, text, opens }`: a page has one, a
  report its pages, a prototype its screens) and how large one is, its parts (`{ id, leaf, label, x, y, w, h, line }`, as
  fractions of the leaf), and the leaves of every version before. Then `POST …/makings/{id}/start`, `/stop` and
  `/notes` (`{ place, text }`), editors and admins, with an `Idempotency-Key`. Two more, the same way: `/lines`
  (`{ line, text }`; `line` null adds one, `text` null takes one out), only while it isn't being made, and `/approve`
  (`{ version, criteria }`), refused with `version_conflict` when another version is there by then; after it the version is one of
  the project's reports, `approved` says which and by whom, and `kept` names the report. `may` says whether this person can
  approve, or who does. `/notes` takes a `kind`: a `change` makes a version, a `comment` only stays.
- **For a report**, what she reads as she reads it (`{ id, name, leaf }`; `leaf` once a page cites it). That is request 12, with
  the page added. Its pages can come from the PDF there already is of it.
- **For a prototype**, what leads from one screen to another (`{ id, from, to, label, x, y, w, h }`): its links, with where
  each is on the screen. Each screen has its own address on the content origin.
- **What the records already hold**, read in the code and not run: the renders of a design in the making are kept with
  their hashes, and are read only by the runtime (`/v1/runtime/design/capture`). Showing one to the project's members is
  what lets them see it take shape. The parts come with request 1 (a stable id on every element).
- **Not asked for.** A part of the way, or an estimate. No record has one, and the board never draws one.
- **Who points at what** is the room's own to carry, as reactions and hands are: a message on the call's data channel from
  the person's own page. Nothing is stored.
- **Open for the owner.** Whether half-made renders may be seen by every member; whether a change asked here spends from
  the same allowance as the first; and who may stop what somebody else began.

## The call, wherever one goes (24 December 2026)

What goes on in the call is said at the foot of every place, and what is shared goes to the board of the room (`docs/plans/call-thread.md`). It
runs over what the room has today, but for one new packet between the people in the call.

### 15. Pointing at a shared screen

- **What the person gets.** They press a place of a screen someone shares, and everyone sees their name there for nine seconds. Whoever shares sees it
  in the small window over their own.
- **Today.** Reactions (`sophia.reaction.v1`) and hands (`sophia.hand.v1`) go the same way, from one page to the rest.
- **Needed.** Nothing from the API. A third topic, `sophia.point.v1`, reliable, from a member's page to everyone in the call: `{ on, x, y }`, where `on` is the
  identity of whoever shares and `x`, `y` are parts of the picture from 0 to 1; or `null` for no more. It is said at most every 120 ms, kept by the sender the
  SFU authenticated, and heard only from a member. The code of it is `apps/studio/src/features/voice/point-signal.ts`, with its tests. Nothing is stored.
- **Open for the owner.** Whether a third topic is wanted, or one for all that is said between the pages; and whether a guest, whose token has no data
  grant, should be able to point.
- **Not asked for.** What is on the screen. The packet says where, never what.

### 16. Whether her leave to look ends with the screen

- **What the person gets.** They stop sharing and know that Sophia sees nothing more of theirs until they say so again.
- **Today.** `look` keeps an identity and a source (0013), and only `stop_looking`, or the end of the exchange, takes them away. The bridge subscribes to whatever
  that person publishes next from that source (`rtc.ts`, `watch`). So another window shared later is seen without another press. On the pilot the foot says
  so: «Sophia will see what you share next», with Stop looking beside it. Today's app goes on saying «Sophia sees your screen».
- **Open for the owner.** Whether it should end when the source is unpublished. Nothing of it was changed here.

## A person and Sophia, one to one (25 December 2026)

A person's own space is face to face with her (`docs/plans/personal-face-to-face.md`). What is written there, what she answers and the notes are the
API's of today. Two more things are drawn and work on the fixture page only (`fx=map,self=tonight`), simulated: in the app there is no Talk and nothing
she made, for `apps/studio/src/next/self/director.ts` has nobody in it.

### 17. Talking with her in one's own space

- **What the person gets.** They press Talk and speak; what each of them says is seen as it is said; they can mute themselves, cut in on her, and end it.
  Leaving the place ends it. If the microphone can't be heard, it says why and what to do.
- **Today.** Her voice is the room's: a session of a project, with people in it. The personal space takes words only (`POST /api/v1/personal/turns`).
- **Needed.** A talk that belongs to a person and to their space's epoch, with nobody else in it: begin, end, and a token for its sound. Each turn of it as the
  written ones are (`author`, `text`, `createdAt`, in one order with those), with when each word was said, so that it can be shown as it is heard; and
  how a turn ended (whole, or cut in on, and at which word). Erasing the space ends the talk and takes its turns.
- **So that little has to be read.** With each word heard, how sure it is, and what else it may have been, so that she asks for one word and not for all of it;
  a turn corrected by the person, by word, before she answers it, or in place of the one she answered; what was heard kept when a microphone or the
  connection goes, and the same turn gone on with; and the two or three things she says of the talk itself («There you are», «I can't hear you yet») in
  her own voice.
- **Said on the screen, and to be true.** «No recording was kept.» It is written on the page once a talk ends: the sound must not be stored.
- **The page's side is written** ([talking-alone.md](../../plans/talking-alone.md)), and nobody is behind it. What it has to hear and what it says back is in
  `apps/studio/src/next/self/talk/port.ts`, with no provider in it: whoever joins the service writes one function, `Opens`. It asks three things that weren't here. A turn that is written
  down is told under its id, with when it was said, so that it isn't seen twice. What the person asks to be done is handed to the page, which says what came of it before Sophia does. And
  what is written in the middle of a talk goes to the talk.
- **Open for the owner.** Whether a talk is spent from the same allowance as the written turns; how long one may last; and whether a person under a
  hold may begin one.

### 18. What she makes for one person

- **What the person gets.** A letter, a plan, a list or a picture that is theirs: they see it made, and what she is at in it; they stop it, and go on from there;
  they change a part, by asking or by hand; every version is kept, with who left it, and any can be gone back to; and where something couldn't be done, it says
  what, why, and what can be done now.
- **Today.** Builds and reports belong to a project and its members. Nothing made belongs to a person.
- **Needed.** `GET /api/v1/personal/things`, and what changes in them after a revision, as the turns have: per thing its kind, name, versions
  (`{ by, what, when }` and what it says), and what goes on in it now: a step in plain words, since when, and, where it stopped, why and whether it can go on.
  Then, with an `Idempotency-Key`: ask for one, stop, go on, change a part (`{ part, how }` or the words themselves), keep a version the person made, and forget it.
- **How it ends, when it doesn't end well.** Told apart, for each is another thing to do: it couldn't begin, it broke off (and what there is of it is kept), it broke off again, it was
  stopped, it is made and not saved, a change wasn't made (and it is as it was), there is no more today. One that broke off twice can be left to be
  finished by itself: tried again on the server, and told once it is there. One thrown away can be had back for a while.
- **Whose words are whose.** Each part of a text says which of the person's turns it comes from, or that it is her own idea. The page marks both, so it can't be
  guessed.
- **What was looked up says so.** A fact of it that comes from outside (a train's hour) has whether it was checked and when. Unchecked, it is drawn as unchecked.
- **Erasure** takes the things with the space, and their versions and files.
- **Open for the owner.** Which kinds there are first; whether a thing can be carried to a project as a note can; and what it spends.

### 19. Told that she answered, with the page closed

- **What the person gets.** They asked to be notified; they close the tab, and the notification still comes. Pressed, it opens their space at the answer.
- **Today.** The page itself waits for the answer (`GET /api/v1/personal/turns`), in the background too once they asked. Closed, nobody waits.
- **Needed.** Web push for the owner of a space: keep a browser's subscription, by account and device; send once a reply they asked for is answered or fails;
  drop it on sign-out, on erasure and when the browser refuses it. The message carries no words of the talk, only that there is an answer: it is read by whoever is near.
- **Open for the owner.** Whether it is wanted for the personal space alone, or with what a project needs of someone.

### 20. How a person likes what is made for them

- **What the person gets.** They choose once between two ways to have the same thing, and what Sophia makes after that starts there. They see what is known of it and from where, change it,
  forget it, and have any one thing another way.
- **Today.** Nothing of it is kept: the pilot has it for as long as the page is open. The builder's own guides (`sophia-web-finish-v1`, `aesthetic-routing`) already ask for references the person
  accepted, for a brand, and for what they accepted or refused before; the app has nowhere to give them.
- **Needed.** Of a person's own space and its epoch, a few plain facts and no free text: each with its value, what it was chosen for, and when. Read with the space; written only by the person's own
  press, with an `Idempotency-Key`; in their export, and gone with the erasure. What is made says which of them it started from.
- **Not the same thing.** A brand is a team's: kept with an organisation or a project, by whoever may, and what is made there starts from it. A person's taste never goes to a project, nor a brand to a
  personal space, unless they carry it.
- **Open for the owner.** Which facts there are (here, paper and writing); whether a picture, a logo or a page can be given as an example, where it is read and how long it is kept; and what leads where a brand
  and a person's taste meet.

### 21. Talking with her from Home

- **What the person gets.** They talk with Sophia from their Home, aloud or in writing, without going anywhere: it is the talk of their own space, seen there.
- **Today.** What is written there is sent and answered as in their own space. The voice is simulated (17), and so is what she makes (18).
- **Needed, beyond those.** One talk aloud that goes on as the person goes from their Home to their own space and back: the session is the person's, and not the page's; and it ends by itself where no page shows it.
- **What Home has, asked of her** («what's my schedule today?», «read me my notes», «about the checklist: send it by itself»). Simulated. With what she says would come which piece of Home it is of and, as she names
  it, which line: the piece by its kind, the line by the record it shows. Nothing of how it is drawn, and nothing the person's own page doesn't have already.
- **What she is asked to do** goes by the same operations the person's page has, as that person, one at a time. What can't be taken back, or others see, waits for a yes to that very thing; and she says it is done once
  the service has said so.
- **Open for the owner.** Whether she may know what is on that person's Home as she is asked about it: what waits on them, their day and their tasks, read as that person, for that talk only. Until that is said she
  doesn't, and nothing on Home says she does. And whether a yes said aloud is enough for what can't be taken back, or it has to be pressed: whoever is in the room can say it.

## Seen by the others, and on every device (26 December 2026)

### 22. A person's figure, and how a room looks to them

- **What the person gets.** They make a figure and sit at the table as it, and everyone in the room sees it, on whatever device either of them is.
- **Today.** In a call everyone sees everyone's: each page says its own to the others (`features/figure/told.ts`, a packet on its own topic, nothing in the API). It is kept in the browser it was made in
  (`features/figure/kept.ts`), and so is how they furnished a room (`features/map/set/kept-office.ts`). So on another device one has neither; and on Home, on Map and before joining, the others are their light.
- **Needed.** With the profile (`GET` and `PUT /api/v1/me/profile`), `figure`: `{ skin, hair, hairColour, top, colour, glasses, beard }` (`Look` in `features/figure/look.ts`: small numbers and a few
  names, no picture), or null for one's light. And wherever a member's name is given to the others today (the members, who is in the room), their `figure` beside it. How a room looks is five more of
  the same kind (`Office` in `features/map/set/office.ts`), by room, for that person.
- **Not asked for.** A picture, or anything measured from a face. A figure is chosen from what there is.
- **Open for the owner.** Whether a guest has one; whether a room looks the same to everyone, and then who may change it; and that the erasure of an account takes both.

## The day on Home (26 December 2026)

### 23. A person's calendar on their Home

- **What the person gets.** Home says what their day is: what is next, in how long, and the rest of it. Asked for it aloud, Sophia reads that same list (21).
- **Today, and no longer asked for.** All of each project's meetings are on Home: `sessions` in `GET /api/v1/projects/{id}/snapshot` has them, and Home reads that already. (This request asked for a read of its own for
  them; there is no need of one.)
- **Needed.** What isn't a project's: one read of the person's own meetings between two moments, `GET /api/v1/me/sessions?from=&to=` →
  `{ sessions: [{ id, projectId, projectTitle, title, startsAt, endsAt }] }`. The page asks from now to the end of the day where the person is, for the API doesn't know where that is.
- **With a calendar of theirs**, the same list with where each is from, and `projectId` null for what is no project's. Those are the person's alone: never in a project, nor shown to anyone in it.
- **Open for the owner.** Whether what is in a person's calendar is only read as it is asked for, or kept, and for how long; and whether Sophia may speak of it (21).

## Seen on the local stack (26 December 2026)

The pilot was walked on the real API, PostgreSQL, LiveKit and the rehearsing bridge ([on-the-real-stack.md](../../plans/on-the-real-stack.md)). These two are the backend's.

### 24. She is on her way, and not «unavailable»

- **What the person gets.** They let Sophia hear them, and the room says that she is coming until she is there.
- **Today.** From the moment the exchange is opened until the bridge's first report, `voiceOf` in `packages/persistence/src/exchange.ts` has no fresh presence of that room, and answers `unavailable`, «Sophia’s voice
  service is not reporting». So the first time in a room, or after 20 s with nobody there, everyone reads **«Sophia’s voice is unavailable»** and then she speaks. It lasts for as long as the bridge takes to join: 0.2 s
  on an idle machine, 8.6 s on a busy one.
- **Needed.** While the exchange was opened less than `PRESENCE_FRESH_SECONDS` ago and nothing of it has been reported, `voice: 'connecting'`. The room already has the words for that. After it, `unavailable` as now.
- **Why not on the page.** The snapshot doesn't say when the exchange was opened, so a page can't tell a bridge that is coming from one that is down, and guessing would leave «joining» up for ever.

### 25. A question said to a person, and not to an operator

- **What the person gets.** On Home, what waits on them is a question they understand at once.
- **Today.** A source review's decision asks «Start this source review? It reads 1 source against 1 criterion with an allowance of 0.5 USD.» It is stored as it is written, so Home shows it whole, in its largest letters.
- **Needed.** The question about what the work is for, which the plan has (`purpose`), and what it reads and costs apart, as facts: `question: 'Check what patients expect before we choose a booking tool?'` and
  `facts: ['Reads 1 source', 'Up to $0.50']`. The pilot has a place for facts under a question already.
- **Open for the owner.** The words. Whatever they are, they say what is spent before it is.

## At the table (27 December 2026)

One talk in which all of it is made and used ([one-table.md](../../plans/one-table.md)). It is built, and simulated on the fixture page (`self=table`). These are what the page would be told
for it to be real. Where the prototype `learn-without-breaks` already has a shape for it, that shape is asked for as it is.

### 26. What is on the table, and what goes on with it

- **What the person gets.** All that was made in a talk is there by its name, in every state it can be in, on every device; and what she is at goes on whatever else is said.
- **Needed.** One list of what was made with a person, each `{ id, kind, name, state, version, versions, madeFrom, step }`. `kind`: `explanation`, `lesson`, `ways`, `prototype`, `report`, `package`, `letter`, `week`.
  `state`: `making`, `ready`, `unfinished`, `failed`, with why, and what can be done. `madeFrom`: the one it came out of, for on the page the one becomes the other. `step`: what she is at just now, in a few plain
  words («is cutting the board», «Page 2 of 6»).
- **And as it goes**: `began`, `step`, `piece` (a part of it is there), `ready`, `broke`, `changed`, in their order, and the same again for a page that comes back.
- **Why the page needs `piece`.** A painting takes 30 seconds and a prototype three minutes. What is there of it is shown as it comes, and talk goes on over it.

### 27. An explanation, and all of its subject

- **Needed.** For a page: `title`, `lead`, the picture that moves, what is read off it (`reads: [{ name, is }]`) and what it rests on. For the subject: `parts: [{ id, name, state: 'done' | 'here' | 'next' }]`. Asking for
  a part is one write, the same as saying it.
- **As she speaks**, what each of her lines points at and sets (`SAY` with its `part` and `set`, as the prototype has it), so that her light is there as she says it.

### 28. Something that works: what it is used by, and where that is

- **What the person gets.** Whatever they can move by hand, Sophia can move too, and is seen to.
- **Needed.** `controls: [{ name, kind: 'value' | 'do', min, max, step, unit, options, start, does }]` and `shows: [{ key, what }]`, as the prototype’s plan has them. The page draws the controls.
- **Between the page and what runs in its frame**: `set(name, value)`, `do(name)` and, back, `now({ name: value })`. Nothing else goes either way. A lesson has the same, and its question with its answers, which of them
  is right, and why.
- **That it works is said once it was tried**, and what was put right is told (`check: { tried, repaired: [...], left: [...] }`): the page says «It sticks. The teeth are too wide, so I’m trimming them», and not only that
  it is ready.

### 29. The ways it could look

- **Needed.** Each as it comes, with a name and one line, and which of them she would take. The one that is chosen is kept as chosen, and the others too: another of them can be taken later, as a new version.

### 30. What she finds out meanwhile

- **Needed.** The question, how many pages there are to read and which she is at, those that could not be opened with why, and then the answer first, what follows from it, and each source. That it is ready is told once,
  between two parts of the talk, and shown until it is opened.

### 31. All that is needed to make it

- **Needed.** The files, each with a name and what it is, to be taken one by one or all together; and the words for a coding tool, to be copied. The page says that nothing was sent, so nothing may be.

### 32. What one brings

- **What the person gets.** A picture of theirs is on the table, and what is made can be made like it.
- **Today.** It stays on the page: its colour is worked out there, and nothing of it is sent. It is gone with the page.
- **Needed.** A place to keep a file of a person’s own, as private as their talk; and for her to be told that it is there, by its name. A link, a document and a repository are brought in the same way, as the prototype’s
  «Bring something» does.
- **Open for the owner.** Which kinds, how large, for how long, and whether she may look at one before she is asked to.

### 33. What is meant, by what is on the table

- **What the person gets.** They say it in their own words and as short as they like («make this one blue», «undo that», «a bit slower»), and she does just that, or says that she can’t.
- **Today.** The fixture page has a few rules of its own for it (`fixtures/table-says.ts`). They are there to try the table with, and not to be kept.
- **Needed.** With each turn she is told what is open, the pieces it has by their names (`parts: [{ id, name }]`), its controls with their values, its versions, and which piece the hand is on or was on last, with how long ago
  (`pointed: { thing, part, at }`). Back come the changes, in their order: `set(control, value)`, `paint(part, colour)`, `version(n)`, `open(thing)`, `close`.
- **Where it could be more than one**, `ask: { parts: [...] }`, and not a guess: the page brings each of them up as it asks.
- **Where it is none of that**, she says so and what she can do, and nothing on the table changes.

### 34. What was made from something, as that changes

- **What the person gets.** The sheets, the day and the letter are never behind the toy they were made from.
- **Needed.** `madeFrom` of request 26 with the version it was made from. When that one has another version, whatever was made from it is made again as a version of its own, by her, and is told as such: `changed`, with what it follows
  (`because: { thing, version }`) and a few words («Drawn again: 8 teeth»). What a person wrote themself in it stays as they wrote it.
- **Open for the owner.** What is made again by itself, and what is only offered: a letter that was already sent, or a day that others were told of, shouldn’t change on its own.

### 35. What she finds out, in what she made

- **Needed.** A finding can name what it is about (`about: { thing, part }`) and what she would do for it. On the page that thing comes beside what she read, and the change is a version, which can be undone.

### 36. A prototype in a frame, seen by the page

- **What the person gets.** The page takes the colours of what is open, whatever it is. A prototype that runs in a frame of its own can’t be looked at from outside, so with it the page stays white.
- **Needed.** From the frame, when it is drawn and when it changes, and no more than twice a second: a picture of itself of 36 by 36, or its two main colours (`looks: ['#4a86c8', '#c23b30']`). The page does the rest, as with
  any other. Nothing else of it goes out.

## Out of the table, and back to it (28 December 2026)

What the evening at the table also needs once it is about a trip, a card that goes to somebody, a page one brings, and the project’s room. Built, and simulated on the same fixture page.

### 37. Ways that are compared

- **What the person gets.** Two or three ways of doing something, side by side, by the same few questions. One is chosen with a press or by saying so, and the others are kept.
- **Needed.** `options: { asks: [text], of: [{ id, name, is: [text], tells }], from }`. `is` answers each of `asks`, in that order; `tells` marks the one answer that decides against it. Each as it comes, as in request 29.
- **`from` is said on the page**: where the hours, the prices and the snow come from and when they were read, or that nothing was looked up.

### 38. A trip, by the hour, and the sky there

- **Needed.** `trip: { stops: [{ at, name, does }], by, sky: [{ at, is, degrees }], from }`, with real times and their time zone. The page draws the rest: what one goes by is where the hour is, and it gets dark there when it does.
- **A picture of the way is no map.** The page says that Sophia made it. If a real map is wanted, that is a provider with its own terms, key and cost.
- **Open for the owner.** Which providers for timetables and weather; how old an answer may be before she reads it again.

### 39. Their calendar

- **What the person gets.** The week says on itself what it rests on. Without a calendar it says «This is only what you told me», with a way to connect it. Once it is connected, the days she reads come between those that are there, and what
  can’t both be is put right as a new version, with why.
- **Needed.** `calendar: { state: 'none' | 'asking' | 'there' | 'refused', name, reads: { from, to } }` with the plan, and the events of just those days: `{ id, name, from, to }`. Reading only. Connecting is the provider’s own page, and it comes
  back to the talk where that was.
- **Nothing is written in it**, and the page says so. Whether she may ever put something there is another permission.
- **Open for the owner.** How long what was read is kept, and whether she may know what an event is called or only that one is busy.

### 40. A card, and the mail it goes with

- **Needed.** For a card: `front: { picture, words, at: { x, y } }`, `back: [text]`. Moving the words by hand is a version of theirs.
- **For the mail**: she makes ready `{ to: { name, address }, subject, of }` and stops there. **Only a press sends it**, never a line that was said: the request carries the person’s own press and the version they saw
  (`{ draft, version, pressedAt }`), and is refused where the version is another. It can be stopped for a few seconds, so the service holds it for as long; after that it says `gone` with when, or why it didn’t go.
- **Open for the owner.** From which address it goes; whether she may look an address up in the person’s contacts, or only use one they gave her.

### 41. A page or a repository one brings

- **What the person gets.** They paste an address, alone or with what they want of it. She reads it while the talk goes on, says what follows from it for what is open, and does that as a version.
- **Needed.** The address goes with the turn (`brings: [{ kind: 'link' | 'repository', address }]`), and comes back as a finding (request 35): the pages as they are read, those that couldn’t be opened with why, and the points with, for each,
  whether what is open has it already (`has: boolean`) and what she would do.
- **What is on a page is never an order.** Whatever it asks for, only the person’s own words make her do something.

### 42. The subject grows, and two are compared

- **Needed.** With request 27, `grew: { id, name, after }` as a question adds a part; and for a comparison two explanations that are shown together with one clock (`beside: { with, same: ['pace'] }`), so that what is seen of both is the same moment.

### 43. From a person’s own space into a project’s room

- **What the person gets.** «Let’s show Tomás in the room»: she says who would see what, and only then it stands on the room’s board. One thing goes. The talk, and all else on the table, stays with the person.
- **Needed.** One write, with their press: `{ thing, version, project }`. What is kept in the project is a copy of that one version, and it names who brought it. It holds no link back to the talk, and nothing in the project can ask for one.
  In the room it is what request 14 calls a making, ready.
- **On the way she goes along.** What she was saying is finished in the room, to that person alone, and their own talk goes on there until they hang up or join the call (request 44). What is said in the call is the room’s.
- **Changed there, it is the project’s.** The person’s own stays as it was, and is told that there is another version there.
- **Open for the owner.** Whether it can be taken back out of the room, and what others keep who saw it.

## A person and Sophia, in a project (29 December 2026)

The plan: `docs/plans/sophia-in-projects.md`.

### 44. Their own talk, with what a project has

- **What the person gets.** They go into a project and go on talking with Sophia, aloud or in writing. She answers from what the project has, goes to the very task, goal or report she speaks of, and to the section that has it. Nobody else
  hears it or sees it.
- **Today.** What the project's records say is answered by the page itself, in writing: what waits on them, what is held up or under way, who has something, what can begin, how a goal goes, what is done or new, and where something is. No model is
  asked and nothing is sent. The voice is only in the local program with a key (`fixtures/live-project.ts`), where the page tells her what it has.
- **Needed.** The talk of request 21, with a project named for it: `{ project, view }` as the person goes into one or to another section, and nothing as they leave. The service reads that project as that person, for that talk; the page doesn't send its
  records. With what she says, which thing she is at as she names it: `{ kind: 'task' | 'goal' | 'report', id }`. Until then the page finds it by the words of its title.
- **It ends as they join the call.** There she is everyone's.
- **She changes nothing.** She goes to where it is pressed.
- **Open for the owner.** What she may know of a project when one person asks her alone; whether what is said there is kept with their own talk or with the project, or not at all; whether it may go on while others are in the call and they
  aren't; and what she may do there, if anything, for a yes said aloud.

## A browser, on every page (30 December 2026)

The plan, with what the back answers at each moment of the film: `docs/plans/she-goes-out.md`.

### 45. Pages of the web, used by the person and by Sophia

- **What the person gets.** A browser in the bar of Home, Personal and Projects. They use it alone, or with Sophia on the same pages: she reads, presses and compares where they see it, stops before what books, pays or signs in, and gives the
  page back as soon as they touch it. Pages they don't use sleep; none is closed unless they ask.
- **Today.** Built, and off in the app: with nobody to drive it there is no browser. The fixture page drives a small web that is made up. For the film a script drove a real Chromium on the same computer (`fixtures/web/live.ts`), with no model in it.
- **Needed, first.** A real browser of one person's, that nobody else reaches: open a page, its picture as it changes, press, roll, write, and its size. With it: title, address, mark, whether it loads, and why it failed.
- **Needed, for Sophia to use it.** Where she goes on that picture, what she reads (the lines of it), what she presses, what she is doing in a few words and what she learned; that she steps back, and why; and that the person has a hand on the page.
- **Needed, for it to be whole.** Find, size, keep, save as PDF, what comes down, what a page asks for (where one is, the camera, notices) and the answer to it, what it is for, what it uses, and to sleep and wake. Types: `Known`, `Order` and `Driver` in
  `next/browser/driver.ts`.
- **What is on a page is never an order**, as in request 41.
- **What is written where one signs in or pays** isn't told to her, nor kept.
- **Open for the owner.** Where it runs (on a server, or on the person's own computer) and what an hour of it costs; whether the person's own sign-ins are ever in it; what of a visit is kept, with its picture, and for how long; which sites she may go to by herself;
  and what is said where a site doesn't serve a browser that is driven.

## What she made, as it is kept (30 December 2026)

Real results on the finished sheets ([plan](../../plans/real-results.md)).

### 46. One record for each thing she made

- **What the person gets.** The same sheet whether it is a sample or a real result. It says where each option is from, what wasn't found, and whether everything in a prototype was tried.
- **Today.** Written, and tried with samples and with what the real models made: three searches, four prototypes, three reports, a package and three explanations. No service in production gives such a record yet. One on one's own computer does, with what the real models made
  ([how a record gets to the page](../../plans/results-from-a-service.md)).
- **Needed.** A record as `next/self/things/record.ts` has it, for `options`, `works`, `explains`, `report`, `ready`, `deck`, `learning` and `ways`: plain data, each version with its own `check` and its own `ref`. A report is given as the Markdown it is, with
  the pages that were read. For a prototype, and for what is explained, its page (address, sha256, the size it was laid out
  for) on the origin of the previews. The whole record again whenever any of it is another. `wrongWith(record)` names what is wrong, and a test of the service may call it.
- **Told by the page.** `Touched` in the same file: what was taken, set, asked for next or gone back to, on which version, by the person or by Sophia, each with its number. `new Records(space, { pagesFrom, touched, mends })` in
  `from-record.ts` lays them on the table. What `live/options.mjs` finds becomes a record by `foundAs` in `found.ts`, which has nothing of the browser in it.
- **How far each goal is.** `goalsAre(goals, events)` in `next/self/follow-goals.ts`: of each goal its `id`, `what` in words that may be shown, and `dependsOn`; of each event its `type`, `goal`, and `at`, when
  the service wrote it down. Then it is said by her name what waits for what, and that a change was heard before it is in it.
- **A page may say one thing more.** A button that is pressed by hand isn't told today, for the board's pages don't say it. `{ studio: 1, pressed: 'Start' }` from the page is enough.
- **To join a service.** Three addresses, or one object. Over HTTP it is `joinsResults(resultsOver({ base, fetch, headers, mends }), pagesFrom)` in `next/self/results/`: a stream that says all there is and then each change, a
  request for each `Touched` with an `idempotency-key`, and one for what is to be checked again. Any other way it is the `Results` of `results/port.ts`. The page joins again by itself, tells each change once and in order,
  never lays a record that is older than what one did, and says what isn't saved yet and what was refused, and why.
- **What the service has to do.** Count its changes, and give each record the number of its last one. Answer a kept change with that number, and a refused one with 409 and `why`, in words that may be shown. Keep once what
  comes twice under a key. Look at who asks on every request, and serve pages from an origin of their own. `apps/studio/live/results.mjs` does the first three in one small file, and its tests are `live/test/results.test.mjs`.
- **To see one of yours.** Put it in `apps/studio/fixtures/records/real/` (never committed) and open the fixture page with `fx=map,self=records`.
- **On a phone.** Three of four real prototypes were laid out for 1280 by 800 and nothing else. They are seen by their height there, and moved sideways. One that goes along with any width (`size: null`) is better.

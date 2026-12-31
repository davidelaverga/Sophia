# 02 · Design direction

Truffle is the inspiration. Sophia borrows how it behaves, not how it is drawn, and changes it where a team product with real authority needs something a personal computer does not.

Sources for this file: Davide's ten Truffle screenshots, truffle.net as fetched on 16 December 2026, the Violet Intelligence section of the vision brief, the V8.1 prototype's palette, and the Studio's own `theme.css`, `CONTRIBUTING.md` (Studio UI) and `docs/plans/brand-umbral.md`.

## 1. What Truffle actually does

Read off the screenshots, in order of how much they matter.

1. **There is no app around the content.** No sidebar, no top bar, no tabs on Home. A soft, misty, almost neutral field with depth, and cards floating in it. The product page's nav has four words: Home, Convo, Map, Dream.
2. **A card is one finished sentence.** "The Nuova wire just landed." "Your $874.99 rent and utilities are due Nov 1." The fact is in bold, the source app's icon sits inside the sentence, and nothing labels the card's type.
3. **Cards come in four weights.** A one-line pill. A sentence with one or two inset data tiles. A media card where the image fills the card and the words sit on it. An action card with a single dark pill button ("Order it").
4. **Placement is loose.** Three rough columns with uneven tops and mixed widths. It reads as arranged by someone, not laid out by a grid.
5. **Focus happens in place.** Pressing a card brings it to the centre, larger, with everything else blurred back. The meeting card grows attendees, a description, two attachments and one full-width "Join meeting". There is no page change.
6. **It follows up, with evidence and a private aside.** "The team picked options 1, 3 and 7 for the film… Want me to keep option 4 in there too, since I know that one was your favorite?" The transcript is attached. Two equal pills: "Drop #4" and "Sounds good".
7. **Conversation has no assistant bubble.** Her words are plain text on the field; yours sit in a soft grey bubble on the right; a recalled fact cites its source ("iMessage with Dylan").
8. **One input, always at the bottom.** "Ask Truffle", a plus, a microphone. When voice is live, a waveform appears and colour blooms up from the bottom edge.
9. **Two buttons at most.** A dark primary pill and a light secondary pill, equal width.

## 2. What Sophia takes, changes and leaves

| Truffle | Sophia | Why |
|---|---|---|
| No chrome on Home | Take. Home has the mark, the account control, the composer and the Room entrance. Nothing else is permanent | Davide: today's UI "looks like a tool for developers" |
| One finished sentence per card | Take, as a rule: a card that cannot be said in one sentence is two cards or a focus view | Also the Studio's own "Say less" rule |
| Four card weights | Take as the whole vocabulary (04 §2). No fifth weight without a goal | Keeps the catalog small |
| Loose placement | Take on desktop, with a stable order and an equivalent plain list for keyboard and screen readers | Spatial layout must never be the only way in |
| Focus in place | Take. It is a sheet-like state of the same card, closed with Esc | The Studio rule is "a task that takes the whole attention is a sheet"; focus is the pilot's form of it |
| Follow-up with evidence | Take. Every card that proposes something carries the record it came from | Sophia's authority model: records decide |
| The private aside | Take, and make it the centre: a team fact plus something only your Sophia knows, shown only to you | This is "team-first product, person-first interface" from the conversation |
| Neutral grey mist | Change to a light violet atmosphere with Sophia's light in it | Brand. The light engine already exists and already has modes |
| One person's whole life (bank, coffee, music) | Leave. Cards come from project and room records only in this pilot | Personal is out of scope, and the privacy split is not built |
| A single user | Change. Every card shows whose it is: a project chip, or a private mark | A card that could be read as shared when it is private is a defect |
| Buttons act at once | Change. A press shows sending, then what happened, then the receipt. A refusal is said on the card | "Every press answers"; actions are checked again in the API |
| Dreaming as weight training | Leave entirely | Ungovernable by the MemCtrl standard discussed in the conversation |
| The Truffle name, imagery and exact layout | Leave | Inspiration, not a copy |

## 3. Principles

1. **A few things lead.** Home shows at most one leading card and four beside it. Everything else is one press away under "Everything waiting", never hidden.
2. **Sophia is present, not decorating.** Her light sits in the field and changes with real state only: rest, listen, think, speak, work. It never animates to look busy.
3. **Private and shared are always legible.** Every card and every composer says who will see it.
4. **Nothing adaptive carries permission.** Adaptive order, emphasis and wording may change. Membership, recipient, state, approval and required actions come from records and show the same way every time.
5. **Stable under the hand.** Cards do not reorder while a person is looking. Order changes on load, on an explicit refresh, or when a card resolves.
6. **Calm motion that means something.** Things settle without bounce. Under reduced motion they appear.
7. **Measured, not judged.** Contrast, target sizes, alignment and word counts are numbers in tests.

## 4. Tokens

The source of truth is [tokens/sophia-violet.tokens.json](tokens/sophia-violet.tokens.json) in W3C DTCG format. The pilot's CSS variables are generated from it. The pilot adds an atmosphere and a card layer on top of the Studio's existing light theme roles; it does not fork the theme.

**Colour.** Ratios were computed on 16 December for the pairs below.

| Token | Value | Use | Contrast |
|---|---|---|---|
| `atmosphere.base` | `#f3f0f9` | The field | |
| `atmosphere.deep` | `#e9e3f4` | The field's far edge | |
| `card.surface` | `#ffffff` at 88% over the field, 20 px backdrop blur | Every card | |
| `ink.primary` | `#1d1b22` | Words (the Studio's light ink) | 17.0 on card, 15.1 on field |
| `ink.secondary` | `#575168` | Meta, captions | 7.6 on card, 6.7 on field, 6.0 on deep |
| `violet.text` | `#5546b8` | Sophia's words, links, the Room entrance | 7.1 on card, 6.3 on field |
| `violet.halo` | `#6d5bd0` | Glow, focus ring, the light. Never body text | 4.6 on field |
| `state.ok` | `#0f6b5b` | Done, verified | 6.4 on card |
| `state.wait` | `#8f5717` | Waiting on someone, expiring | 5.9 on card |
| `state.stop` | `#a8375a` | Refused, failed | 6.3 on card |
| `warm.you` | `#965328` | "You" in the Umbral pair | from `theme.css` |

Every text pair must reach 4.5:1 and every control boundary 3:1. `apps/studio/e2e/contrast.ts` already measures this; the pilot reuses it.

**Shape.** Card radius 24 px. Inset tile radius 14 px. Buttons and the composer are full pills. One hairline: `rgba(255,255,255,0.8)` on cards over the field.

**Depth.** Three levels only: field, card (`0 12px 36px rgb(60 40 110 / 0.10), 0 2px 6px rgb(60 40 110 / 0.05)`), focus (`0 24px 72px rgb(60 40 110 / 0.18)` with the field blurred 12 px behind).

**Type.** Geist Variable, already shipped by the Studio. Card sentence 15/22. Focus title 20/28. Meta 13/18. Label 12/16, the smallest size allowed. Emphasis is weight 600 inside a sentence, never colour alone.

**Motion.** Press 160 ms. Card enter 240 ms. Focus 320 ms. One curve, `cubic-bezier(0.2, 0.8, 0.2, 1)`, no overshoot. Reduced motion: opacity only, 120 ms.

**Touch.** Pills and round buttons at least 40 px on coarse pointers, as `CONTRIBUTING.md` requires.

**One choice for Davide in VP-01.** The primary pill on a card:

- **Candidate A, ink:** `#1d1b22` with `#fbf8f3` words (16.1:1). Closest to Truffle. Violet then belongs only to Sophia and the Room.
- **Candidate B, violet:** `#5546b8` with white words (7.1:1). Closest to today's Studio, where the primary press is already the brand violet.

VP-01 builds both on the same three cards and Davide picks one.

## 5. The surfaces

Wireframes show priority and position. They are not component specs.

### 5.1 Home

```
┌───────────────────────────────────────────────────────────────────────┐
│ ◐ Sophia                                                   (account)  │
│                                                                       │
│        ┌──────────────┐   ┌───────────────────────┐  ┌─────────────┐  │
│        │ pill card    │   │ LEADING CARD          │  │ sentence    │  │
│        └──────────────┘   │ one sentence          │  │ + 2 tiles   │  │
│   ·  Sophia's light  ·    │ evidence · project    │  └─────────────┘  │
│        ┌──────────────┐   │ [ secondary ][primary]│  ┌─────────────┐  │
│        │ media card   │   └───────────────────────┘  │ pill card   │  │
│        └──────────────┘                              └─────────────┘  │
│                         Everything waiting (7)                        │
│                    ┌────────────────────────────┐                     │
│                    │  ◐  Join the room · Finch  │   ← always here     │
│                    └────────────────────────────┘                     │
│              ┌──────────────────────────────────────────┐             │
│              │ +  Ask Sophia · private to you       🎙  │             │
│              └──────────────────────────────────────────┘             │
└───────────────────────────────────────────────────────────────────────┘
```

- **Content.** Cards are built from `GET /api/v1/me/needs` (decisions, permissions, guests, replies, mentions) and from the person's projects. Nothing is invented: a card's sentence is composed from record fields by a pure function with tests.
- **Leading card.** Chosen by rules first (07 §3). The decide port may reorder the four beside it.
- **Empty.** With nothing waiting, Home shows the light, the Room entrance and the composer. No "all caught up" card.
- **Phone.** One column: leading card, then the others, then "Everything waiting". The Room entrance and composer are docked at the bottom, above the safe area.
- **Plain list.** A visually hidden but focusable "List view" toggle renders the same cards as an ordered list with identical actions.

### 5.2 Room entry

- A luminous pill, "Join the room · <project>", directly above the composer, on Home and on the pilot's Studio. It is the only control that uses the halo glow at rest.
- With several projects it names the one the leading card belongs to and opens a short menu for the others.
- Entering keeps whatever is typed in the composer and says where it will go: "private to you" on Home becomes "to the room · 3 people" in the Room, and the text is not sent by the move.
- Entering the room, turning on the microphone, sharing, approving and dispatching Build are five separate presses. No signal does any of them for the person.
- The Room itself is today's Room, embedded as it is.

### 5.3 Studio loop

```
┌───────────────────────────────────────────────────────────────────────┐
│ ◐  Work › Finch                      B1 · B2 ● · B3        (account)  │
│ ┌───────────────────────────────────────────┐  ┌───────────────────┐  │
│ │                                           │  │ Brief             │  │
│ │   sandboxed preview of version B2         │  │ one paragraph     │  │
│ │              ①  ← comment pin             │  ├───────────────────┤  │
│ │                                           │  │ ① "Make the note  │  │
│ │                                           │  │ field required"   │  │
│ └───────────────────────────────────────────┘  │ Luis · on B2      │  │
│   You are viewing B2 · approved: none          │ [ Regenerate ]    │  │
│                    [ Join the room · Finch ]   └───────────────────┘  │
│              [ +  Tell Sophia · to the project      🎙 ]              │
└───────────────────────────────────────────────────────────────────────┘
```

- **The version on screen is always named**, and so is the approved one. "Latest" is never a target.
- **The preview is an isolated frame.** Generated HTML is an artifact, never Sophia's interface. No catalog component renders inside it and nothing in it can call a Sophia action.
- **A comment pins to an element, a version and the rendered output's checksum.** Finch already scopes feedback by version and checksum; the element is the new part, and it needs stable element ids stamped by the generator. Until the generator does that, VP-08 uses fixtures and says so on screen.
- **Regenerate** produces a new version from pinned comments. The old version stays for comparison.
- **Single writer.** One executor writes a version; everyone else comments. Live co-editing is not in this pilot.

### 5.4 Approval and Build report

- **Approve** names the exact version and shows its checksum prefix and who can see the approval. It opens as a focus view, not a dialog.
- **The Build report** is a card that becomes a focus view with four stages a person understands: handed over, building, checked, returned. Each stage shows real state from the event stream. Logs, diffs and operator controls are behind "Details".
- **What changed** is shown from component up to page, in the manner of Storybook 11's agentic review, not as a list of commits.
- A stage that is unknown says "not confirmed". It never shows as done because a provider said "done".

## 6. Card anatomy

```
┌──────────────────────────────────────────────┐
│ (icon) One finished sentence with **the      │  sentence · 15/22
│        fact** in bold.                       │
│        Finch · shared with 3      2 h left   │  scope · state · 13/18
│  ┌───────────────┐ ┌───────────────┐         │  0 to 2 inset tiles
│  │ evidence tile │ │ evidence tile │         │
│  └───────────────┘ └───────────────┘         │
│  [ secondary ]            [ primary ]        │  0 to 2 pills, equal width
└──────────────────────────────────────────────┘
```

- **Scope line is mandatory.** A project name with "shared with N", or "only you".
- **State** uses the three state colours with a word, never colour alone.
- **Evidence tiles** open the record: a report version, a transcript, a request.
- **A simulated or replayed card says so** with a small "simulated" or "replayed" label in the scope line whenever the build is not fully live.
- **A press** shows "Sending…", then the result on the card. An unknown outcome offers "Try again" with the same key, as `useAdmission` already does.

## 7. How Sophia looks while she works

Astryx's own spec for agent states is still a draft that approves no visual treatment, so this is Sophia's to define. The pilot uses what exists:

| State | The light (`LightMode`) | On the card |
|---|---|---|
| Idle | `rest` | nothing |
| Hearing you | `listen` | composer shows the waveform |
| Composing | `think` | "Sophia is working on this" in the scope line, no spinner |
| Speaking | `speak` | captions, as today |
| Work running elsewhere | `work` | the Build report's current stage |
| Waiting on you | `rest`, slower breath (`waiting`) | state word in `state.wait` |
| Refused or failed | `rest` | state word in `state.stop`, with the way forward |

## 8. Copy

English, short, one spelling per word. Words live in pure `*-view.ts` modules with tests, and components only render them. No raw codes, no team jargon, no "No X yet" announcements. A control is named for what it does now.

## 9. Not in this direction

Constellation's star map, Understanding's memory bubbles, a dark Room restyle, new illustrations, sound design, and any spatial zoom or pan. They are good ideas from the brief and they are later.

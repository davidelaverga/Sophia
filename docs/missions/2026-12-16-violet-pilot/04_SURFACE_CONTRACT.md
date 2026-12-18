# 04 · Surface contract

This is the contract between Sophia's records and what a person sees in the pilot. It has four parts: candidates, the catalog, named actions and the decide port. json-render 0.24.0 is the renderer; the contract is Sophia's and would survive replacing it.

## 1. Candidates

A **candidate** is one thing Sophia could show, built by code from records. Nothing reaches the screen that is not a candidate first.

```ts
// apps/studio/src/next/home/candidates.ts
export type CandidateKind =
  | 'decision' | 'permission' | 'guest' | 'reply' | 'mention'   // from A15/A37 needs
  | 'version-ready' | 'approval-wanted' | 'build-stage'         // from the Finch journey
  | 'room-live'                                                 // someone is in a project's room

export interface Candidate {
  /** Stable for the life of the record: `${kind}:${recordId}`. Never reused. */
  id: string
  kind: CandidateKind
  /** The record this came from; actions resolve their target from here, never from a spec. */
  ref: { projectId: string | null; recordId: string; view: View; at?: NeedAt }
  /** Who can see what this card says. */
  scope: { kind: 'private' } | { kind: 'project'; title: string; sharedWith: number }
  /** The sentence as parts, composed by sentence-view.ts from record fields only. */
  sentence: readonly { text: string; strong?: true }[]
  /** 'pill' | 'sentence' | 'media' | 'action' (02 §1.3). Set by rules from the kind and its data. */
  weight: CardWeight
  state: { tone: 'ok' | 'wait' | 'stop'; words: string } | null
  evidence: readonly { label: string; sub: string; opens: ActionName }[]   // 0 to 2
  actions: readonly { name: ActionName; label: string; primary: boolean }[] // 0 to 2
  /** Facts the rules and the decide port may use. No free text from other people's messages. */
  signals: { expiresAt: string | null; waitingSince: string | null; blocksOthers: boolean; mine: boolean }
  source: 'live' | 'replayed' | 'simulated'
}
```

Rules for building candidates:

- **Pure and tested.** `toCandidates(needs, projects, journey)` has no network calls and no clock of its own; it takes `now` on the service's clock as Home already does.
- **One record, one candidate.** A record that changes updates its candidate in place; its id does not change, so its position does not jump.
- **Words come from records.** A sentence is assembled from typed fields with fixed templates per kind. No model writes card text in this pilot.
- **Scope is never inferred.** It is read from the record's project membership or its private flag. A candidate without a resolvable scope is dropped and counted, not shown.
- **Other people's text is data.** A message excerpt may appear inside a sentence as quoted text. It is never passed to the decide port and never interpreted.

## 2. The catalog

Ten components. Each has typed props, a description an agent can read, a story, and an accessibility check. `surface/catalog.ts` is the single source; the Storybook manifest and any component docs are generated from it or checked against it, so the three never drift.

| Component | Props (all required unless marked) | Slots / events | Notes |
|---|---|---|---|
| `Card` | `candidateId`, `weight`, `lead: boolean`, `source` | slots: `body`, `evidence`, `actions`; event: `open` | The only top-level element on Home. `lead` changes size, never meaning |
| `Sentence` | `parts: {text, strong?}[]`, `icon: IconName \| null` | | One sentence. Rejects more than 160 characters |
| `ScopeLine` | `scope`, `state \| null`, `due: string \| null` | | Mandatory child of every `Card` and `FocusView` |
| `Tile` | `label`, `sub`, `kind: 'report' \| 'transcript' \| 'request' \| 'version'` | event: `open` | Evidence. At most two per card |
| `Media` | `artifactId`, `versionId`, `alt`, `caption \| null` | | Only verified artifact images, fetched through the existing checked-image path |
| `PillButton` | `label`, `primary: boolean`, `busy: {$bindState}` | event: `press` | At most two per card, equal width |
| `FocusView` | `candidateId`, `title` | slots: `body`, `evidence`, `actions`; event: `close` | The in-place expansion. Esc closes; focus returns to the card |
| `StageList` | `stages: {name, state: 'done' \| 'now' \| 'next' \| 'unknown', at \| null}[]` | | The Build report. `unknown` renders "not confirmed" |
| `ChangeList` | `groups: {level: 'component' \| 'section' \| 'page', name, changes: string[]}[]` | event: `openChange` | What changed, component up to page |
| `PinNote` | `index`, `text`, `author`, `versionLabel`, `resolved: boolean` | event: `select` | A comment pinned to an element of a version |

Constraints the catalog enforces in code, not in review:

- A `Card` without a `ScopeLine` fails validation.
- More than two `PillButton` or two `Tile` in one card fails validation.
- Props are plain data. No HTML strings, no URLs to arbitrary origins, no style props, no class names.
- State bindings (`$bindState`) are allowed only for `busy`, `resolved`, counts and time words. Meaning-carrying props (`scope`, `candidateId`, `versionLabel`) are literal.

A spec for one card, in json-render's flat element map:

```json
{
  "root": "c1",
  "state": { "busy": { "c1": false } },
  "elements": {
    "c1": {
      "type": "Card",
      "props": { "candidateId": "approval-wanted:7f3a…", "weight": "action", "lead": true, "source": "live" },
      "slots": { "body": ["c1s", "c1l"], "evidence": ["c1t"], "actions": ["c1b2", "c1b1"] },
      "on": { "open": { "action": "openFocus" } }
    },
    "c1s": { "type": "Sentence", "props": { "icon": "version", "parts": [
      { "text": "Finch " }, { "text": "B2", "strong": true }, { "text": " is ready for your approval." } ] } },
    "c1l": { "type": "ScopeLine", "props": {
      "scope": { "kind": "project", "title": "Finch", "sharedWith": 3 },
      "state": { "tone": "wait", "words": "Waiting on you" }, "due": null } },
    "c1t": { "type": "Tile", "props": { "label": "Version B2", "sub": "Interactive prototype", "kind": "version" },
      "on": { "open": { "action": "openRecord" } } },
    "c1b2": { "type": "PillButton", "props": { "label": "Open B2", "primary": false, "busy": false },
      "on": { "press": { "action": "openRecord" } } },
    "c1b1": { "type": "PillButton", "props": { "label": "Review and approve", "primary": true,
      "busy": { "$bindState": "/busy/c1" } },
      "on": { "press": { "action": "openApproval" } } }
  }
}
```

The worker confirms the exact binding syntax against `packages/react/README.md` at json-render `ae6a3a6` before writing the builder.

## 3. Named actions

A surface can only ask for an action by name. The handler receives the id of the element's card, resolves the `Candidate` from the pilot's own map, and calls an existing API client. Parameters written in a spec are ignored for anything that selects a target.

| Action | What it does | Calls | Can it change a record? |
|---|---|---|---|
| `openFocus` | Expands the card in place | none | no |
| `closeFocus` | Collapses it and restores focus | none | no |
| `openRecord` | Goes to where the record lives | `routePath` with the candidate's `ref` | no |
| `markSeen` | Tells the service the person has seen a reply | `markNeedSeen` | yes, as today |
| `joinRoom` | Opens the project and asks to join, once | `SignedIn`'s join request (`joinStands`) | no; joining is the Room's own press |
| `openApproval` | Opens the approval focus view for the exact version | none | no |
| `approveVersion` | Approves the version named in the focus view | the existing approval client, through `useAdmission` | yes |
| `sendToBuild` | Hands the approved version to Build | `api/explore-build-handoff.ts` | yes |
| `pinComment` | Saves a comment on an element of a version | existing preview-feedback client, plus the element id where served | yes |
| `regenerate` | Asks for a new version from pinned comments | simulated or replayed in this pilot (03 §5) | not in this pilot |
| `tryAgain` | Repeats an unknown-outcome write with the same key | `useAdmission().retry()` | same as the original |

Rules:

- **No action joins a call, turns on a microphone, shares a screen, spends, or sends a message** as a side effect of something else. Each is its own press in the chrome.
- **Every write shows three states** on the card: sending, what happened, and the receipt or the refusal in words.
- **A refused or unserved action is said where it was asked.** It never fails silently and never falls back to another person's authority.
- **Adding an action needs a goal.** The list above is the whole vocabulary for the pilot.

## 4. Ordering on Home: rules first

`decide/rules.ts` is the baseline and is always in force.

1. **Hard order, never overridden by a model.** A candidate whose `signals.expiresAt` is within the hour, or that `blocksOthers`, is ahead of everything else. Among those, soonest first.
2. **The lead** is the first candidate after rule 1, or by default order if none qualifies.
3. **Default order** for the rest: `approval-wanted`, `decision`, `permission`, `guest`, `version-ready`, `build-stage`, `mention`, `reply`, `room-live`; within a kind, as `needsOrder` already sorts (expiring first, then as given).
4. **Four beside the lead.** The rest sit under "Everything waiting", in the same order.
5. **Stability.** The order is computed on load, on explicit refresh, and when a candidate resolves. A newly arrived candidate enters at the end of the visible set with an "new" mark until the next recompute, unless rule 1 applies.

The decide port may reorder only the candidates in rule 3's tail (positions two to five and below). It can never remove a candidate, change a lead chosen by rule 1, or change any word on a card.

## 5. The decide port

Small, vendor-neutral, in the request shape OpenAI's Decisions API uses, since that is becoming the common format. Rules, a cheap language model with structured output, a hosted decision model and a local open-weight model all fit behind it.

```ts
// apps/studio/src/next/decide/port.ts
export type Question =
  | { type: 'predicate'; id: string; statement: string }                    // how likely is this true
  | { type: 'choice'; id: string; prompt: string; choices: readonly string[] } // the best listed option
  | { type: 'score'; id: string; prompt: string; min: number; max: number }    // a position on a range

export type Answer =
  | { type: 'predicate'; probability: number }
  | { type: 'choice'; choice: string }
  | { type: 'score'; score: number }

export interface Decision {
  answers: Readonly<Record<string, Answer>>
  /** 0 to 1 when the adapter can state it; null otherwise. Never treated as calibrated. */
  confidence: Readonly<Record<string, number | null>>
  adapter: string
  elapsedMs: number
  inputTokens: number | null
}

export interface DecidePort {
  decide(input: {
    questions: readonly Question[]
    /** Only structured signals and fixed labels. No message text, no names beyond first names already on screen. */
    context: Readonly<Record<string, string | number | boolean | null>>
    signal: AbortSignal
  }): Promise<Decision>
}
```

Behaviour the port guarantees, whatever sits behind it:

- **Deadline.** 400 ms for anything that affects what is on screen. Past it, the rules order stands and the late answer is discarded.
- **Fallback.** A timeout, an error, an answer outside the offered choices, or a stated confidence under the threshold set in the benchmark all fall back to the rules order. Low confidence never escalates to a second model in this pilot.
- **No authority.** A decision never enables an action, never hides a required one, and is never recorded as an approval.
- **Logged.** Each call records adapter, questions asked, answer, elapsed time and whether the fallback was used, in memory for the session and in the benchmark's output. No personal content is logged.
- **Bridges to json-render.** If the experimental composer is tried later, its evaluator calls this port. The pilot does not use json-render's Gateway helper.

The first three uses, in the order they are tried:

| Use | Question type | Stays only if |
|---|---|---|
| Order of the four cards beside the lead | `choice`, repeated | It beats default order on the labelled set (07 §3) |
| Whether a `version-ready` card is `sentence` or `media` weight | `choice` | Same |
| Whether to offer a follow-up ("Send B2 to Build?") after an approval | `predicate` | Same, and wrong-offer rate under the ceiling |

## 6. Lifecycle of a surface

1. The host builds candidates, orders them, builds a spec, and validates it against the catalog. An invalid spec is not rendered; the host shows the plain list instead and reports the failure.
2. `SurfaceHost` renders the spec, attaches the evidence label, and wires events to named actions.
3. Record changes arrive through the existing event stream and update bound state. The spec is rebuilt only when the candidate set or its order changes.
4. On any failure in the surface layer (renderer error, validation error, decide timeout), the person still sees every candidate as a plain ordered list with the same actions. The adaptive layer can fail without losing anything that needs them.

## 7. What a later model-written spec would need

Out of scope, and recorded so nobody adds it quietly: a model writing a spec needs the catalog's descriptions as its only vocabulary, validation before render, a size budget, no action that the code did not already attach to a candidate, and its own evidence label. It gets a goal and Davide's approval first.

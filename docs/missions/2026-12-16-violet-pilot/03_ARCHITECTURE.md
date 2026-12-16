# 03 · Architecture

Everything here was checked against `davidelaverga/Sophia` at `03708a6`. Paths marked **new** do not exist yet. The coordinator re-verifies every existing path in VP-00 before anyone binds to it, because `apps/studio` moves fast.

## 1. Shape

The pilot is a presentation layer inside the existing Studio app. It has no server, no store of its own and no second data path.

```
 records (PostgreSQL, events)            ── unchanged, not touched
        │
 apps/api  (Fastify)                     ── unchanged, not touched
        │
 apps/studio/src/api/*      typed clients, limits, retry keys     ── reused as is
 apps/studio/src/projectors event-stream projection               ── reused as is
 apps/studio/src/app/*      auth, sessions, shortcuts, toast      ── reused as is
        │
 ┌──────┴───────────────────────────────┐
 │ today's presentation                 │   apps/studio/src/features/*
 │ (Places, Welcome, ProjectShell, …)   │
 └──────────────────────────────────────┘
 ┌──────────────────────────────────────┐
 │ the pilot's presentation   (new)     │   apps/studio/src/next/*
 │ candidates → decide → spec → surface │
 └──────────────────────────────────────┘
```

## 2. Where things live

```
apps/studio/
  .storybook/                      new · main.ts, preview.tsx (goal S2-03's destination)
  src/app/next.ts                  new · the flag
  src/next/                        new · the whole pilot
    README.md                      what this is and how to delete it
    evidence.ts                    live | replayed | simulated, per data source
    theme/violet.css               generated from the tokens file, scoped to [data-next]
    theme/tokens.ts                generated
    surface/catalog.ts             component and action definitions (04 §2, §3)
    surface/registry.tsx           catalog type → React component
    surface/SurfaceHost.tsx        renders a spec, shows the evidence label
    surface/actions.ts             named action → existing API client call
    surface/components/            one file per catalog component, with its story
    decide/port.ts                 the decide interface (04 §5)
    decide/rules.ts                the rules baseline
    decide/adapters/               replayed.ts now; hosted adapters only in the benchmark
    home/                          candidates.ts, sentence-view.ts, HomeField.tsx, NextHome.tsx
    room-entry/                    RoomEntrance.tsx, carry-draft.ts
    studio/                        NextStudio.tsx, pin.ts, versions-view.ts
    build/                         report-view.ts, BuildReport.tsx
    next-boundary.test.ts          the import rules in §4, as a test
  fixtures/next-home.html|.tsx     new · fixture pages, as fixtures/home.html is today
  e2e-next/                        new · Playwright specs for the pilot
  vite.next.config.ts              new · same pattern as vite.attention.config.ts
  playwright.next.config.ts        new · same pattern as playwright.attention.config.ts
  scripts/violet-tokens.mjs        new · tokens JSON → CSS and TS, as brand-assets.mjs does for the mark
tools/decide-bench/                new · offline benchmark harness and labelled cases (07 §3)
.claude/agents/vp-*.md             new · worker definitions (05)
docs/missions/2026-12-16-violet-pilot/     new · this package, installed unchanged
docs/progress/VIOLET-PILOT-2026-12.md      new · the mission ledger
docs/coordination/VIOLET-PILOT/            new · binding map, decisions, backend requests
docs/handoffs/VP-<nn>-attempt-<n>.md       new · one per goal attempt, on the existing template
```

## 3. The flag and the touch budget

**The flag** follows `app/vision.ts` and `app/attention.ts` exactly.

- `VITE_SOPHIA_NEXT=1` at build time makes the pilot available. Production does not set it until a surface is promoted.
- With the build flag on, a per-browser preference (`localStorage` key `sophia.next`, kept the way `sophia.theme` is) turns it on for that person. `?next=off` in the address always wins and only turns it off, as `vision=off` does.
- `nextOn(flag, search, kept)` is a pure function with tests. Unit tests import it under plain Node, so it reads `import.meta.env` defensively as the other flags do.

**The touch budget.** The pilot may edit these existing files and no others without asking:

| File | The one change |
|---|---|
| `apps/studio/src/app/SignedIn.tsx` | One branch: when the flag is on and the place is `home`, mount the lazily loaded `NextHome` instead of `Places`' home |
| `apps/studio/src/features/studio/ProjectShell.tsx` | One branch: when the flag is on and the lens is the Studio loop, mount `NextStudio` |
| `apps/studio/src/vite-env.d.ts` | Declare `VITE_SOPHIA_NEXT` |
| `apps/studio/package.json` | Dependencies and scripts in §6 |
| `pnpm-lock.yaml` | The matching lock change, in the same reviewed commit |
| `pnpm-workspace.yaml` | Only if a build-script allowance or release-age exception is truly needed, with the reason in the commit |

Documentation files (`AGENTS.md`, `docs/README.md`, `docs/missions/README.md`, `docs/SOURCE_MAP.md`) are updated as the repository's rules require and do not count.

Each of the two code branches is a single conditional that lazy-loads a chunk, so a build without the flag ships none of the pilot.

## 4. Import rules

Enforced by `next-boundary.test.ts`, in the style of the Studio's existing `browser-imports.test.ts`.

- `src/next/**` **may** import: `src/api/**`, `src/projectors/**`, `src/app/**`, `@sophia/ui`, `@sophia/contracts`, and from `src/features/**` only the modules named in the VP-00 binding map.
- `src/next/**` **may embed whole**, without restyling: `features/light/SophiaLight.tsx`, `app/Mark.tsx`, `app/Toast.tsx`, `app/Sheet.tsx`, and the Room (`features/voice/*` through `ProjectShell`'s existing room).
- `src/next/**` **must not** import any other presentation component or any feature stylesheet.
- Nothing outside `src/next/**` imports from it, except the two mount points in §3.
- All pilot CSS is scoped under a `[data-next]` attribute on the pilot's root. `app/theme.css` is not edited.

## 5. What is reused, by step of the journey

These are starting points found in the repository. VP-00 turns them into an exact binding map (function names, types, flags each needs) and records anything that turns out not to be served.

| Step | Existing modules to bind to |
|---|---|
| Home data | `api/needs.ts` (`listNeeds`, `markNeedSeen`, `needsOf`, where a need opens), `features/personal/needs-you.ts` (`needsOrder`, expiry and wait words), `@sophia/contracts` `ProjectSummary`. Served under `VITE_SOPHIA_ATTENTION` |
| Home composer | `features/personal/draft.ts`, `features/personal/dictation.ts`, `api/personal.ts`. Only the send path; no Personal surface |
| Room entry | `app/route.ts` (`routePath`, `joinStands`), `SignedIn`'s join request, `features/conversation/room-draft.ts`, `useRoomChatSend.ts`, `useTypedDelivery.ts`, `pending-message.ts` |
| Presence | `features/light/SophiaLight.tsx` and `engine.ts` (`LightMode`: rest, listen, think, speak, work), `app/Mark.tsx` |
| Studio versions and preview | `api/native-interactive.ts`, `api/native-interactive-revision.ts`, `features/explore/fixed-preview-frame.ts`, `preview-address.ts`, `preview-frame-proof.ts`, `useNativeInteractive.ts` |
| Feedback on a version | `features/explore/useManagedPreviewFeedback.ts`, `preview-feedback-tab.ts`, `app/preview-feedback-draft.ts` |
| Approval | `features/explore/native-approval-intent.ts`, `ApprovalForm.tsx` for its logic only |
| Build handoff and return | `api/explore-build-handoff.ts`, the build-review address in `app/route.ts` |
| Live state | `projectors/projection.ts`, `features/studio/useProjectFeed.ts`, `feed-loop.ts`, `project-door.ts` |
| Writes | `api/client.ts` (`callApi`, `inTime`), `api/useAdmission.ts` (same-key retry), `api/reply-lost.ts`, `api/renew.ts` |
| Measuring | `e2e/contrast.ts`, the fixture API pattern in `fixtures/fixture-api.ts` and `fixtures/attention-data.ts` |

**Known gap.** Nothing in the repository stamps stable element ids into generated HTML (no `data-od-id` or equivalent in `apps/studio` or `packages/design`), and the M3 handoff says sending a revision natively is unavailable. So in this pilot the element-pinned comment and the regeneration it triggers are **simulated or replayed** and labelled. The matching backend request is written in VP-08 and handed to the Design-to-Build mission. The pilot does not build it.

## 6. Dependencies

The repository's rules apply unchanged: Node 24.21.0, pnpm 11.7.0, `pnpm install --frozen-lockfile`, exact versions, a dependency changes only in a reviewed commit that carries its lock change, and install scripts are denied unless listed.

| Package | Version on 16 Dec | Kind | Where it may be imported |
|---|---|---|---|
| `@json-render/core` | 0.24.0 | runtime | `src/next/surface/**` only |
| `@json-render/react` | 0.24.0 | runtime | `src/next/surface/**` only |
| `zod` | 4.6.7 | runtime | `src/next/surface/catalog.ts` only. It is new to this repository, which otherwise uses generated validators and `api/shape.ts`. It arrives because json-render's catalog is typed with it. It must not spread |
| `storybook`, `@storybook/react-vite`, `@storybook/addon-a11y`, `@storybook/addon-mcp` | 11.0.7 | dev | `.storybook/**`, `**/*.stories.tsx` |
| `msw` | 3.0.11 | dev | stories and fixtures |
| `@astryxdesign/core` | 0.7.27 | runtime | Only if VP-02 chooses it, and then only inside `src/next/surface/components/**` |

Deliberately not adopted: json-render's `shadcn` component package (a second design language), its `experimental_createEvaluator` helper (it is hard-wired to Vercel AI Gateway and reads confidence only from one vendor's metadata), Chromatic, A2UI and AG-UI, Open Design, Penpot.

Both json-render and Astryx are pre-1.0. Each is wrapped by one adapter boundary (`surface/registry.tsx` for json-render, `surface/components/` for Astryx), so replacing either changes one folder.

## 7. Three trust zones

| Zone | What is in it | Rule |
|---|---|---|
| **Chrome** | The mark, account control, composer, Room entrance, the version bar, approval | Hand-written React. Never generated, never adaptive in meaning |
| **Surfaces** | Cards and focus views on Home, the comment column, the Build report | json-render specs over the registered catalog. In this pilot every spec is **built by code from records**. No model writes a spec. A decision model may only choose or order candidates the code prepared |
| **Artifacts** | Generated prototypes | An isolated frame on the preview origin, as today. No catalog component, no Sophia action, no shared storage. A prototype never becomes a Sophia surface |

Every action a surface offers is a named action whose handler looks the record up by the candidate's id in the pilot's own map and calls an existing API client. Text or parameters inside a spec never choose the target, the recipient or the scope. The API checks authority again, as it does today.

## 8. The data path for one Home card

```
listNeeds(token)                         api/needs.ts               live
  → needsOf(list)                        api/needs.ts
  → toCandidates(needs, projects)        next/home/candidates.ts    pure, tested
  → rules.lead(candidates)               next/decide/rules.ts       pure, tested
  → decide.rank(rest, context)           next/decide/port.ts        rules adapter by default
  → toSpec(lead, ranked)                 next/home/candidates.ts    pure, tested
  → <SurfaceHost spec … />               next/surface/SurfaceHost.tsx
  → press → actions[name](candidateId)   next/surface/actions.ts → existing API client
  → result shown on the card; the need leaves when the service says so
```

Data binds to state, so a card whose numbers change updates without rebuilding the spec and without any model call.

## 9. Where the decision model runs

Hosted decision models need a server-side key, and the pilot does not add a server route. So:

- **In the product**, the decide port runs the rules adapter, or a **replayed** adapter that returns rankings recorded by the benchmark for fixture scenarios.
- **In the benchmark** (`tools/decide-bench/`), hosted and local adapters run from a developer's machine with a key in the environment, against labelled cases. Nothing from it ships in the Studio bundle.
- If a model beats the rules, wiring it live needs one small API route. That is written up as a backend request at the end of the pilot, with the measured benefit attached.

## 10. Testing layers and commands

| Layer | Tool | Proves | Evidence level |
|---|---|---|---|
| Pure modules | `node --test`, `*.test.ts` beside the module, as everywhere in the Studio | Words, ordering, candidate and spec building, the flag, import rules | n/a |
| Components and specs | Storybook test with the a11y addon | Each catalog component and a few fixture specs per surface render and pass accessibility checks | simulated |
| Fixture pages | `playwright test -c playwright.next.config.ts` | Invariants, measurements, phone and desktop | simulated |
| Served | The `playwright.served.config.ts` pattern against the local dev stack | The same specs on a real API with synthetic identities | live (local) |
| Hosted | One human run, recorded | The journey on the deployed API | live |

Commands the workers use:

```bash
pnpm install --frozen-lockfile
pnpm check                                         # the repository's ordinary gate
pnpm --filter @sophia/studio run build             # the root build does not build the Studio
pnpm --filter @sophia/studio exec playwright test -c playwright.next.config.ts
pnpm --filter @sophia/studio run storybook         # added in VP-03
```

A Studio change is verified in a browser, with measurements, before it is called done. That is the repository's rule and it applies to every pilot goal.

# VP-04, attempt 1: the surface contract (first slice)

Mission `VIOLET-PILOT-2026-12`. Branch `violet-pilot/vp-04-surface-catalog`, stacked on `violet-pilot/vp-03-storybook`.
Status: the contract half is ready for review. Components, registry and host wait on the component base (VP-02).
Built by a Sonnet builder from contract 04, read and re-checked by the coordinator.

## What exists

All under `apps/studio/src/next/surface/`. Nothing in the app imports it yet, so the production build is unchanged.

- `catalog.ts`: the ten components of contract 04 section 2 as a json-render 0.24.0 catalog, with typed props, slots,
  events and one description each. It is the only file in the pilot that imports `zod`.
- `actions.ts`: the eleven action names of section 3, what each does, whether it can change a record and whether the
  pilot serves it. A handler's input is the action name and the card's candidate id and nothing else; the target is
  found from the pilot's own candidates.
- `validate.ts`: `validateSpec` answers with the spec or with every problem found, each with a stable code and the
  element id. It never throws.
- `fixtures/`: three specs built by code (a pill card, the action card of 04 section 2, a focus view).
- `boundary.test.ts`: fails if `zod` is imported outside `catalog.ts` or `@json-render/*` outside `surface/`.

## Existing files changed

- `apps/studio/package.json` and `pnpm-lock.yaml`: `@json-render/core` 0.24.0, `@json-render/react` 0.24.0 and
  `zod` 4.6.5, exact. 03 section 6 lists zod 4.6.7, but the runtime's own packages already resolve zod 4.6.5 and
  a second zod version moved them to it, which changed the runtime tree. With 4.6.5 the lock only gains lines.
- `config/runtime-unit.json`: `workspace_lock_sha256` re-recorded with `pnpm artifacts:record` in its own commit,
  as `AGENTS.md` requires for a lock change. No runtime artifact digest moves: the tree is the one VP-03 recorded.
  `pnpm artifacts` reproduces every identity on Linux. The lock was first written by `pnpm add`, which also moved
  the runtime's `ws` from 8.21.3 to 8.23.2; those lines were put back, and a frozen install accepts the result.

## What a spec is refused for

`spec_unreadable`, `spec_malformed`, `spec_too_large`, `root_missing`, `root_not_container`, `element_malformed`,
`element_field_not_allowed`, `type_unknown`, `prop_invalid`, `prop_html`, `prop_style`, `prop_url`,
`binding_not_allowed`, `binding_malformed`, `slot_not_declared`, `child_missing`, `child_shared`, `cycle`,
`scope_line_missing`, `too_many_pills`, `too_many_tiles`, `event_not_declared`, `action_unknown`,
`action_binding_malformed`, `action_params_not_allowed`, `sentence_too_long`.

Choices made where the contract left room:

- Action parameters in a spec are refused, not ignored, and so are `confirm`, `onSuccess`, `onError` and
  `preventDefault`. json-render's built-in actions (`setState` and the like) are unknown actions here.
- Element fields other than `type`, `props`, `children`, `slots` and `on` are refused (`visible`, `repeat`, `watch`).
- State may be bound only on `PillButton.busy`, `PinNote.resolved` and `ScopeLine.due`. The contract also names
  "counts", but no component has a count prop of its own; `scope.sharedWith` stays literal.

## Where json-render 0.24.0 differs from the example in 04

- Its own `catalog.validate` wants a `children` array on every element, leaves included. The fixtures write
  `children: []`; `validateSpec` accepts it missing or empty.
- The catalog is `defineCatalog(schema, { components, actions })` with `schema` from `@json-render/react/schema`.
- A read-only `{ "$state": "/path" }` binding exists beside `$bindState`; both are allowed on the three props above.

## Checks run

- `node --test "apps/studio/src/**/*.test.ts"`: 2942 of 2942 pass (builder); pilot tests 93 of 93 (coordinator).
- `pnpm lint`, `prettier --check apps/studio/src/next`, Studio typecheck: pass.
- `pnpm --filter @sophia/studio run build`: passes; no json-render or catalog code in the output.
- `pnpm artifacts`: all identities reproduced.
- Not run: `pnpm check` (needs Docker), Storybook, any browser test. Evidence level: simulated.

## Known gaps, for the next slice

- The validator does not check which slot a child sits in (a `Tile` in `actions` passes) and does not refuse a
  `Card` nested in a `Card`. A binding's path is checked for shape, not against the spec's `state`.
- `ActionName` also exists in `src/next/home/candidates.ts` on the VP-05 branch. Once both are merged, one of the
  two should import the other.
- The `darwin-arm64` identity owed from VP-03 is still owed.

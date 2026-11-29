# The project title folds, never goes

> 2026-11-29 · Luis: «Yes, fix both», after the local walk with every feature on (`sophia-all-on`). Studio only, CSS
> only.

## Seen

- On the local stack at 1024 × 768, someone in the room, on Conversations: the header's `h1.project-name` was **0 px**
  wide. The page no longer said which project it was.
- Reproduced in the fixture (`room.html?demo=1&place=updates&call=on&people=2`):
  - the title was 0 px;
  - the views' row was 404 px of its 500;
  - the room's dock in the header was 189 px.
- At 901 px and up, the title is meant to give way before the views do (`flex-shrink: 100`, Codex P2 on #259, «folds
  to an ellipsis first»). It had no floor, so with the dock in the header it gave way entirely.
- The walk first read this as the «Join the room» pill covering Resources. Measured, nothing overlaps: under 1241 px
  the views' row scrolls with its fades, as `nav-fits-1280.md` allows, and Resources stood under the end's fade.

## Change

- At 901 px and up, `.project-name` keeps `min-width: 72px`: its first letters and the ellipsis stay («Onboa…»). The
  floor is in px, not ch. Attempt 1's 10ch grew with the browser's text: at 150 % it was 131 px and, where the views
  keep their width (1241 px and up), it put the page 42 px past the window (CI, `type-rem-fit.spec.ts`, Work and
  Goals). 72 px stays put.
- Under 1241 px the views' row gives the room instead, scrolling with its fades. The current view stays clear of them
  (`ViewNav`'s own rule).
- At 1241 px and up nothing changes: the seven views still stand whole.

## Measured (fixture)

In the call, on Updates:

| Width | Text  | Title (words) | Views' row | Current view | Overflow |
| ----- | ----- | ------------- | ---------- | ------------ | -------- |
| 1024  | 100 % | 72 (54) px    | 334 / 500  | clear        | 0        |
| 1024  | 150 % | 72 (54) px    | 312 / 499  | clear        | 0        |

At 1280 px, on Work and Goals:

| Text  | Title (words) | Views' row | Current view | Overflow                   |
| ----- | ------------- | ---------- | ------------ | -------------------------- |
| 100 % | 103 (85) px   | 500 / 500  | clear        | 0                          |
| 125 % | 72 (54) px    | 500 / 500  | clear        | 0                          |
| 150 % | 72 (54) px    | 499 / 499  | clear        | 0 (was 42 px with 10ch)    |

- Before the change, the title was 0 px at 1024 in the call.
- In light at 1024 the words measure at 16.09 : 1.
- At 390 px the header is its own two-row layout (under 900 px), which this rule doesn't touch.

## Checks

- `widths.spec.ts`: at 1024 in the call, the title's words are at least 48 px and folded, the header fits, and the
  current view is clear of the fades. Against the old CSS the words measured 0, so the check fails there. CI is the
  record (the Playwright guard refuses while Opera is open).

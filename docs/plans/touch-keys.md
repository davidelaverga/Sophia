# Keys are not said where there is no keyboard

## What was wrong

- A phone showed keys nobody there can press. Measured at 390 px on 2026-12-10 (the «Say less» review, H16 and V13):
  a task sheet's foot said «J K the next and the one before» (and H, S beside their presses); the account menu's row
  said «Keyboard shortcuts Ctrl+/»; six of the palette's thirteen rows carried a key.
- `task-sheet-links-keys.md` left the foot's as «one CSS rule». The pills' keys and the tips already leave on
  `(hover: none)` (theme.css), and the keys' tip never comes there (`keys-tip.md`).

## What changes

- On `(hover: none)`, the house's test for «no keyboard to speak of»:
  - the task sheet's foot keeps the plan's words («Plan r2 · accepted») and drops its keys (`.task-sheet-keys`, a
    span of their own in `TaskSheet.tsx`);
  - a command's key in the palette is not drawn (`.palette-row kbd`);
  - the account menu's row keeps its words and drops its key (`.menu-key` inside the row's detail).
- Nothing changes where a pointer hovers.

## What stays

- The rows: «Keyboard shortcuts» in the account menu and in Settings, the palette and the index of keys open on a
  phone as before (`commands.md`: the index is a sheet there). A tablet with a keyboard still has every key; it reads
  them in the index.
- A menu row's detail that is not a key (a day's topics) is untouched: the rule asks for `.menu-key`.

## Left out, on purpose

- **The label size, 10.5 px** (the same review's H6 and X9): it is the scale's own step (`--type-label`), set by
  `eyebrows.md`, `knowledge-library.md`, `chips-radii.md` and `personal-detail.md`, and read by `eyebrows.spec`.
- **The header's «/» at 1.99:1**: `ink-states.md` keeps `--text-4` for marks, a separator among them; it is no word.

## Checked

- `e2e/touch-keys.spec.ts`: with a keyboard the three say their keys; `@phone`, none is shown, and the plan's words,
  the commands and the menu's row are. Not run on this machine (the guards hold Playwright while another browser is
  open): its first run is CI's.
- In a browser, touch emulated (`(hover: none)` true) at 375 and 390 px: the foot reads «Plan r2 · accepted», 0 of its
  keys on screen; the menu's row reads «Keyboard shortcuts», 44 px tall; 0 of the palette's 6 keys on screen. At
  1280 px: the foot's J and K, «Ctrl+/» in the row.

## Not verified

- A real phone; a tablet with a keyboard attached.

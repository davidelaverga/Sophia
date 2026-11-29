# At the door her light breathes, and opens when you're let in

> 2026-11-28 · Luis, on the guest's wait in dark mode: «Como podemos mejorar el modo Oscuro los efectos el ambiance».
> Three directions were drawn: a slower breath while waiting, the light opening on let-in, and depth in the void. He
> chose «Both, 2 first». Stacked on #582 (`guest-wait-says-more.md`). Studio only; no API change, no new words.

## Seen (fixtures, dark, 1091 × 1037, the light's own pixels read with WebGL `readPixels`)

- At rest she breathed 3.5 % every 7.4 s. Rest reads as listening (`engine.ts`), and the shader's `breath` uses
  `u_listen`. Measured over 7 s, the halo moved 3–5 % and the centre not at all, so she was barely alive whether the
  guest had waited 10 s or 10 min.
- The gradient is dithered: the longest flat step is 9 px, with no banding.
- Let in, nothing of the light marked it. The page went straight to the room, whose light ignites anew.

## Change

- **2 · The light opens when you're let in.**
  - The wait's own screen holds `OPENING_MS` (1.6 s) with the title «You've been let in» (the room's words).
  - Her light condenses into Umbral, as a sign-in once through does (`formed`, `Threshold.tsx`, a 1.15 s gesture).
  - Then the room comes, where the light ignites.
  - It is the same `Centered`, so the light carries on from breathing to forming instead of starting again.
  - Let in at once (at the knock) takes the same path.
  - The tab reads «You're let in · Sophia».
  - With less motion asked for (`openingHold`), the room comes at once.
- **1 · A slower, deeper breath while waiting.**
  - While a guest waits at the door, she breathes 6 % every 9 s, not 3.5 % every 7.4 s.
  - The faint breath is handed over as the `wait` spring rises.
  - The numbers live once, in `shape.ts` (`BREATH`, `breathOf`). The shader draws them to the third place, since 0.035
    would round to 0.04 at two.
  - Threaded through `ScreenLight.waiting` → `SophiaLight` → `LightInput.waiting` → the `wait` spring → the `u_wait`
    uniform.
  - Under less motion the shader holds its clock, so she stays still.
  - The light box carries `data-waiting` for the checks.
- Paper is unchanged: there the light is the paper orb. The formed mark on paper draws its rays, as on sign-in.

When the drawing was offered, it said «a ~6 s cycle». The rest breath was already 7.4 s, so 6 s would have been faster,
not slower. It is 9 s.

3 · Depth in the void was built («A, her own tail»: her air's tail reaching the edges while waiting) and taken out
again. Luis, over the screen: «el halo esta muy grande y hay mucho color banding». Measured with it: past ~450 px her
light stopped falling and sat flat at 19–21/255 for ~120 px, then rose a little to the edge. One step of 1/255 on so
dark a violet reads as a ring, which the shader's ±0.75/255 grain can't hide. The haze's texture, lost in black before,
showed as blotches once the void was lifted. Without the tail her light falls clean to black. The breath at the door
went from 9 % to 6 % at the same time, so the halo grows less.

## Measured (fixtures, after)

- **Dark, 1280 × 800, waiting, a knock 2 min old.** Over 12 s, the halo's reach below its centre (to blue under 40)
  goes from 216 to 272 px, 26 % at the fringe. The worst contrast of each line over the whole breath, at six points
  under it:

  | Line                   | Worst contrast |
  | ---------------------- | -------------- |
  | Label «Waiting · 2 min» | 5.57 : 1       |
  | Body                   | 6.73 : 1       |
  | No-answer line         | 7.17 : 1       |
  | Session line           | 7.34 : 1       |
  | Title                  | 12.09 : 1      |

- **Let in, dark at 1280 × 800 and 390 × 844, light at 1280 × 800.**
  - The heading «You've been let in» shows, and the mark forms where the light rests (`data-mark` «640 336 96», «195 219
    48» on the phone).
  - `data-waiting` is gone.
  - Then the room's «Join the room».
  - No horizontal scroll.

- **Dark, 1280 × 800, waiting, after the tail came out and the breath went to 6 %:**
  - The profile from her centre to the edge only falls: 218 → 6/255 at the edge, with no rise.
  - The longest flat step is 11 px.
  - The halo's reach breathes from 214 to 246 px (15 % at the fringe, against 26 % at 9 %).
  - The worst text contrast over the breath is 5.45 : 1 (the label), and the body is at 6.67 : 1.

## Checks

- `shape.test.ts`: the breath at rest (3.5 %, 7.4 s) and at the door (6 %, 9 s, the faint one handed over), and the
  shader drawing the same numbers to the third place.
- `engine.test.ts`: `waitTarget` is 1 only while waiting at rest.
- `access-view.test.ts`: `openingHold` holds past the mark's gesture, and 0 with less motion.
- Each was seen failing under its mutant.
- `join.spec.ts`:
  - waiting, the light box is marked waiting and has no mark;
  - let in, the heading, the mark (`data-mark`, `.threshold`) and the tab's title;
  - then the room.
  - CI is the record (the Playwright guard refuses while Opera is open).

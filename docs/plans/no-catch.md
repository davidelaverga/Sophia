# From one section to another without a catch

Going from the Studio to Goals or Tasks lost frames on every device, whatever was drawn of the room. It wasn't the card: the browser worked out the style of
all of the page's ~890 elements again and again.

Two things made it do so.

**In every frame of the way.** The camera told the whole section how near it was (`--k`), which every element under it inherits. What is written there is out of
sight until the camera is all but there, so on the way in it is told once, how near it will be (`nears` in `features/map/words.ts`). As nothing changes size on
the way, no name comes in two lines and jumps to one.

**A dozen times as a section is put on the page.** Something is written, then something is asked (where is it? how wide?), and the answer has all of it worked
out first. With `:has()` rules on the root and on each section, putting one more element on the page is enough for that.

- The foot reads all it needs together and only then writes (`voice/Ledge.tsx`); its pieces are on the page from the first, out of sight; it is marked as it
  is drawn and not afterwards; and what goes aside is told that, not all of the section.
- As a section leaves, the foot goes by where it was last, and isn't asked.
- What the words are is asked only when her light changes place, which is what it is for.
- The row of sections and the notes under the call hear their size from their observer, and don't ask for it too. The sliding thumb reads its four
  numbers before it writes the first.

## Measured

Against the version before, in turns, on the same machine, with the React people get, at 1366 × 768 (a 120 Hz page, 1.6 s from the press, medians of two):

| | Frames before | now | Styling before | now |
| --- | --- | --- | --- | --- |
| Studio → Goals | 114 | 171 | 815 ms | 595 ms |
| Studio → Tasks | 145 | 173 | 666 ms | 454 ms |

That was taken before the changes to the foot were finished. Whole passes over the page before Goals is first seen went from 11 to 7. On a processor four times
slower putting the section on the page is still one long task; what is left of it is React's own work and those seven.

At rest each section is the same to the pixel in where things are, by day at 1440 and by night at 390.

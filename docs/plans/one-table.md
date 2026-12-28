# One table: everything Sophia can do, in one talk

Status: built in the pilot, on the fixture page only. Asked for by Davide (the handover of 27 December): one complete experience whose
interface holds all that Sophia can do in the prototypes, really built, with her answers simulated.

## What it is

One evening, one talk, one object. Mara wants to make her nephew something that turns. Sophia explains how one gear turns the other; Mara
tries it; Sophia paints it three ways; builds the one that is chosen; uses it and changes it as she is told; finds out meanwhile which paint
is safe, and takes the paint off the teeth by it; colours it like a picture of his kite and its sky; writes to his mother and finds a day to make
it; draws it again, to be cut out; and as the number of teeth changes, draws those sheets once more.

It is the same two gears all the way. The drawing on the page rises and is the model one turns; the picture that is chosen is what the toy is
built on; the toy is at the head of the letter; and it lies down again as the sheets one cuts along. Nothing is swapped for another thing.

`/personal?demo=1&work=lost&clean=1&scene=1&fx=map,map=many,map=at-17,self=table`, then Simulation, “Play it through”; or write any of it.

## The rules

- **One thing in front, and the rest at hand.** What is put away stands behind the field by its name, alive. Two are looked at together where
  one is needed for the other (the letter and the week).
- **Her light is her hand.** It is where she draws, where the two gears touch, on the control she moves. It is never at two places.
- **What she speaks of comes forward.** Of the three ways, the one she names is the large one.
- **What she does meanwhile is seen, and doesn’t cut in.** What she reads grows behind the field by its name. Once it is there it is lit, and
  she says so between two parts, once.
- **Asked for, or done by hand, it is the same.** Every control she uses is one that can be used by hand, and what she did can be done again.
- **Nothing is lost.** Each change is a version. A step that breaks off keeps what there is, says so, and goes on from there.
- **“Done” is what is done.** The toy is tried before it is said to work. It sticks; she says it does, and puts it right.
- **What was made from something follows it.** With other teeth its sheets are drawn again, the day to cut them is as long as it takes, and the
  letter has it as it is now. What follows comes up behind the field and says so; the one before is kept.
- **What she finds out goes into what she made.** The paint would make the teeth stick: she takes it off them, beside what she read.
- **“This one” is what the hand is on.** What is pointed at comes up a little. Where it could be either, both come up and she asks.
- **She does what was asked, or says that she can’t.** What is said is read by what is there: its pieces, its controls, its days. Where it is
  none of that nothing changes, and she says what she can do with what is open; what isn’t there yet she offers to make.
- **What is cut short is gone on with.** Something else asked for halfway is done first; then she goes on with what she was at.
- **The page takes the colours of the artifact that is open, and finds them there by itself.** See below.

## What holds what

| What Sophia does | On the table | Its shape |
| --- | --- | --- |
| Explains, and goes deeper part by part | `Explains` | A page with a picture that moves, what is read off it, and all the parts of the subject at its foot |
| Teaches by trying | `Tries` | No paper: it stands on the page and is as large as there is room for |
| Paints directions | `wayOf`, `Ways` | The one she speaks of large, the others by it; all of them kept, with the chosen one marked |
| Builds a prototype | `Works` | The picture, and under it its controls: a value, a choice, or something to do |
| Learns from what one brings | `Brought` | The picture as it is, beside what is made like it; let go on the page, pasted, or chosen beside the field |
| Finds something out | `Report` | The answer, what follows from it, and what was read, with what could not be opened |
| Writes, plans | `Letter`, `Weekend` | As they were, side by side |
| Hands it over | `Ready` | The sheets at their real size, what to get, and what a coding tool is given |

`Works` takes its controls as a prototype’s plan already gives them (`kind`: value, choice or do; its least, most, step and start). `Figure`
(`things/figure.ts`) is an element and a `draw`: a page of a prototype in a frame of its own can be one, and nothing else on the table changes.

## The page takes the colours of the artifact

Nobody who makes an artifact says what colours it has. The page looks at the one that is open about four times a second (`sees.ts`): a picture of 36 by 36
of it is made from what is there, and what stands out in that and what else there is of are its two colours (`hues.ts`). It takes 1 to 2 ms.

- **Only the artifact.** Not its controls, not what Sophia marks on it, not her light; and nothing that is the person’s own (`own`): their notes, their
  taste, a picture they brought. Of the three ways it is the one she speaks of. White, grey and black have no colour, and the page is as it was.
- **How light the page is never depends on it.** Any colour is made as light by day, and as deep at night, before it is laid at 30% at most. What is
  written on the page is read as well over a black artifact as over a neon one. With more contrast asked for, there is none of it.
- **It goes there slowly** (`dye.ts`). An artifact has to stay for 0.4 seconds, so of many opened one after the other only the last is taken. What blinks
  is seen by its mean, over 0.7 seconds. From one to another it doesn’t go through white. It is let go once nothing is open.
- **The same artifact always has the page in the same way.** The colour there is most of is at the top. Where there is as much of both, each stays where it is.
- **What can’t be read** keeps what was last seen of it, or gives none. A picture of another site is that, and a page in a frame: request 36.

## The moments of each

Begins; goes on while one talks; is ready, also while one is elsewhere; is used and changed by voice and by hand; fails, with what can be
done; goes back to an earlier version. The Simulation’s buttons make each of what she makes fail: it can’t be begun, breaks off, takes
long, can’t be changed, can’t be saved.

## What was put right as it was seen

- What is asked of the three ways stands under the one she speaks of: under what is said it was over her words as they went.
- A version that was looked at is not what is put away: what one opens again is the last there is.
- The colour of a picture is what there is more of in it than at its edges, or a kite would be the colour of its sky.
- The smallest gear has no holes in its face, for there is no room for them; that the two never run into each other is tested all the way
  round, because one is told to cut along that line.

## How what is said is understood

`table-words.ts` has the words (colours, numbers, which of the two, what each thing is called), `table-says.ts` works out what is meant, and
`table-does.ts` does it by the same controls one has by hand. It is a small set of rules, here only so that the table can be tried without a
model: with the real Sophia what is meant comes from her, as in requests 33 to 35. It never does something else than was asked, which is
what its tests are about (`table-says.test.ts`).

## What is simulated

All that is said and found, the times things take (a painting takes about 30 seconds, a prototype 3 minutes), the voice, the paper on
paint, the days and the train. The gears are drawn by the page (`fixtures/gears/`), and what is cut along is their real outline. What the
backend would have to give is in `docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md`, requests 26 to 36.

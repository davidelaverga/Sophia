# One table: everything Sophia can do, in one talk

Status: built in the pilot, on the fixture page only. Asked for by Davide (the handover of 27 December): one complete experience whose
interface holds all that Sophia can do in the prototypes, really built, with her answers simulated.

## What it is

One evening, one talk, one object. Mara wants to make her nephew something that turns.

1. Sophia explains how one gear turns the other; Mara guesses, tries it, and uses what she saw on another one.
2. She asks further, and the subject grows by a part (three in a row); and another way of doing it is compared beside it (a belt).
3. Sophia paints it three ways, builds the one that is chosen, tries it, and puts right what sticks. They only talk for a moment, and nothing on the table changes.
4. She colours it like a picture of his kite and its sky, sets its speed, and puts a handle on it by what she read on a page Mara pasted.
5. She takes the paint off the teeth by what she found out meanwhile; writes to his mother and finds a day to make it.
6. Three ways to get there, side by side; the one that is taken, by the hour, with the sky there; and the calendar, which moves the train.
7. The letter becomes a card with his name on the picture, and the mail is ready. It goes when Mara presses Send.
8. She draws it again to be cut out, and once more as the number of teeth changes. All of it is found by its name.
9. Mara wants to show it to Tomás: she is told who would see what, and the toy, alone, stands on the board of the project’s room.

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
| Writes, plans | `Letter`, `Weekend` | As they were, side by side; the week says what it rests on |
| Compares ways of doing something | `Options` | Each with its picture and the same few questions; what decides against one is the only thing marked |
| Plans a trip | `Trip` | The way there, its hours, and the sky; the hour one is at is drawn by hand, or goes as she tells it |
| Makes a card, and gets the mail ready | `Post` | Both sides at once, with words that are written and moved on the picture; and Send under it |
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

## Into the project’s room

`make/goes-along.ts` keeps a picture of what was open where it was, over both places, as the one goes and the other comes; `Arrives.tsx` takes it to its place on the board once the
board has it, and there it is the board’s (request 14’s making, ready). What she was saying is finished in the room, to that person alone, and there their own talk goes on
until they hang up or join the call, where the room’s is another one (`next/room/InRoom.tsx`, sophia-in-projects.md). Nothing of the talk, the letter or the week is asked for from there.

On a phone the board was only written on in the call, so whatever was made had an empty board there. It is written on now as soon as something that was made has it.

## It runs on what there is

`self=table` is a story: what is said in it was written, so that it can be looked at without a key. `self=live` is the same page with the real Sophia, and nothing in it
is written beforehand. What is on the table there is made as it is asked for:

- by the live space's own server (`live/README.md`): the letter and the card, the mail, the week, the trip, options, the route, photos, the weather, the calendar;
- by the board's program (`prototypes/board`, joined by `fixtures/live-board.ts`): the prototype, the lesson, designs, the explanation, the report, the package.

What goes from here into a project's room is the real thing too (`fixtures/live-room.ts`): a prototype, a design or a painting, as a picture of how it looks now. She
says who would see it, and only a press takes it there. The room and who is in it are the fixture's, and a page that runs doesn't run on its board: for both there is no
request yet.

## It is one page, and each thing on it knows how much room it has

- **A sheet is laid out by its own width, and not by the window’s** (`container: sheet`): two beside each other are narrow on any screen. Three ways are columns where there is room, and lines where there isn’t.
- **From one width to another its letters aren’t another size from one picture to the next.** How it was stays over how it is, exactly as large, and gives way in 0.3 seconds (`dissolves.ts`).
- **Of many days, those that matter are read and the rest are only seen to be full or free** (`days.ts`). As her calendar comes, the new days open between those there were. Each has its name for whoever asks, also where there is no room to write it.
- **What stands on the page itself is written darker than what stands on paper** (`--self-soft-page`), for the page takes any colour. Measured at the four sizes, by day and by night: nothing read is under 4.5.
- **What is said in the room comes out of its foot**, as everything said there does, and one thing at a time: how the keys are found waits.
- **Nothing is said twice.** Where a button has its word, the label over it is only its key. Whoever’s words are read isn’t also said to be there.
- **The three ways set out together**, each as long as its hours say, and slower over the snow: one sees which is there first.

## The moments of each

Begins; goes on while one talks; is ready, also while one is elsewhere; is used and changed by voice and by hand; fails, with what can be
done; goes back to an earlier version. The Simulation’s buttons make each of what she makes fail: it can’t be begun, breaks off, takes
long, can’t be changed, can’t be saved.

## What goes out, and what doesn’t

- **The mail goes by a press, and by nothing that is said.** «Send it to Inés» makes it ready, and she says so. After the press there are 4 seconds to stop it.
- **What goes into the project is asked for first**, with who would see it: the toy, and nothing of the talk, the letter or the week.
- **The calendar is read, and never written in.** Refused, the week stays as it was and says so.
- **What nobody looked up says so.** The hours, the snow and the sky are simulated here, and each of these things has that written on it.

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
paint, the days, the train, the snow, the sky, the calendar, the page that is pasted, the mail (nothing is sent) and who is in the room. The gears are drawn by the page (`fixtures/gears/`), and what is cut along is their real outline. What the
backend would have to give is in `docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md`, requests 26 to 43.

## Her work is seen from within

For a day two lights went round her while anything ran (c79a6d938), so that one saw that she goes on with something while she talks. They are gone, by Luis's
decision of 28 December 2026, and nothing takes their place round her:

- A line drawn round her takes from her what makes her clean. The rings that come and go with a voice stay: they are the voice.
- It said again what is said better now. Her light goes over the sheet as she makes it, and by her name stands what she is at.
- It was the only sign of one state, that something runs while she rests, speaks or listens; and a ring looks the same whatever it is she does.

So it is told by the glass itself. At work it turns from its heart, and more of a colour runs through it: blue as she thinks, turquoise as she looks something up,
warm as she makes something. While she rests she has that colour altogether; while she speaks or listens it runs through the colour of that. What is wrong is never
coloured over: with no connection, or a microphone that was lost, she looks as that does.

Each step of a talk changes her for the eye: `feels.test.ts` measures it, for speaking and waiting for an answer had come to look the same.

## Nothing is asked before it can be done

Luis, 29 December 2026, of the film with the real Sophia: she spoke of the kite, and waited for the person to do something, when there was no picture yet. It was so. A page she explains is
written line by line, and its drawing shape by shape; but the line that gathers the shapes comes last, so for some thirty seconds there was a sentence that said «change the wind», something to
change it with, and an empty place under it. And her voice, which is told what is on the page, read that sentence aloud.

- **It is drawn before their eyes** (`fixtures/live-drawing.ts`). What has come of the shapes is gathered as it comes, and what the page is in the end is exactly what was written. On six pages that had really
  been written, the first of the drawing is there after a fifth to two fifths of the page, and not after half of it to nine tenths.
- **She draws it** (`fixtures/live-easel.ts`). Each shape is uncovered as she goes over it, a figure of many shapes part by part. While it is looked over once more she goes from one thing on it to the next.
- **What it is used by comes once there is something to use**, with the sentence that says how.
- **She says what she draws, and asks nothing** (`fixtures/live-board-cues.ts`): until it is there she isn't told of what one could do with it, and what the board has her say to fill the time gives way to what she is at.
- **She is at what she names**, on the drawing itself. The line that went round such a thing is gone: it marked the sun as she spoke of the kite.

The board’s program is as it was: all of this is done with what it sends, on its way to the page.

## What a change costs

With twelve things on the table one of them took 1.7 s to open, and all the page stood still meanwhile. None of it was drawing: the styles of the whole page were reckoned
anew some thirty times, 4,300 elements each time. What keeps it small:

- **Written first, measured then.** Where several things change, all of them are written, and only then is any of them measured (`dresses` in `use-stage.ts`).
- **What moves with every frame belongs to its sheet** (`--lit-x`, `--lit-y`, `--sheet-r`, `--by`, registered so that nothing inherits them). The page has her colour
  (`--feels`) once it has come to rest.
- **Nothing is written that is the same.** Designs wrote their names some fifty times a second.
- **No attribute has a name the app’s sheets look for** all through the page (`:has()`): `hidden`, `data-size` and `data-shown` each had everything reckoned anew. What is
  added to the page or taken from it still has: it is done seldom, and all at once.

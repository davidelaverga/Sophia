# Talking with Sophia from Home

One can talk with Sophia without leaving Home, about what Home has or about anything. Simulated where it is aloud, where she makes things, and where she speaks of
the board; what is written there is sent and answered as it is served today.

## The idea

**She has no window on Home, because Home is what she shows things with.** Asked for one's day, the day comes to the front and she goes to it, and says it from there, line by line. What is said is
at the foot of the page, on nothing.

| Who | Is |
| --- | --- |
| **Her light** | where her attention is: with whoever talks to her, at the line she is reading, at the button she is about to press, at what she is making |
| **The pieces of the board** | what answers: the one she speaks of comes first and is larger, and the rest closes up |
| **The line at the foot** | what is said, a sentence at a time; what a piece already says isn't left there once she said it |

It was a card in the front of the board before (d64488d80). A card is one more thing over what one asks about: it had to say what the day's own piece says better.

### What can be asked of Home, and what becomes of it

The rule is one: **what the person can see or press there can be asked for; and nothing else happens than what they would see happen by their own hand.**

| Asked | Happens |
| --- | --- |
| What one has: the day, notes, projects, what waits | Its piece comes first, and is read from there. It stays first until something else is asked, or the talk is over |
| One of the things that wait | It comes first, as if it was pressed |
| To do something that can be undone: a task marked as done | It is done at once by its own ring, and «Undo» is where it always is, pressed or asked for. Asked for later than it can be, she says that it can't |
| To open a project, or a task | She goes to its line and that is pressed. Before that she says that she comes along, and that only they will hear her there ([sophia-in-projects.md](sophia-in-projects.md)) |
| To do something that can't, or that others see | She goes to the button, says what comes of it, and waits for a yes. Then that same button is pressed, and she says it is done once it is told so, never before |
| Something to be made | It is made as the first piece of the board |
| Anything else | It is answered at the foot of the page, and the board is as it was |

- **What was said is what is so.** She says «marked», and not that everyone knows it, for nobody was told yet; and where it isn't got after that, she says so by herself.
- **There is more time to undo in a talk**, 12 s and not 6: it is heard first, and said after. It belongs to the board, and not to the piece that has the task: that may go back while it can still be undone.
- **What nobody can do there, she can't either.** A task of a plan has no ring on Home: she offers to open it where it is.
- **Which one, where they are.** Named more than one, or none, she asks which with the projects first: each is pressed where it is, or named, and none is drawn twice.
- **She reads what is private aloud only as it is asked for**, by its name. Nothing of it is said to whoever only begins to talk.
- **It is the same in writing.** The same piece, the same lines, without a voice.
- **Where nobody tells the talk what goes on, the page does what is plainly asked** (`next/home/talk/asked.ts`, `does.ts`): a task marked by enough of its name, that taken back, a project opened, the day, the notes or the
  projects shown. All that is written has to ask for that, and name one there is; anything else is sent to her as ever. Where the browser hears on the device one can say it instead (`Mic.tsx`): nothing of the voice leaves it.
- **Whoever hears doesn't have to look, and whoever looks doesn't have to hear.**

### How it is told

One value, `Looks` (`next/self/elsewhere.ts`): which piece she speaks of, the line of it she is at, and whether she is by it or back with whoever asked. The board (`features/home`) puts that piece first
(`columnsOf`), lights the line (`use-looks.ts`) and brings it to where it is seen; her light goes there on its own springs (`use-her.ts`). Whoever tells it, tells nothing else: where things are is the board's.
Where something is wrong, or nothing goes on, she is back by the words, whatever that value says (`isAt`).

**It moves calmly.** What a person presses answers at once, on a spring that goes a little past where it stops. What she brings wasn't pressed: it sets out and gets there little by little, in 0.9 s and never past it, as
wide and as high on the way as it is then, so that what is in it is read all the way (`glides`, `features/home/moves.ts`). What comes back as the talk is over only appears, where it is.

## The talk

- **Nothing waits on the page to be written in.** Where one writes, or talks, is with her, and comes and goes with her (`next/home/talk/use-calls.ts`). She is pressed; or one only begins to write, and she comes with the
  first letter in it already. Until that was done once on a device she says so herself: «Press me, or just type». In a talk there is no field, but for whoever asks to write.
- **She doesn't listen until she is asked to.** Pressed she is there, and «Talk» is another press. It opens with nothing of what was said before, but for what she still asks.
- **She is the same one, and there is one of her.** What she feels, how she stands and breathes and how near she is are one thing for Home and their own space (`next/self/presence.ts`).
- **It says the same, in the same words**, whatever happens (`features/personal/face/told.ts`): on its way, with her, not got, no connection, muted, unplugged. What didn't get there is back in the field.
- **The board makes room.** What waits is two lines and the way to the rest, and the page has as much under it as what is said takes.
- **It goes on where one goes.** To their own space, or back Home, in the middle of a sentence, nothing is cut. Anywhere else she hears no more, and where the talk isn't shown soon after it was carried it
  ends by itself (`next/self/elsewhere.ts`).
- **How it ends.** Hung up, with nothing asked, it goes by itself; «Close» and Esc put it away, and with nothing said a press anywhere else does. The board is as it was, and one is where one was on it. What was written
  and not sent is kept, and said in its piece. What she answered was read there: it isn't told as news.

## What she makes while one is on Home

- **It is made on the board, and stays there while one talks** (`next/home/talk/Makes.tsx`): as the first piece, from the sheet she begins it on to the thing itself. Once she is done it is used there: a list is
  ticked and written on, a page is tried. It is the same thing that lies in their own space.
- **It is as large as there is room for.** A page of it has most of the board, and the rest makes way in one column.
- **It changes in its place.** Asked to take a line off a list and add another, she goes to the one, it goes into her light, and those under it close up; then she writes the other, and they make way
  (`next/self/things/list.ts`). A list that is only begun is that list from the first moment: nothing stands in for it, and nothing goes away for a change.
- **As she tells of it, she is there.** At the kite as she says «kite», and at the line of a list she names; by its beginning while she names nothing of it (`fixtures/live-hand.ts`). Until 29 December 2026
  she was only at her work here, and told of all of it from the foot of the page.
- **What runs meanwhile is said by her name**, with how long it has taken, as in their own space.
- **While she is at it her light is at its piece**, and not at what comes first: she stands where she works. She asks nothing of whoever isn't with her: that waits.
- **As it is ready, it comes up out of the piece**, with its colours; her light goes out from her twice, in rings, and the piece takes it. Then she goes back.
- **Where that piece isn't in sight** (a phone, a low window) the thing itself comes up from the foot of the page, as what is put away does in their own space. It is opened by a press.

## Not here, and for the owner to say

- What she may know of the work on Home when she is spoken to there, and do of it: today she has the person's own talk and notes, and nothing of their projects (BACKEND_REQUESTS, 21).
- Whether a yes said aloud is enough for what can't be taken back, or it has to be pressed: whoever is in the room can say it. Here both are taken, and nothing leaves the page.
- Whether a talk of one's own goes on in a project, as it does here since 29 December 2026: it is that person's alone, says so, and is over as they join the call.
- By words alone what is said brings nothing forward on the board, as what one writes does: it brought the wrong things. It is whoever understood it that says which piece it is of.

## Checked

`e2e-next/home-does.spec.ts`: a task marked, undone, undone too late, not saved, and not one that can be marked; what comes first meanwhile; and a project opened, named and not, aloud and in writing.
`e2e-next/home-asked.spec.ts`: at four sizes, that each line lit is the one she names, that it is seen, and that the board and the page are as they were after; hung up and cut in on as she reads; in writing; and a
yes, a no and a refusal of what she is asked to do. `e2e-next/home-talk.spec.ts`: by a press, by the keyboard, from one place to the other, and each way a message can fail. Not checked: a real voice, a real phone, a
screen reader.

# Talking with Sophia, with nothing made

30 December 2026. The page's side of a talk by voice between one person and Sophia, on Home and in their own space, ready for a service to be joined to it. No
service has it yet ([requests 17 and 21](../coordination/VIOLET-PILOT/BACKEND_REQUESTS.md)). Until one does nobody calls `direct()` in the app, there is no Talk, and all is as it was.

## What there was

The page knows how to show a talk. Everything that tells it one was in `fixtures/live-self.ts`, which brings all of the live program with it: letters, trips, the board,
Google. A talk alone could not be taken out of it. And a page with any voice at all stopped doing what it does by itself in writing.

## The idea

**The page has a port, and who is behind it is not its concern.** `next/self/talk/port.ts` says what the page has to hear and what it says back. It names no provider and no way
for the sound to travel, for that isn't decided. Whoever joins a service writes one function, `Opens`.

| The page hears | The page says |
| --- | --- |
| `joined`; `words`, as they come, each with when it was said | `mutes` |
| `kept`: that turn is written down, under its id | `cuts`: the person goes in on her, and how far she was heard |
| `asked`: the person asked for something to be done | `did`: what the page did of it, or nothing |
| `sounds`: her voice begins, or stops | `puts`: what was heard wrong, put right |
| `weak`, `unplugged` | `wrote`: said to her in writing, in the middle of the talk |
| `left`: so many minutes | `micAgain`, `ends` |
| `over`, and why | |

## What the person gets

- They press Talk. What each of them says is seen as it is heard. They mute themselves, go in on her, put a word right, write in the middle of it, and hang up.
- **What Home does in writing it does aloud too**, and by the same code: a task marked, a project opened, the day shown. The service says that something was asked for. The page does it and says
  what came of it, and only then does Sophia say so. What the page can't do is hers to answer.
- **Nothing is there twice.** The service writes the spoken turns down, so they are served as well. Those that were heard here are seen once, as they were heard.
- It goes on between Home and their own space. **Into a project it doesn't go**: she would know nothing of it there. It ends, and it is said where one can talk to her.

## What can go wrong, and what is said

| Happens | Said | Can be done |
| --- | --- | --- |
| The browser doesn't allow the microphone, or there is none | whose it is to allow, or that she can't hear | try again, write instead |
| She already talks with them in another window | that, and where to hang up | try again, write instead |
| Their time is used up, as they begin or in the middle | that, and that they can write | write instead |
| Two minutes are left, and one | by her name, while nothing else is said there | |
| There is no service, or it stops | that she can't talk just now, or was cut off; all that was said is here | try again or talk again, write instead |
| The connection is weak; the microphone is unplugged | as today | as today |
| Nobody spoke for long, and the service ended it | that she stopped listening, and why | talk again |
| The space is emptied in the middle | nothing: it all goes, with the talk | |
| Hung up before she was there | nothing: whatever comes later is let go | |

## What was said last, beside something else

Found as pictures were taken: a report about the tides was opened, and beside it stood what she had said about gears. What was said last was seen beside whatever was open.

**Something that is opened to be looked at has beside it only what was said with it.** The rest makes way until something is said again, and is where all that was said is. It stays
while she speaks or asks, while a talk is on, and where nothing is open.

## Checks

- `next/self/talk/*.test.ts`: every row of the table above, the words as they are heard, a turn that is kept, and a talk that is ended before it began.
- `next/self/said.test.ts`: what stays beside what is open, and no turn seen twice.
- `e2e-next/talking-alone.spec.ts`, over a service that is made up (`fixtures/talk-service.ts`, `fx=self=talk`): Home and their own space, in writing and aloud, and into a project.
- The same function over the real voice (`fixtures/live-talk.ts`, `self=voice` in the live program). It costs money and needs a key, so it is run by hand: `/?work=lost&demo=1&people=6&clean=1&scene=1&fx=map,map=many,map=at-11,knows,figures,self=voice`.

## With her real voice

30 December 2026: seven talks with `gpt-live-1.2` in the live program, on Home and in Personal, spoken by a synthetic voice. They cost 37 cents. What she is told as such a talk begins is in
`apps/studio/live/alone.mjs`, for whoever serves one. A task was marked, the day shown and a project opened by voice; asked for a letter she said that she can't write it here yet.

What only the real voice showed, and is put right:

- People begin with «Now», «Okay, so» or «Thanks, and», and a pause makes two lines of one wish. What is asked is looked for in all that was said, and then in its last sentences.
- Spoken over, she stops by herself. What she had still to say was written down as said. Now it ends where she was heard.
- **Cut in on by the button, she was silent for four seconds and went on with her story.** Told only to know it, she goes on. A direct instruction ends it. A service has to do the same.
- The day was in front of the person for eight seconds before she said so. Now she says it as it comes.

## Not done here

What she makes (requests 18, 26), Sophia inside a project (44), and the service itself. The flag comes with whoever joins it.

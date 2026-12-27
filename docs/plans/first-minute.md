# The first minute: what Sophia is, and the first thing made with it

> 2026-12-23 · Luis · mandate and design note · after [one-moment](one-moment.md) · the pilot only, local

## Why

Luis: «alguien que nunca vio Sophia entiende qué es y logra algo útil en su primer minuto, sin tutorial». Someone new saw «Sign in
to Sophia» and nothing else, and once in was asked for a project's name and taken to an empty room.

## Before they are in

The sign-in asks for an email and says in one sentence what this is, Luis's own: «Where your team and Sophia think together.» Under it,
for whoever this device doesn't know, «See how Sophia works» (`next/way-in/Scene.tsx`). It is asked for, and never plays by itself.

At first it did: Home's pieces played around the sign-in, with «Lucía and Tomás are meeting» and «You decide». Luis asked why someone
with no account sees who is meeting, and whether it knows who they are. It didn't, but Home's own piece says that something is
happening now, and «you» speaks to someone it can't know. So:

- The one piece holds one thing: how she works takes the place of the sign-in, and «Back to sign in», or Escape, brings that back with
  what was written in it. The two are never seen together.
- It says «This is an example, not a real team.» Nobody is named, nothing has a date, nothing says «you», and nothing in it looks as if
  it could be pressed (`scene.test.ts`).
- It tells only what she does today: she is asked for a report in a meeting and writes it, everyone in the project can read it, and what
  they decide stays in the project. The first one had a question asked in a meeting taken to whoever decides, and its answer put on their
  day: neither happens. A decision to be answered comes from a plan of work, and is kept with it.

It is played once and stays as it ends. With less motion asked for, its pieces come in place; a screen reader has the same five sentences
in order. On a short phone the page goes down with what comes.

## Once they are in

One thing to do at a time, in Home's first piece, and each is a real record they see arrive on their board
(`next/home/begin.ts`, `Begin.tsx`):

1. **What are you working on?** Its name makes the project, and it comes to the board.
2. **Who works on it with you?** An address, and Sophia emails them an invitation; or «I'm on my own for now».
3. **When do you first meet?** Three times, a press each; it is on their day at once. Or «Not yet».

Then Home goes on as anyone's: their next meeting, or, with nothing in the project yet, telling Sophia what it is for. The board
begins with them and what comes first, in the middle, where the way in had them, and widens as there is something to put on it. A
piece says what it is for as it comes the first time. Whoever leaves in the middle finds it as they left it: where they were is known
from their records and one line this device keeps (`sophia.home.begin.v1.<account>`).

Nothing is made up on the board: no sample project, no sample task. All three are the Studio's own actions, with one key for each
asking, so one with no reply is never done twice. An invitation whose email didn't go out says so, with its link to be copied.

## What loads

One sentence at a time, each for long enough to be read (`next/home/readable.ts`): «Opening your Home» is all there is to say of what
takes under two seconds. The day has its place from the beginning, with the date, which is known, and what is on it goes under it.

## To be seen by hand

`/?work=lost&demo=1&clean=1&way=1&fx=map,figures,new` (`new=unsent`, `new=lost`): what is made there is kept for the tab, and no email
is sent.

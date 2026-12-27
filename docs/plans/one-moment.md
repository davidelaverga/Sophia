# One moment: the sign-in, what loads and Home

> 2026-12-23 · Luis · mandate and design note · the pilot only (`VITE_SOPHIA_NEXT` and `VITE_SOPHIA_MAP`), local

## Why

Luis: «desde que abro Sophia hasta que uso mi dashboard, todo se siente como una sola toma, sin cortes». The sign-in was a dark
room with a blurred light, the opening another dark one with a bar, and Home a light page with a glass light: three worlds, and a
jump between each two.

## What it is

Home has its first piece in white, with her light over the corner of it. **The sign-in is that piece.** It asks where the email
goes, turns into «Check your email» with the code's own places, turns into what is being opened, and goes to its place on the
board, where it says what is still being read until it is the first thing of the day.

- **One light.** The page paints a seed of her from the first frame (`public/entry.css`); the app grows her out of it
  (`next/way-in/her.ts`). She leans towards who writes, shakes at what is wrong, leaps at what is right and thinks while something
  goes. On the board each piece comes out of her. As she gets to her corner the board's own light takes her place in the same frame
  and in step: there is always one of her, never none and never two.
- **One ground.** Home's, by day and in the evening, from the first frame. A place that isn't Home has the day's, which is its own.
- **One person.** Whoever asked this device to remember them is greeted by their name and figure, the very piece they are on Home,
  and it goes there. `sophia.remembered.v1` holds their account, address and name, only if they turned it on; it stays after they
  sign out, as the switch says, and is gone as they press «I’m not …». It signs nobody in.
- **What loads is the board.** A piece stands once what it says is known, under the ones over it, so nothing that stands is moved.
  Only what is so is said: «Finding your projects», «4 projects found», «Checking what needs your answer». Nothing is said of what
  takes less than 300 ms. Past six seconds it says what is missing and what can be done meanwhile.

## How it goes from one to the other

`app/passage.ts` is all the two know of each other: the way in tells where its pieces stand, Home takes them from there
(`features/home/moves.ts`), and any other place only says it is there (`Lands`). What the way in leads to is drawn once the way in
is up, so it is never there first. A way in that can't be fetched is none: today's own screens are used.

Auth is as it was: the same email with a link and a code, the same check, the same limits and refusals (`app/auth.ts`,
`app/send-again.ts`). An invitation, the terms, Build review and a build with no Auth keep their own doors.

## The first thing Home says

1. **The first time:** «Create your first project», with its name and one press.
2. **Back after four hours or more:** how many new things need them and since when, and to begin with this one.
3. **Nothing waiting:** what they had begun, or whom they meet next; only with neither, that nothing is waiting.
4. **A meeting in ten minutes or less:** to join it, and what of its project to answer before.
5. **Offline:** what was read stays, with its hour, and is read again by itself once they are back.

These are rules over the records (`features/home/moment.ts`, `at-rest.ts`, `next/home/last-here.ts`). No model is asked, and
nothing on the page says one was.

## To be seen by hand

The pilot's page (`vite.next.config.ts`, :5194), with an email that is never sent and `123456` for a code:
`/?work=lost&demo=1&clean=1&way=1&fx=map,map=many,map=here,figures,opens`. `way=known`, `slow`, `stall`, `down`, `limit`;
`fx=back`, `empty`, `slow`, `projects-late`, `projects-fail`, `map=soon`, `map=at-21`; `first=1` for someone with nothing yet.

## Before it ships

- The privacy notice says that signing out removes what is personal: it has to say that whoever turns «Remember me on this
  device» on stays remembered.
- The words: approved by Luis, 2026-12-23.

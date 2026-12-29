# Navigation: where one can go, and what there is here

## What was wrong

Measured on 2026-12-29, with the pilot on:

- Knowledge, Tasks and Updates were only inside a project. From Home, one's own space and the list of projects there was no way to them, and the search
  answered “Nothing does that” to `knowledge`, `updates` and the name of any report.
- Inside a project there was no way to one's own space, by the bar nor by the search.
- The three places were at the right on Home, in the middle in a box in the others, and not there at all in a project, where “Projects” was a crumb at the
  left. Her mark was 45, 56 or 84 px from the window by the page.

A person who sees “Knowledge” in one project and nowhere else looks for it, and asks themself whether the rest of the app has any.

## What it is now

1. **At the right, always the same:** Home, Personal, Projects, then the account. In every page, at the same place to the pixel. What a page has of its own
   (“Only you”, Invite) is before them and moves nothing.
2. **At the left, what there is here:** in the projects a pill says which one, and beside it are its sections. “All projects” has Overview, Tasks, Knowledge
   and Updates; a project has its own six. The pill has every project: one goes from one to another at the same section.
3. **The search has everything from anywhere:** the sections of every project and of all of them, the other projects, one's own space, and each task and
   report by its name, with the project it is in.
4. **One's own space has none of a team's sections.** It is private, and stays so.

## How it is built

- `src/app/PlacesNav.tsx` is the three places; `PlacesBar`, `ProjectHeader` and Home's row use it. `src/next/room-look/bar.css` dresses the one bar.
- `/work/tasks`, `/work/knowledge` and `/work/updates` (`src/app/route.ts`, `AllView`). Without the room (`VITE_SOPHIA_MAP`) they are the list.
- `src/features/map/AllMap.tsx` is the project's own page (`ProjectMap.tsx`) given the pieces of all of them (`of-all.ts`, pure). Each says whose it is, and
  pressed it is gone to in its own project. Nothing is written from there but “Mark as seen”, that marks each project up to where it was read.
- What there is to be found is read when the search opens, and not before (`src/features/search/Everything.tsx`).
- Today's Studio, without the pilot, is as it was.

## What it doesn't do

- Goals and Map are of one project: their pieces are placed by the goals of it.
- Who is in a project, and its meetings, are not in “All projects”.

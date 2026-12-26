// A person's projects as rooms (docs/plans/studio-room.md): each is the Studio's own room, seen from outside and over its
// front wall, with its goals on the table there and its name before it. They stand in rows, in the list's order. Going into
// one is the eye going down into that very room. Pure; shelf.ts has them with the rooms open and clear.
import { rad } from './camera.ts'
import { boxOf, chartOf, union, type Chart, type Land } from './map-layout.ts'
import { modelOf, stood, type Model, type Shelved } from './shelf.ts'

/** How many of the map's units a metre is; and in metres: how far out a wall is, how much of the map is behind the back one
 * as it stands up, the room for a name before it, and what is between two of them. */
export const METRE = 100
const ROOM = { out: 6, behind: 2.6, name: 4.4, apart: 1.1 }
/** How far before the wall its name begins. */
const NAMED = 0.7
/** What the table takes of a project, in metres; and no goal is larger than so, however few there are. */
const ON_TABLE = { w: 2.66, h: 1.7 }
const LARGEST = 0.34
/** A window is wider than it is tall: many are in two long rows and not in three. */
const inRow = (n: number) => (n > 8 ? 6 : 4)

/** From the middle of one to the middle of the next: across, in metres. */
export const PITCH = { x: ROOM.out * 2 + ROOM.apart, y: ROOM.out * 2 + ROOM.behind + ROOM.name }

export interface RoomAt {
  id: string
  /** Where the middle of its table is on the map. */
  x: number
  y: number
}

/** In as many rows as it takes, none of them with one more than another but the first, and each in the middle. */
export function placesFor(n: number): { x: number; y: number }[] {
  const rows = Math.max(1, Math.ceil(n / inRow(n)))
  const [least, more] = [Math.floor(n / rows), n % rows]
  return Array.from({ length: rows }, (_, row) => {
    const has = least + (row < more ? 1 : 0)
    return Array.from({ length: has }, (_c, i) => ({
      x: (i - (has - 1) / 2) * PITCH.x * METRE,
      y: row * PITCH.y * METRE,
    }))
  }).flat()
}

function groundOf({ id, title }: Shelved, { x, y }: RoomAt): Land {
  const box = {
    left: x - ROOM.out * METRE,
    top: y - (ROOM.out + ROOM.behind) * METRE,
    right: x + ROOM.out * METRE,
    bottom: y + (ROOM.out + ROOM.name) * METRE,
  }
  return {
    island: { id: `project:${id}`, goal: null, title, outcome: null, done: 0, total: 0, tasks: [], results: [] },
    form: 'ground',
    of: id,
    size: 0,
    x,
    y,
    name: { x, y: y + (ROOM.out + NAMED) * METRE },
    aim: { x: box.left, y: box.top, w: box.right - box.left },
    spots: [],
    beyond: 0,
    box,
  }
}

/** Its goals on its table, in the middle of it. */
function laid(id: string, model: Model, { x, y }: RoomAt): Land[] {
  const { w, h } = boxOf(model)
  const size = Math.min((ON_TABLE.w * METRE) / w, (ON_TABLE.h * METRE) / h, LARGEST)
  return stood(id, model, size, { x: x - (w * size) / 2, y: y + (h * size) / 2 })
}

export function roomsOf(projects: readonly Shelved[]): { chart: Chart; rooms: readonly RoomAt[] } {
  if (projects.length === 0) return { chart: chartOf([]), rooms: [] }
  const places = placesFor(projects.length)
  const rooms = projects.map(({ id }, i): RoomAt => ({ id, x: places[i]?.x ?? 0, y: places[i]?.y ?? 0 }))
  const all = projects.flatMap((project, i) => {
    const [room, model] = [rooms[i], modelOf(project)]
    return room ? [{ ground: groundOf(project, room), goals: model ? laid(project.id, model, room) : [] }] : []
  })
  return {
    rooms,
    chart: {
      // What stands on a table is under the pointer before the room is.
      lands: [...all.flatMap((a) => a.goals), ...all.map((a) => a.ground)],
      box: union(all.map((a) => a.ground.box)),
      // Straight before them, and from over their front walls.
      look: { pose: { turn: 0, up: rad(46), held: 1, leans: 0.08 }, most: 0.5, least: 0.05, lens: 3.4 },
    },
  }
}

// Puts the Studio's room round each of a person's projects (docs/plans/studio-room.md, rooms.ts), with what the list knows of
// it: a light on the table for each who is in it now, and Sophia's own while she is there with them. The one that is pointed
// at is the one the eye is about to go into.
import { useEffect, useState } from 'react'
import type { ProjectSummary } from '@sophia/contracts'
import { METRE, type RoomAt } from './rooms.ts'
import { onTable } from './set/lie.ts'
import { neededFor, type Building } from './set/office.ts'
import { lastIn } from './set/now-in.ts'
import { officeOf } from './set/kept-office.ts'
import { solidRoom } from './set/solid.ts'
import { haveRoom, noRoom, useWorld } from './world/world.ts'

const WHO = 'projects'

export type Lived = Pick<ProjectSummary, 'projectId' | 'room'>

/** Whether the rooms are here to be shown. */
export function useRoomsHere(wanted: boolean, projects: readonly Lived[]): boolean {
  const world = useWorld()
  const [here, setHere] = useState(false)
  // Every building there is among them; while they are read there is none to show.
  const needed = [...new Set(projects.flatMap((p) => neededFor(officeOf(p.projectId))))].toSorted().join(' ')
  useEffect(() => {
    if (!wanted || !world || world === 'none' || needed === '') return undefined
    let live = true
    void Promise.all(needed.split(' ').map((one) => solidRoom(one as Building))) // oxlint-disable-line typescript/no-unsafe-type-assertion
      .then((all) => {
        if (!live) return
        for (const one of all) world.scene.furnish(one)
        // Who was at the table next door goes from it.
        world.scene.seats([])
        setHere(true)
      })
      .catch(() => undefined)
    return () => {
      live = false
      setHere(false)
    }
  }, [world, wanted, needed])
  useEffect(() => {
    if (!wanted && world) noRoom()
  }, [wanted, world])
  return here && wanted
}

/** `on` is the one that is pointed at, and `calls` the one whose call this person is in. */
export function useRooms(
  here: boolean,
  rooms: readonly RoomAt[],
  projects: readonly Lived[],
  { on, calls }: { on: string | null; calls: string | null },
): void {
  const [first] = useState(lastIn)
  const [main, setMain] = useState<string | null>(null)
  if (on !== null && on !== main) setMain(on)
  useEffect(() => {
    const own = [main, first].find((id) => rooms.some((r) => r.id === id)) ?? rooms[0]?.id
    const at = rooms.find((r) => r.id === own)
    if (!here || !own || !at) return
    haveRoom(WHO, {
      room: own,
      office: officeOf(own),
      which: 'wide',
      lie: onTable({ metre: METRE, x: at.x, y: at.y }),
      own: false,
      awake: false,
      behind: false,
      rooms: {
        main: own,
        all: rooms.map(({ id, x, y }) => {
          const room = projects.find((p) => p.projectId === id)?.room
          return {
            id,
            office: officeOf(id),
            x: x / METRE,
            y: -y / METRE,
            // One is in it oneself before the list has read that again.
            people: Math.max(room?.people.length ?? 0, id === calls ? 1 : 0),
            sophia: room?.sophia === true,
            pointed: id === on,
          }
        }),
      },
    })
  }, [here, rooms, projects, main, first, on, calls])
  useEffect(() => (here ? () => haveRoom(WHO, null) : undefined), [here])
}

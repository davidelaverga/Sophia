// What Sophia speaks of, in a section of the project (hers.ts): where each thing stands on the page, and the one she is at comes forward as it does under
// one's own hand. What has no place of its own here is where the rest of its group is told of, or at its goal.
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { tokenSubject } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import type { View } from '../../app/route.ts'
import { useTasksOf } from '../home/tasks-of.ts'
import { haveFront, havePlaces, usePieceOfHers, type Place } from './hers.ts'
import type { Chart, Land, Spot } from './map-layout.ts'
import { piecesOf, todosOf, type Island } from './map-model.ts'

const LEAST = 6
/** What goes out into the ground under a talk (next/room) isn't seen there; nor what is under whoever is at the door, who on a phone are over it. */
const OVER = '.ht[data-room], .map:has(> .ht[data-on-bar]) .door'
export const footOf = (): number =>
  Math.min(window.innerHeight, ...[...document.querySelectorAll(OVER)].map((one) => one.getBoundingClientRect().top))
/** Where it is seen; null where it isn't, or is out of the window. */
function seen(el: Element | null | undefined): DOMRect | null {
  if (!el?.checkVisibility({ visibilityProperty: true })) return null
  const rect = el.getBoundingClientRect()
  const isIn = rect.right > 0 && rect.left < window.innerWidth && rect.bottom > 0 && rect.top < footOf()
  return isIn && rect.width >= LEAST && rect.height >= LEAST ? rect : null
}
const isOf = ({ island }: Land, key: string) => island.id === key || piecesOf(island).some((p) => p.key === key)

interface Section {
  stage: RefObject<HTMLElement | null>
  chart: Chart
  homes: ReadonlyMap<string, Island>
}
/** Where there is no room for it here: at how many more there are of its group, or at the name of that. */
function groupIn({ stage: { current: stage }, chart, homes }: Section, key: string): Place | null {
  const nth = chart.lands.findIndex((land) => isOf(land, key))
  const land = stage?.querySelectorAll('.lands > .land')[nth]
  const itself = chart.lands[nth]?.island.id === key
  const goal = CSS.escape(homes.get(key)?.id ?? key)
  const more = itself ? null : seen(land?.querySelector('.land-more'))
  if (more) return { rect: more, itself, bare: false }
  const name = seen(land?.querySelector('.land-name'))
  if (name) return { rect: name, itself, bare: true }
  const pile = seen(stage?.querySelector(`.above-goal[data-island="${goal}"] .above-name`))
  return pile && { rect: pile, itself, bare: false }
}
/** Its words, where they are beside it and not on it: it is stood at by those. */
const BARE: ReadonlySet<string | undefined> = new Set(['side', 'under', 'line'])
function placeIn(section: Section, key: string): Place | null {
  const el = section.stage.current?.querySelector<HTMLElement>(`.piece[data-key="${CSS.escape(key)}"]`)
  const rect = seen(el)
  return rect ? { rect, itself: true, bare: BARE.has(el?.dataset['face']) } : groupIn(section, key)
}

/** What is pointed at: the piece, and the goal. */
interface Pointed {
  on: Spot | null
  lit: Land | null
}
/**
 * The one she is at is as what is pointed at, and `hers` is its key: the piece, and else the goal it is of. A hand that only rests somewhere takes nothing
 * from it.
 */
export function useHers(
  section: Section & { spots: ReadonlyMap<string, Spot> },
  pointed: Pointed,
): Pointed & { hers: string | null } {
  const { chart, spots, homes } = section
  const now = useRef<Section>(section)
  now.current = section
  useEffect(() => havePlaces((key) => placeIn(now.current, key)), [])
  const key = usePieceOfHers()
  if (key === null) return { ...pointed, hers: null }
  const on = spots.get(key) ?? null
  const goal = homes.get(key)?.id ?? key
  const lit = chart.lands.find(({ island }) => island.id === goal) ?? null
  return { on: on ?? pointed.on, lit: lit ?? pointed.lit, hers: on && key }
}

const TODOS = 'todos'
interface Front {
  projectId: string
  identity: Identity
  title: string
  view: View
  islands: readonly Island[]
  fresh: ReadonlySet<string> | null
  whole: boolean
}
/** What of the project is in front of the person, for whoever speaks of it; nothing where it is no project in particular. */
export function useFront(is: Front, on = true): void {
  const { projectId, identity, title, view, islands: planned, fresh, whole } = is
  // What people gave each other to do is asked for with the rest, whichever section it is asked in.
  const given = useTasksOf(projectId, identity, on)
  const islands = useMemo(() => {
    const todos = planned.some(({ id }) => id === TODOS) ? null : todosOf(given, tokenSubject(identity.token))
    return todos ? [...planned, todos] : planned
  }, [planned, given, identity.token])
  useEffect(
    () => (on ? haveFront({ projectId, title, view, islands, fresh, whole }) : undefined),
    [on, projectId, title, view, islands, fresh, whole],
  )
}

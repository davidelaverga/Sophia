// The board of the Studio's room while people talk (docs/plans/studio-room.md, board.ts). What someone asks is over their
// head for as long as it takes to read, and then it is on the board: it goes there, from them, or from her light if it was
// for her. Seen only: a screen reader has the same in the chat and in Tasks.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { DiscussionEntry, Snapshot } from '@sophia/contracts'
import { readBoard } from '../../../api/work.ts'
import { tokenSubject } from '../../../app/auth-callback.ts'
import type { Identity } from '../../../app/dev-identity.ts'
import { readFor } from '../../figure/said.ts'
import { shortName, type RoomParticipant } from '../../voice/room-view.ts'
import { boardKey, projectBoard } from '../../work/planning/project-board.ts'
import { islandsOf, type Island } from '../map-model.ts'
import { askedSince, doingIn, movingIn, onBoard, type Asked, type Doing } from './board.ts'
import { useSetPlace } from './now.ts'
import { boardOn } from './place.ts'
import './meeting-board.css'

interface Props {
  stage: RefObject<HTMLElement | null>
  projectId: string
  identity: Identity
  snapshot: Snapshot
  people: readonly RoomParticipant[]
  /** When this person came into the call. */
  since: number
}

const NONE: readonly Island[] = []

/** The project's work, from where Tasks and the map read it. */
function useIslands({ projectId, identity: { name, token }, snapshot }: Props): readonly Island[] {
  const { data, dataUpdatedAt } = useQuery({
    queryKey: boardKey(projectId, name),
    queryFn: ({ signal }) => readBoard(token, projectId, projectBoard(projectId), signal),
  })
  return useMemo(
    () => (data ? islandsOf(snapshot, data.goals, tokenSubject(token), dataUpdatedAt) : NONE),
    [data, dataUpdatedAt, snapshot, token],
  )
}

/** What was seen under way in each call, so it is still said to be done after a look at another section. */
const underWay = new Map<string, Set<string>>()

function useDoing(props: Props): Doing[] {
  const islands = useIslands(props)
  const call = `${props.projectId} ${String(props.since)}`
  return useMemo(() => {
    const seen = underWay.get(call) ?? new Set<string>()
    if (!underWay.has(call)) underWay.clear()
    underWay.set(call, seen)
    for (const key of movingIn(islands)) seen.add(key)
    return doingIn(islands, seen)
  }, [islands, call])
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** It leaves a little before the note over them is gone (figure/said.ts); hers has reached her light by then. */
const LEAVES = { note: 90, hers: 420 }

/** Where what was asked is before it is on the board: the note over them, or her light. */
function fromWhere(stage: HTMLElement | null, { id, toSophia }: Asked): DOMRect | null {
  const at = toSophia ? ':scope > .light' : `.over-note[data-note="${CSS.escape(id)}"] > .over-note-is`
  return stage?.querySelector(at)?.getBoundingClientRect() ?? null
}

/** What is on the board of what was asked: what was there when one came, and each other once it has been read. */
function useLanded(asked: readonly Asked[], people: readonly RoomParticipant[], stage: RefObject<HTMLElement | null>) {
  const [there, setThere] = useState<ReadonlyMap<string, DOMRect | null>>(() => new Map(asked.map((a) => [a.id, null])))
  const waits = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  useEffect(() => {
    for (const one of asked) {
      if (there.has(one.id) || waits.current.has(one.id)) continue
      const land = () => setThere((was) => new Map([...was, [one.id, fromWhere(stage.current, one)]]))
      const noted = people.some((p) => p.identity === one.by)
      const reads = noted && !calm() ? readFor(one.text) - (one.toSophia ? LEAVES.hers : LEAVES.note) : 0
      waits.current.set(one.id, setTimeout(land, reads))
    }
  }, [asked, people, there, stage])
  useEffect(() => {
    const all = waits.current
    return () => {
      for (const timer of all.values()) clearTimeout(timer)
      all.clear()
    }
  }, [])
  return { here: asked.filter((a) => there.has(a.id)), from: (id: string) => there.get(id) ?? null }
}

const FLIES = { duration: 680, easing: 'cubic-bezier(0.22, 0.8, 0.24, 1)' }

/** What has come to its place: it is there from then on, also after the board was out of sight. */
const landed = new Set<string>()

/** A question, come from where it was asked. */
function Question({ asked: { id, text, who, toSophia }, from }: { asked: Asked; from: DOMRect | null }) {
  const line = useRef<HTMLLIElement>(null)
  const [came] = useState(from)
  useLayoutEffect(() => {
    const el = line.current
    if (!el || !came || landed.has(id) || calm()) return
    landed.add(id)
    const to = el.getBoundingClientRect()
    const k = toSophia ? 0.12 : 1
    const by = toSophia
      ? { x: came.x + came.width / 2 - to.x, y: came.y + came.height / 2 - to.y }
      : { x: came.x - to.x, y: came.y - to.y }
    el.animate(
      [
        { transform: `translate(${String(by.x)}px, ${String(by.y)}px) scale(${String(k)})`, opacity: toSophia ? 0 : 1 },
        { transform: 'none', opacity: 1 },
      ],
      FLIES,
    )
  }, [came, id, toSophia])
  return (
    <li ref={line} className="mb-asked">
      <span className="mb-title">{text}</span>
      <span className="mb-who">{toSophia ? `${who}, to Sophia` : who}</span>
    </li>
  )
}

const Work = ({ doing: { title, who, standing } }: { doing: Doing }) => (
  <li className="mb-work">
    <span className="mb-mark" data-standing={standing} />
    <span className="mb-title">{title}</span>
    <span className="mb-who">{standing === 'done' ? ['Done', who].filter(Boolean).join(' · ') : who}</span>
  </li>
)

/** What of the board's height is over her light and the heads before it, less what is over the lines (meeting-board.css). */
const FREE = { of: 0.86, over: 84 }

const nameIn =
  (people: readonly RoomParticipant[]) =>
  ({ actorId, authorName }: DiscussionEntry): string =>
    shortName(people.find((p) => p.identity === actorId)?.name ?? authorName ?? 'Someone')

export function MeetingBoard(props: Props) {
  const { stage, snapshot, people, since } = props
  const place = useSetPlace()
  const doings = useDoing(props)
  const all = useMemo(
    () => askedSince(snapshot.discussion, since, nameIn(people)),
    [snapshot.discussion, since, people],
  )
  const { here, from } = useLanded(all, people, stage)
  const wide = place?.which === 'wide' ? place : null
  const { asked, doing } = onBoard(here, doings, wide ? boardOn(wide).h * FREE.of - FREE.over : 0)
  const written = wide !== null && asked.length + doing.length > 0
  // How the room is goes up to its corner, and leaves the board to this (set.css).
  useLayoutEffect(() => {
    const el = stage.current
    el?.toggleAttribute('data-written', written)
    return () => el?.removeAttribute('data-written')
  }, [stage, written])
  if (!written) return null
  return (
    <div className="meeting-board" data-asked={asked.length > 0 || undefined} aria-hidden>
      {asked.length > 0 && (
        <section>
          <h3>Asked</h3>
          <ul>
            {asked.map((one) => (
              <Question key={one.id} asked={one} from={from(one.id)} />
            ))}
          </ul>
        </section>
      )}
      {doing.length > 0 && (
        <section>
          <h3>
            Under way <span>{doings.filter((d) => d.standing === 'moving').length}</span>
          </h3>
          <ul>
            {doing.map((one) => (
              <Work key={one.key} doing={one} />
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

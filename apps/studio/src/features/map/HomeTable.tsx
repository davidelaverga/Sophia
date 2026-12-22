// The project's model on Home, under the cards (docs/plans/project-map.md): the one the map draws, seen from low as it
// stands at the back of a table. Each card is a piece of it held up: a lit plate is left in its place, the card comes up
// from there and goes back there (`origin`). The one a person looks at is joined to its place by a thread; opened, the
// goal it is about comes close under it. The model leans with the pointer, says what is under it, and a press opens the
// map there. For a screen reader and the keyboard there is one press, the way to the map: every card says its own
// sentence, and the map every name on it. Where it can't be drawn (no WebGL), Home stands without it.
import { useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { Snapshot } from '@sophia/contracts'
import { Icon } from '@sophia/ui'
import { getSnapshot } from '../../api/client.ts'
import { readBoard } from '../../api/work.ts'
import { accountOf, tokenSubject } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { snapshotKey } from '../studio/useProjectFeed.ts'
import { boardKey, projectBoard } from '../work/planning/project-board.ts'
import type { BoardView } from '../work/planning/board-view.ts'
import type { Camera, View } from './camera.ts'
import { changesOf, changesWords, recall } from './map-changes.ts'
import { LONG, type Chart, type Spot } from './map-layout.ts'
import { doneOf } from './map-model.ts'
import { ModelView, type Sight } from './scene/ModelView.tsx'
import { topOf, type Now } from './scene/solids.ts'
import {
  lyingOf,
  PHONE,
  pieceOf,
  stemOf,
  tableAim,
  tableView,
  underPoint,
  type Asking,
  type Lying,
  type Stem,
  type Under,
} from './table.ts'
import { useGaze } from './use-camera.ts'
import { useChart } from './use-chart.ts'
import { hashOf } from './use-where.ts'
import { useWire, type Seat } from './use-wire.ts'
import './map-tokens.css'
import './home-table.css'

interface Looked {
  front: readonly Asking[]
  looked: string | null
  pointed: boolean
  /** Its larger view is open. */
  open: boolean
}

export interface HomeTableProps {
  identity: Identity
  projectId: string
  /** The cards in front, and the one that is looked at. */
  looked: Looked
  /** Given where each card's piece is on the screen, once the model is drawn. */
  origin: RefObject<((card: string) => Lying | null) | null>
  /** Where the way to the map stands, in the dock. */
  door: HTMLElement | null
  /** Opens the map, at a place of it when one is named. */
  onOpen: (hash: string) => void
}

const SEE_MAP = 'See the whole map'
const PACE = 60_000

/** The project as its own screen reads it, from the same place in the cache: opening it later is instant. */
function useProject(projectId: string, { name, token }: Identity, asked: string) {
  const snapshot = useQuery({
    queryKey: snapshotKey(projectId, name),
    queryFn: ({ signal }) => getSnapshot(token, projectId, signal),
    refetchInterval: PACE,
  })
  const board = useQuery({
    queryKey: boardKey(projectId, name),
    queryFn: ({ signal }) => readBoard(token, projectId, projectBoard(projectId), signal),
    refetchInterval: PACE,
  })
  // A card that came or left was a record that changed: what it is about is read again, and stands as it is now.
  const again = board.refetch
  const seen = useRef(asked)
  useEffect(() => {
    if (seen.current === asked) return
    seen.current = asked
    void again()
  }, [asked, again])
  return { snapshot: snapshot.data, board: board.data, boardAt: board.dataUpdatedAt }
}

export function HomeTable(props: HomeTableProps) {
  const { snapshot, board, boardAt } = useProject(
    props.projectId,
    props.identity,
    props.looked.front.map((card) => card.id).join(' '),
  )
  // The room is kept while it is read: what stands over it doesn't move when the model comes.
  if (!snapshot || !board) return <div className="vh-under" />
  return <Table {...props} {...{ snapshot, board, boardAt }} />
}

type TableProps = HomeTableProps & { snapshot: Snapshot; board: BoardView; boardAt: number }

/** The window, and the room the page leaves for the table in it: read again whenever either may have moved. */
function useRoom(
  stage: RefObject<HTMLElement | null>,
  room: RefObject<HTMLElement | null>,
  open: boolean,
  moved: () => void,
) {
  const [view, setView] = useState<View | null>(null)
  useLayoutEffect(() => {
    const [el, own] = [stage.current, room.current]
    if (!el || !own) return undefined
    const dock = own.closest('.vh-page')?.querySelector('.vh-footer')
    const read = () => {
      const [all, is] = [el.getBoundingClientRect(), own.getBoundingClientRect()]
      // Where the page goes on under the dock, the table ends where the dock begins.
      const bottom = Math.min(is.bottom, dock?.getBoundingClientRect().top ?? is.bottom)
      // A card that is open stands lower than the others did: the table begins under it.
      const card = open ? own.closest('.vh-page')?.querySelector<HTMLElement>('[data-focus]') : null
      const top = card ? Math.max(is.top - all.top, card.offsetTop + card.offsetHeight) : is.top - all.top
      const next = tableView(all.width, all.height, { top, bottom: bottom - all.top })
      setView((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next))
      moved()
    }
    read()
    const sizes = new ResizeObserver(read)
    for (const it of [el, own, own.parentElement]) if (it) sizes.observe(it)
    window.addEventListener('scroll', read, { passive: true })
    return () => {
      sizes.disconnect()
      window.removeEventListener('scroll', read)
    }
  }, [stage, room, open, moved])
  return view
}

/** How long the model takes to come up to its place as Home opens. */
const OPENS = 1100
/** How long after another card is looked at the table may still be given another room by it. */
const FLIES = 700

/** Looks at the table as it stands; on a phone, or under an open card, at the goal that card is about. */
function useTableLook(
  stage: RefObject<HTMLElement | null>,
  chart: Chart,
  view: View | null,
  { spot, open }: { spot: Spot | null; open: boolean },
  seen: See,
) {
  const page = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    page.current = stage.current?.closest<HTMLElement>('[data-next]') ?? null
  }, [stage])
  const gaze = useGaze(stage, page, { view: view ?? NO_VIEW, seen })
  const land = (spot && chart.lands.find((l) => l.spots.includes(spot))) ?? null
  const near = land !== null && (open || (view?.w ?? 0) <= PHONE)
  const aim = useMemo(
    () => (view ? tableAim(chart, view, near ? land : null, open) : null),
    [chart, view, near, land, open],
  )
  const last = useRef<{ on: string; since: number } | null>(null)
  useEffect(() => {
    if (!view || !aim) return
    const was = last.current
    const on = near ? `${land.island.id}:${String(open)}` : ''
    const now = performance.now()
    last.current = { on, since: was?.on === on ? was.since : now }
    if (!was) {
      gaze.to({ ...aim, k: aim.k * 0.82 }, 0)
      gaze.to(aim, OPENS)
      return
    }
    // The page moved: the table goes with it, at once. Another card: it is flown to.
    gaze.to(aim, now - last.current.since < FLIES ? undefined : 0)
  }, [gaze, view, aim, land, near, open])
  return gaze
}

type See = (c: Camera, view: View) => void
const NO_VIEW: View = { w: 1, h: 1, clear: { left: 0, top: 0, right: 0, bottom: 0 }, low: true }

/** What the pointer is over, and where its name stands. */
interface Over extends Under {
  stem: Stem
}

/** What is under the pointer in the table's own room, and the press on it. */
function useHover(
  room: RefObject<HTMLElement | null>,
  find: (at: { x: number; y: number }) => Over | null,
  open: (u: Under) => void,
) {
  const [under, setUnder] = useState<Over | null>(null)
  const latest = useRef({ find, open })
  useEffect(() => {
    latest.current = { find, open }
  })
  useEffect(() => {
    const el = room.current
    if (!el) return undefined
    const at = (e: MouseEvent) => latest.current.find({ x: e.clientX, y: e.clientY })
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const next = at(e)
      setUnder((was) => (was?.spot === next?.spot && was?.land === next?.land ? was : next))
    }
    const away = () => setUnder(null)
    const press = (e: MouseEvent) => {
      const on = at(e)
      if (on) latest.current.open(on)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', away)
    el.addEventListener('click', press)
    return () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', away)
      el.removeEventListener('click', press)
    }
  }, [room])
  return under
}

const NONE: ReadonlySet<string> = new Set()
/** Nothing crosses the model and her light is beside her words: only what stands on it is drawn. */
const STILL = { arcs: [], light: null, busy: false, named: false }

/** What is asked of the model: the pieces that are held up leave their plates; the rest steps back for the one looked at. */
function useAsked(up: ReadonlySet<string>, spot: Spot | null, pointed: boolean, under: Under | null): Now {
  const key = spot?.piece.key ?? null
  const over = under?.spot?.piece.key ?? null
  return useMemo(
    () => ({
      land: null,
      chosen: pointed ? key : null,
      pointed: over,
      found: null,
      read: key === null || !pointed ? NONE : new Set([key]),
      making: null,
      low: NONE,
      up,
    }),
    [up, key, over, pointed],
  )
}

/** The project as the map lays it, from the same records. */
function useModel({
  snapshot,
  board,
  boardAt,
  identity,
}: Pick<TableProps, 'snapshot' | 'board' | 'boardAt' | 'identity'>) {
  const viewerId = tokenSubject(identity.token)
  const read = useMemo(() => ({ goals: board.goals, viewerId, now: new Date(boardAt) }), [board, viewerId, boardAt])
  return useChart(snapshot, read, LONG).chart
}

/** What the pointer is over, on the table as it was last drawn. */
function useUnder(refs: Refs, chart: Chart, onOpen: (hash: string) => void) {
  const { stage, room, sight, drawn } = refs
  const find = (px: { x: number; y: number }): Over | null => {
    const [look, box] = [sight.current.last, stage.current?.getBoundingClientRect()]
    if (!look || !box || !drawn.current) return null
    const now = drawn.current
    const on = underPoint(look.c, look.view, { x: px.x - box.left, y: px.y - box.top }, chart, now)
    return on && { ...on, stem: stemOf(look.c, look.view, on, now) }
  }
  const open = ({ land, spot }: Under) =>
    onOpen(hashOf(spot ? { at: 'piece', key: spot.piece.key } : { at: 'island', id: land.island.id }))
  return useHover(room, find, open)
}

interface Refs {
  stage: RefObject<HTMLDivElement | null>
  room: RefObject<HTMLDivElement | null>
  svg: RefObject<SVGSVGElement | null>
  /** What the thread says of where it goes. */
  says: RefObject<HTMLParagraphElement | null>
  sight: RefObject<Sight>
  /** What was asked of the model when it was last drawn. */
  drawn: RefObject<Now | null>
}

function useRefs(): Refs {
  const stage = useRef<HTMLDivElement>(null)
  const room = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const says = useRef<HTMLParagraphElement>(null)
  const sight = useRef<Sight>({ scene: null, last: null })
  const drawn = useRef<Now>(null)
  return { stage, room, svg, says, sight, drawn }
}

/** The table drawn for this look of the camera, and the thread with it. */
function useTable(refs: Refs, chart: Chart, asks: Asks | null, asked: Now, { open, pointed }: Looked) {
  const { stage, room, svg, says, sight, drawn } = refs
  useEffect(() => {
    drawn.current = asked
  })
  const [card, spot] = [asks?.card, asks?.spot ?? null]
  const top = spot ? topOf(spot.piece, asked) : 0
  const seat = useMemo<Seat | null>(
    () => (spot && card !== undefined ? { card, x: spot.x, y: spot.y, z: top } : null),
    [spot, card, top],
  )
  const { look, follow } = useWire(stage, svg, says, seat)
  // What it says appears when a person looks at the card: it is put in its place at once.
  useLayoutEffect(follow, [follow, pointed])
  const view = useRoom(stage, room, open, follow)
  const seen = useCallback<See>(
    (c, v) => {
      sight.current.last = { c, view: v }
      sight.current.scene?.look(c, v)
      look(c, v)
    },
    [look, sight],
  )
  useTableLook(stage, chart, view, { spot, open }, seen)
}

/** The card looked at and its piece, where it has one here. */
interface Asks {
  card: string
  spot: Spot
}

function asksOf({ front, looked }: Looked, projectId: string, chart: Chart): Asks | null {
  const card = front.find((c) => c.id === looked)
  const spot = pieceOf(card, projectId, chart)
  return card && spot ? { card: card.id, spot } : null
}

/** The pieces that are held up: those of the cards in front, the same set while they are the same. */
function useUp({ front }: Looked, projectId: string, chart: Chart): ReadonlySet<string> {
  const keys = front.flatMap((card) => pieceOf(card, projectId, chart)?.piece.key ?? [])
  const all = keys.join(' ')
  return useMemo(() => new Set(all === '' ? [] : all.split(' ')), [all])
}

/** Tells the cards where their pieces are, on the table as it was last drawn. */
function useOrigin({ origin, looked, projectId }: TableProps, refs: Refs, chart: Chart) {
  const { stage, sight, drawn } = refs
  const { front } = looked
  useEffect(() => {
    origin.current = (id) => {
      const spot = pieceOf(
        front.find((c) => c.id === id),
        projectId,
        chart,
      )
      const [look, box] = [sight.current.last, stage.current?.getBoundingClientRect()]
      if (!spot || !look || !box || !drawn.current) return null
      const lies = lyingOf(look.c, look.view, spot, drawn.current)
      return { ...lies, x: lies.x + box.left, y: lies.y + box.top }
    }
    return () => {
      origin.current = null
    }
  }, [origin, front, projectId, chart, stage, sight, drawn])
}

function Table(props: TableProps) {
  const { projectId, identity, looked, door, onOpen } = props
  const refs = useRefs()
  const [flat, setFlat] = useState(false)
  const onFlat = useCallback(() => setFlat(true), [])
  const chart = useModel(props)
  const asks = asksOf(looked, projectId, chart)
  const under = useUnder(refs, chart, onOpen)
  const asked = useAsked(useUp(looked, projectId, chart), asks?.spot ?? null, looked.pointed, under)
  useTable(refs, chart, asks, asked, looked)
  useOrigin(props, refs, chart)
  const changed = useChanged(chart, accountOf(identity), projectId)
  const drawn = !flat && chart.lands.length > 0
  return (
    <>
      <div ref={refs.stage} className="vt" aria-hidden>
        {drawn && (
          <>
            <ModelView sight={refs.sight} chart={chart} now={asked} over={STILL} onFlat={onFlat} />
            <Words {...{ refs, chart, asks, under }} told={looked.pointed || window.innerWidth <= PHONE} />
          </>
        )}
      </div>
      <div ref={refs.room} className="vh-under" data-on={(drawn && under !== null) || undefined} />
      {door && createPortal(<Door changed={changed} onPress={() => onOpen('')} />, door)}
    </>
  )
}

interface WordsProps {
  refs: Refs
  chart: Chart
  asks: Asks | null
  under: Over | null
  /** Someone looks at the card: its thread says where it goes. Until then the first one's only hangs there. */
  told: boolean
}

/** The card's thread, and the name of what is under the pointer: one of the two speaks at a time. */
function Words({ refs, chart, asks, under, told }: WordsProps) {
  return (
    <>
      {asks && <Wire key={asks.card} {...{ refs, chart, told }} spot={asks.spot} hushed={under !== null} />}
      {under && <Name key={under.spot?.piece.key ?? under.land.island.id} {...under} />}
    </>
  )
}

interface WireProps {
  refs: Refs
  chart: Chart
  spot: Spot
  /** Whether it says where it goes, and whether something else on the table is saying its name. */
  told: boolean
  hushed: boolean
}

/** A thread, given its way by use-wire.ts, and where it goes in words: the piece and its goal. */
function Wire({ refs, chart, spot, told, hushed }: WireProps) {
  const goal = chart.lands.find((l) => l.spots.includes(spot))?.island.title
  return (
    <>
      <svg ref={refs.svg} className="vt-wire" data-yours={spot.piece.standing === 'yours' || undefined}>
        <path className="vt-wire-under" />
        <path className="vt-wire-over" pathLength={1} />
        <circle className="vt-wire-from" r="4" />
        <circle className="vt-wire-to" r="4.5" />
      </svg>
      {told && (
        <p ref={refs.says} className="vt-says" data-hushed={hushed || undefined}>
          <strong>{spot.piece.title}</strong>
          <span>{goal}</span>
        </p>
      )}
    </>
  )
}

/** How much changed on the map since this person last had it in front of them: it is told there. */
function useChanged(chart: Chart, account: string, projectId: string): number {
  const [before] = useState(() => recall(account, projectId))
  return useMemo(() => (before ? changesOf(before, chart).length : 0), [before, chart])
}

/** The way to the map, and what is new on it. */
function Door({ changed, onPress }: { changed: number; onPress: () => void }) {
  return (
    <button type="button" className="vt-door" onClick={onPress}>
      {changed > 0 && <span className="vt-changed">{changesWords(changed)}</span>}
      <span className="vn-pill vt-see">
        {SEE_MAP}
        <Icon name="forward" size={14} />
      </span>
    </button>
  )
}

/** What is under the pointer, said over it: a piece by its name and its goal's, or a goal by its own and how far it is. */
function Name({ land: { island }, spot, stem }: Over) {
  const side = stem.x > window.innerWidth / 2 ? 'left' : 'right'
  return (
    <p className="vt-name" data-side={side} style={{ left: stem.x, top: stem.top, height: stem.height }}>
      <strong>{spot ? spot.piece.title : island.title}</strong>
      <span>{spot ? island.title : island.total > 0 ? doneOf(island) : ''}</span>
    </p>
  )
}

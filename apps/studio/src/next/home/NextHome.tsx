// Home on live needs (VP-06, first slice): the needs the service returned, as Violet cards through the surface host, one
// leading. It renders; the words are in home-view.ts and sentence-view.ts, the order in decide/rules.ts. The places row, the Room entrance and the
// composer are the mount's (NextHomeMount.tsx): `top` and `footer` are their places.
import type { ProjectSummary } from '@sophia/contracts'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { ComponentProps, KeyboardEvent, ReactNode, RefObject } from 'react'
import { useSlow } from '../../app/useSlow.ts'
import { SophiaLight } from '../../features/light/SophiaLight.tsx'
import { GONE_MS } from '../surface/leave.ts'
import { SurfaceHost } from '../surface/SurfaceHost.tsx'
import { specsFor } from './build-spec.ts'
import { cardAfter, movesCard } from './card-keys.ts'
import type { Candidate } from './candidates.ts'
import type { Given } from '../../features/home/HomeBoard.tsx'
import { BoardOf } from './BoardOf.tsx'
import { DecisionChoices } from './DecisionChoices.tsx'
import { PermissionDetail } from './PermissionDetail.tsx'
import { keepLetGo, letGoKey, phase, readLetGo, storeIn } from './expired.ts'
import type { LetGoStore } from './expired.ts'
import { HomeNotice } from './HomeNotice.tsx'
import { News } from './News.tsx'
import { newsOf, steppedBack } from './news-view.ts'
import {
  listOf,
  countWords,
  EMPTY_LINE,
  EMPTY_TEACH,
  droppedWords,
  goneWords,
  LOADING,
  SOURCE_NOTE,
  HOME_LABEL,
  HOME_NAME,
  LIST_VIEW,
  movedWords,
  SOPHIAS_ORDER,
  CARD_VIEW,
  NO_PROBLEMS,
  newWords,
  problemsNote,
  tallyProblems,
  WAITING_LABEL,
} from './home-view.ts'
import type { HomeView, ProblemTally } from './home-view.ts'
import { advance } from './home-track.ts'
import type { Track } from './home-track.ts'
import type { HostProblem } from '../surface/host-view.ts'
import { handlersFor } from './handlers.ts'
import type { Destination } from './handlers.ts'
import type { ReadState } from './needs-read.ts'
import { settle, useCardDrag } from './use-card-drag.ts'
import { useDesk } from './use-desk.ts'
import { useFloat } from './use-float.ts'
import type { Origin } from './use-float.ts'
import { useRoom, useStaged, useStand } from './use-stand.ts'
import type { Stage } from './use-stand.ts'
import { useCarousel } from './use-carousel.ts'
import { useHeld } from './use-held.ts'
import { useLook } from './use-look.ts'
import type { OnLook } from './use-look.ts'
import type { DecisionDeps } from './use-need-board.ts'
import { keepPlace } from './place.ts'
import { usePlace } from './use-place.ts'
import type { Spot } from './scatter.ts'
import { thingOf } from './Thing.tsx'
import { timesLeft } from './time-left.ts'
import { WaitingList } from './WaitingList.tsx'
import { toCandidates } from './to-candidates.ts'
import type { Source } from './to-candidates.ts'
import '../theme/violet.css'
import '../theme/field.css'
import '../theme/orb.css'
import './home.css'

/** What stands under the cards is told: the cards in front, in their order, and the one looked at. */
export interface Looked {
  front: readonly Candidate[]
  /** The card under the pointer or with the focus; on a phone the one in the middle; else the one that leads. */
  looked: string | null
  /** Whether a person points at it, rather than it only standing first; and whether its larger view is open. */
  pointed: boolean
  open: boolean
  /** One of them stands in words and the others are tags on their pieces (use-stand.ts): it is the one looked at. */
  stands: boolean
  /** The one under the pointer or with the focus. */
  over: string | null
}

/** What the ground under the cards answers with. */
export interface Ground {
  /** Given where each card's own piece is on the screen: the card comes up from it, and goes back to it. */
  origin: RefObject<Origin | null>
  /** To be called with every look of its camera. */
  moved: RefObject<(() => void) | null>
  /** The piece of a card was pressed. */
  onPick: (id: string) => void
}

export interface NextHomeProps {
  state: ReadState
  /** Whose Home this is (`accountOf`): what "let it go" keeps is kept for this account only. */
  account: string
  /** The last re-read failed: the cards are those read before it. */
  refreshFailed?: boolean
  /** A re-read is out now, behind the cards; and the press that starts one. */
  rereading?: boolean
  onReread?: () => void
  /** Home reads what needs the person here (the gate today's Home has): an empty Home then says what will stand on it. */
  teaches?: boolean
  /** What answering a decision here needs (the board, the answer call, who is signed in). Without it, none is answered here. */
  decisions?: DecisionDeps
  projects: readonly ProjectSummary[]
  source: Source
  navigate: (destination: Destination, from?: string) => void
  /** `markNeedSeen` with the person's token applied. */
  markSeen: (needId: string) => Promise<void>
  /** The door's «Let in» with the person's token applied, by lobby entry. Without it, the press goes to the room. */
  letIn?: (entryId: string) => Promise<void>
  onRetry: () => void
  onStopWaiting: () => void
  onSignIn: () => void
  /** Where "let it go" is kept; the browser's localStorage by default. */
  letGoStore?: LetGoStore
  /** The places beside Home and a call that is still going: above everything, where a person looks first. */
  top?: ReactNode
  /**
   * What stands between the cards and the foot of the page (the project's model, features/map/HomeTable.tsx).
   */
  under?: (looked: Looked, ground: Ground) => ReactNode
  /** Home as a board of pieces (features/home/HomeBoard.tsx), what waits among them; without it, as cards. */
  board?: (given: Given) => ReactNode
  /** The Room entrance and the composer, docked at the foot of the page. */
  footer?: ReactNode
}

const browserStore = (account: string): LetGoStore =>
  storeIn(
    {
      getItem: (key) => localStorage.getItem(key),
      setItem: (key, value) => localStorage.setItem(key, value),
    },
    letGoKey(account),
  )

type Needs = Extract<ReadState, { kind: 'ready' }>['needs']

/**
 * The cards that left Home by a press here. A card is taken GONE_MS after the service said so: it says so itself first
 * and then goes (surface/leave.ts), so the receipt is read where the press was and nothing vanishes under the hand.
 */
function useLeft() {
  const [left, setLeft] = useState<readonly string[]>([])
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const pending = timers.current
    return () => pending.forEach((timer) => clearTimeout(timer))
  }, [])
  const leave = useCallback((id: string) => {
    const timer = setTimeout(() => {
      timers.current.delete(timer)
      setLeft((before) => [...before, id])
    }, GONE_MS)
    timers.current.add(timer)
  }, [])
  return { left, leave }
}

/** Everything Ready shows, worked out from the read: the view, the handlers, and what "let it go" has kept. */
function useHome(props: NextHomeProps, needs: Needs, now: number) {
  const store = useMemo(() => props.letGoStore ?? browserStore(props.account), [props.letGoStore, props.account])
  const { left, leave } = useLeft()
  const [letGo, setLetGo] = useState<ReadonlySet<string>>(() => readLetGo(store))
  const built = useMemo(
    () => toCandidates(needs, props.projects, now, props.source),
    [needs, props.projects, now, props.source],
  )
  const shown = useMemo(() => built.candidates.filter((c) => !left.includes(c.id)), [built, left])
  // What the last read left (the order, the arrivals): a new read places by it, anything else keeps it as it is.
  const [track, setTrack] = useState<Track | null>(null)
  const { projects } = props
  const advanced = useMemo(
    () => advance(track, [needs, projects], { candidates: shown, dropped: built.dropped, now, letGo }),
    [track, needs, projects, shown, built.dropped, now, letGo],
  )
  if (advanced.track !== track) setTrack(advanced.track)
  const view = advanced.view
  const { navigate, markSeen, letIn } = props
  const handlers = useMemo(
    () => handlersFor({ needs: () => needs, navigate, markSeen, onSeen: leave, ...(letIn ? { letIn } : {}) }),
    [needs, navigate, markSeen, leave, letIn],
  )
  const onLetGo = useCallback((id: string) => setLetGo(keepLetGo(store, id)), [store])
  // Sophia's order, then the person's own: a card they dragged onto another stands where they put it (desk.ts), and
  // the card in the first place is the lead, whoever put it there.
  const sophias = useMemo(() => [...(view.lead ? [view.lead] : []), ...view.beside], [view])
  const desk = useDesk(props.account, sophias)
  const front = desk.ordered
  const here = props.under !== undefined
  const specs = useMemo(
    () => specsFor(front, view.lead ? (front[0]?.id ?? null) : null, phase(listOf(view), now, letGo).active, here),
    [front, view, now, letGo, here],
  )
  return { view, handlers, letGo, onLetGo, front, specs, leave, desk }
}

type Swap = (a: string, b: string) => void

const OPENERS = '.vs-stays:not([inert]) [data-opener]'

/**
 * The arrow keys walk the cards from one opener to the next (card-keys.ts); a card whose larger view is open is not
 * one. With Alt, the card that has the focus is carried there instead: it changes places with the card that stood
 * there, keeps the focus, and its new place is said. `said` is that word, for the field's status.
 */
function useCardKeys(onSwap: Swap) {
  const [said, setSaid] = useState('')
  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      const field = e.currentTarget
      const openers = [...field.querySelectorAll<HTMLElement>(OPENERS)]
      const at = openers.findIndex((opener) => opener === document.activeElement)
      const to = cardAfter(e.key, at, openers.length)
      if (to === null) return
      e.preventDefault()
      const [mine, other] = [openers[at]?.dataset['opener'], openers[to]?.dataset['opener']]
      if (!movesCard(e) || mine === undefined || other === undefined) {
        openers[to]?.focus()
        return
      }
      settle(field)
      flushSync(() => {
        onSwap(mine, other)
      })
      // The card moved in the document: the focus goes with it, to the place it now holds.
      ;[...field.querySelectorAll<HTMLElement>(OPENERS)].find((opener) => opener.dataset['opener'] === mine)?.focus()
      setSaid(movedWords(to + 1, openers.length))
    },
    [onSwap],
  )
  return { said, onKeyDown }
}

/** The way back from the person's own arrangement of the cards: there only once they have moved one. */
function OwnOrder({ arranged, onReset }: { arranged: boolean; onReset: () => void }) {
  if (!arranged) return null
  return (
    <p className="vh-arranged">
      <button type="button" className="vp-link" onClick={onReset}>
        {SOPHIAS_ORDER}
      </button>
    </p>
  )
}

/** The field of cards. It owns the element they float in (use-float.ts), so that starts and stops with it (a list view, an empty Home). */
interface FieldProps {
  children: ReactNode
  onFront: (place: number) => void
  onSwap: Swap
  /** Where the person left each card, and told where they leave one. */
  spots: Readonly<Record<string, Spot>>
  onLeave: (id: string, at: Spot) => void
  stage: Stage
  staged: boolean
  /** There is a room behind them: they are said in words, and not on cards. */
  worded: boolean
  /** Told which card is looked at, where something answers to it. */
  onLook: OnLook | undefined
}

function Field({ children, onFront, onSwap, spots, onLeave, stage, staged, worded, onLook }: FieldProps) {
  const field = useRef<HTMLDivElement>(null)
  const { origin } = stage
  const awaits = onLook !== undefined
  const floats = useFloat(
    field,
    useMemo(() => ({ origin, awaits, spots }), [origin, awaits, spots]),
    !staged,
  )
  const stands = useStand(field, stage, staged)
  useCardDrag(field, staged ? stands : floats, onLeave)
  useLook(field, onLook)
  const keys = useCardKeys(onSwap)
  const row = useCarousel(field, worded && !staged)
  const { front } = row
  useEffect(() => {
    if (front >= 0) onFront(front)
  }, [front, onFront])
  return (
    // The keys are the cards' own (their openers are the buttons); the field only hears them on their way up.
    <div ref={field} className="vh-field" data-field data-worded={worded || undefined} onKeyDown={keys.onKeyDown}>
      {children}
      <p className="vh-live" role="status" aria-live="polite" data-moved>
        {keys.said}
      </p>
      {row.count > 1 && (
        <p className="vh-dots" aria-hidden data-dots>
          {Array.from({ length: row.count }, (_, place) => (
            <span key={place} className="vh-dot" data-on={place === row.front || undefined} />
          ))}
        </p>
      )}
    </div>
  )
}

/** A quiet counter of the times the surface fell back to its plain list: codes only, never a spec's words. */
function useProblems() {
  const [tally, setTally] = useState<ProblemTally>(NO_PROBLEMS)
  const onProblem = useCallback(
    (problems: readonly HostProblem[]) => setTally((was) => tallyProblems(was, problems)),
    [],
  )
  return { tally, onProblem }
}

/**
 * The cards that stepped back from the front to "Everything waiting" at the last change of the front (news-view.ts),
 * while they still wait: said under her light, so a card never leaves the field without a word.
 */
function useMoved(front: readonly { id: string }[], waiting: readonly { id: string }[]): number {
  const now = front.map((c) => c.id)
  const key = now.join('|')
  const waits = waiting.map((c) => c.id)
  const [was, setWas] = useState<{ key: string; front: string[]; moved: string[] }>({ key, front: now, moved: [] })
  if (was.key !== key) setWas({ key, front: now, moved: steppedBack(was.front, waits) })
  return was.moved.filter((id) => waits.includes(id)).length
}

/** The quiet notes under Home: what is not shown and why, the surface's fallback counted. */
function Notes({ view, tally }: { view: HomeView; tally: ProblemTally }) {
  return (
    <>
      {view.dropped > 0 && (
        <p className="vh-note" role="note">
          {droppedWords(view.dropped)}
        </p>
      )}
      {tally.times > 0 && (
        <p className="vh-note" role="note" data-problems>
          {problemsNote(tally)}
        </p>
      )}
      {view.gone > 0 && (
        <p className="vh-note" role="note">
          {goneWords(view.gone)}
        </p>
      )}
    </>
  )
}

/**
 * What a card's larger view holds beyond the card, from its record on the board: a decision's own choices
 * (DecisionChoices.tsx; once recorded, the card goes), and a permission's task and what was asked (PermissionDetail.tsx).
 */
function useMore(decisions: DecisionDeps | undefined, now: number, leave: (id: string) => void) {
  return useCallback(
    (candidate: Candidate) => {
      if (!decisions) return null
      if (candidate.kind === 'decision') {
        return <DecisionChoices candidate={candidate} deps={decisions} now={now} onRecorded={leave} />
      }
      return candidate.kind === 'permission' ? <PermissionDetail candidate={candidate} deps={decisions} /> : null
    },
    [decisions, now, leave],
  )
}

/** Home's place as it was left, and what keeps it as the row and the list change (place.ts). */
function useKeptPlace(account: string, front: readonly Candidate[]) {
  const place = usePlace(account)
  const onFront = useCallback(
    (at: number) => keepPlace(account, { front: at > 0 ? (front[at]?.id ?? null) : null }),
    [account, front],
  )
  const onToggle = useCallback((open: boolean) => keepPlace(account, { waitingOpen: open }), [account])
  return { place, onFront, onToggle }
}

/** The card looked at: the one under the pointer or with the focus, else the one in front, which on a desk leads. */
function useLooked(front: readonly Candidate[], stands: string | null, onFront: (at: number) => void) {
  const [on, setOn] = useState<{ id: string | null; open: boolean }>({ id: null, open: false })
  const onLook = useCallback<OnLook>((id, open) => setOn({ id, open }), [])
  const [at, setAt] = useState(0)
  const inFront = useCallback(
    (place: number) => {
      setAt(place)
      onFront(place)
    },
    [onFront],
  )
  const is = front.find((c) => c.id === on.id)
  const looked: Looked = {
    front,
    looked: stands ?? (is ?? front[at] ?? front[0])?.id ?? null,
    pointed: stands === null && is !== undefined,
    open: is !== undefined && on.open,
    stands: stands !== null,
    over: is?.id ?? null,
  }
  return { looked, onLook, inFront }
}

/** The one that stands in words, where there is a room to stand in: the one chosen, else the first. */
function useStands(front: readonly Candidate[], under: boolean) {
  const worded = useRoom() && under
  const staged = useStaged() && under
  const [chosen, onStand] = useState<string | null>(null)
  const stands = staged ? ((front.find((c) => c.id === chosen) ?? front[0])?.id ?? null) : null
  const origin = useRef<Origin>(null)
  const moved = useRef<() => void>(null)
  const stage = useMemo<Stage>(() => ({ stands, onStand, origin, moved }), [stands])
  const ground = useMemo<Ground>(() => ({ origin, moved, onPick: onStand }), [])
  return { staged, worded, stands, stage, ground }
}

interface ReadyProps {
  props: NextHomeProps
  needs: Needs
  now: number
  /** Told what Home says beside her light. */
  onSay: (words: string) => void
}

type Home = ReturnType<typeof useHome>

interface CardsProps extends Omit<ReadyProps, 'onSay'> {
  home: Home
  fresh: ReadonlySet<string>
  rows: Omit<ComponentProps<typeof WaitingList>, 'label' | 'candidates'>
  /** What changed: it stands on the line under what she says, with the rest that waits. */
  news: ReactNode
  onProblem: (problems: readonly HostProblem[]) => void
}

/** The cards in front, the rest under them, and what stands on the table below. */
function Cards({ props, needs, now, home, fresh, rows, news, onProblem }: CardsProps) {
  const { view, handlers, front, specs, leave, desk } = home
  const more = useMore(props.decisions, now, leave)
  const { place, onFront, onToggle } = useKeptPlace(props.account, front)
  const { staged, worded, stands, stage, ground } = useStands(front, props.under !== undefined)
  const { looked, onLook, inFront } = useLooked(front, stands, onFront)
  const lefts = useMemo(() => timesLeft(needs, now), [needs, now])
  const left = useCallback((c: Candidate) => lefts.get(c.id) ?? null, [lefts])
  const { under, decisions } = props
  const art = useCallback((c: Candidate) => thingOf(c, decisions), [decisions])
  const hold = { spots: desk.spots, onLeave: desk.leave, stage, staged, worded }
  return (
    <>
      {front.length + view.waiting.length > 0 && (
        <>
          <Field onFront={inFront} onSwap={desk.swap} onLook={under ? onLook : undefined} {...hold}>
            <SurfaceHost specs={specs} candidates={front} {...{ handlers, onProblem, fresh, left, art, more }} />
          </Field>
          <div className="vh-beside">
            {news}
            <WaitingList
              label={WAITING_LABEL}
              candidates={view.waiting}
              {...rows}
              startOpen={place.waitingOpen}
              onToggle={onToggle}
            />
            <OwnOrder arranged={desk.arranged} onReset={desk.reset} />
          </div>
        </>
      )}
      {under?.(looked, ground)}
    </>
  )
}

/** What changed since the last read, or that it could not be read. */
function Changed({ props, arrived, moved }: { props: NextHomeProps; arrived: number; moved: number }) {
  const { refreshFailed = false, rereading = false, onReread = props.onRetry } = props
  return <News items={newsOf({ refreshFailed, rereading, arrived, moved })} onReread={onReread} />
}

function Ready({ props, needs, now, onSay }: ReadyProps) {
  const home = useHome(props, needs, now)
  const { view, handlers, letGo, front } = home
  const { tally, onProblem } = useProblems()
  const [plain, setPlain] = useState(false)
  const empty = front.length === 0 && view.waiting.length === 0
  const fresh = useMemo(() => new Set(view.fresh), [view.fresh])
  const moved = useMoved(front, view.waiting)
  const { held, going, hold, undo } = useHeld(home.onLetGo)
  const rows = { handlers, letGo, now, onLetGo: hold, held, going, onUndo: undo, fresh }
  const says = empty ? EMPTY_LINE : countWords(view)
  const news = <Changed props={props} arrived={view.fresh.length} moved={moved} />
  useLayoutEffect(() => onSay(says), [onSay, says])
  return (
    <>
      <button type="button" className="vh-toggle" aria-pressed={plain} onClick={() => setPlain((on) => !on)}>
        {plain ? CARD_VIEW : LIST_VIEW}
      </button>
      <p className="vh-live" role="status" aria-live="polite">
        {countWords(view)}
        {view.fresh.length > 0 && ` ${newWords(view.fresh.length)}`}
      </p>
      {(empty || plain) && news}
      {empty && props.teaches === true && <p className="vh-teach">{EMPTY_TEACH}</p>}
      {props.board && !(plain && !empty) ? (
        <BoardOf
          candidates={listOf(view)}
          {...{ fresh, handlers, now }}
          decisions={props.decisions}
          leave={home.leave}
          onList={() => setPlain(true)}
          board={props.board}
        />
      ) : plain && !empty ? (
        <WaitingList label={HOME_LABEL} candidates={listOf(view)} {...rows} open />
      ) : (
        <Cards {...{ props, needs, now, home, fresh, rows, news, onProblem }} />
      )}
      <Notes view={view} tally={tally} />
    </>
  )
}

/**
 * Her light, and beside it what she says of the day: how much needs the person. The same words are in the live region
 * below, so here they are only seen.
 */
export function Say({ words }: { words: string | null }) {
  return (
    <div className="vh-say" aria-hidden>
      <div className="vn-light">
        <SophiaLight mode="rest" target={null} attention={null} working={false} onPaper />
      </div>
      {words !== null && (
        <p key={words} className="vh-say-words">
          {words}
        </p>
      )}
    </div>
  )
}

/** What stands beside her light before the needs are read, and where they can't be: the notice says the rest. */
const sayOf = (state: ReadState, said: string): string | null =>
  state.kind === 'ready' ? said : state.kind === 'loading' ? LOADING : null

const Notice = (props: Omit<NextHomeProps, 'state'> & { state: Exclude<ReadState, { kind: 'ready' }> }) => (
  <HomeNotice state={props.state} onRetry={props.onRetry} onStop={props.onStopWaiting} onSignIn={props.onSignIn} />
)
const NOTHING: Given = { notice: null, waits: [], receipts: [], acts: () => null, onList: () => undefined }

export function NextHome(props: NextHomeProps) {
  const { state } = props
  const slow = useSlow(state.kind === 'loading')
  const shown: ReadState = state.kind === 'loading' && slow ? { kind: 'slow' } : state
  const [said, onSay] = useState('')
  return (
    <main data-next className="vh-home" aria-label={HOME_NAME} tabIndex={-1}>
      <div className="vh-page" data-under={props.under ? '' : undefined} data-board={props.board ? '' : undefined}>
        {props.top && (
          <div className="vh-top" data-slot="top">
            {props.top}
          </div>
        )}
        {!props.board && <Say words={sayOf(shown, said)} />}
        {SOURCE_NOTE[props.source] !== '' && (
          <p className="vn-note" role="note">
            {SOURCE_NOTE[props.source]}
          </p>
        )}
        {shown.kind === 'ready' ? (
          <Ready props={props} needs={shown.needs} now={shown.now} onSay={onSay} />
        ) : (
          <>
            {props.board ? (
              props.board({ ...NOTHING, notice: <Notice {...props} state={shown} /> })
            ) : (
              <Notice {...props} state={shown} />
            )}
          </>
        )}
        {props.footer && (
          <div className="vh-footer" data-slot="footer">
            {props.footer}
          </div>
        )}
      </div>
    </main>
  )
}

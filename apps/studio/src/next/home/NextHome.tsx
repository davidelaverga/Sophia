// Home on live needs (VP-06, first slice): the needs the service returned, as Violet cards through the surface host, one
// leading. It renders; the words are in home-view.ts and sentence-view.ts, the order in decide/rules.ts. The places row, the Room entrance and the
// composer are the mount's (NextHomeMount.tsx): `top` and `footer` are their places.
import type { ProjectSummary } from '@sophia/contracts'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { ComponentProps, KeyboardEvent, ReactNode } from 'react'
import { useNow } from '../../app/use-now.ts'
import { useSlow } from '../../app/useSlow.ts'
import { useNight } from '../../app/night.ts'
import { SophiaLight } from '../../features/light/SophiaLight.tsx'
import { GONE_MS } from '../surface/leave.ts'
import '../surface/ui-bridge.css'
import '../surface/surface.css'
import { specsFor } from './build-spec.ts'
import { cardAfter, movesCard } from './card-keys.ts'
import type { Candidate } from './candidates.ts'
import type { Given } from '../../features/home/HomeBoard.tsx'
import { AskedList, type Asked } from './Asked.tsx'
import { BoardOf, type Writes } from './BoardOf.tsx'
import { DecisionChoices } from './DecisionChoices.tsx'
import { PermissionDetail } from './PermissionDetail.tsx'
import { keepLetGo, letGoKey, phase, readLetGo, storeIn } from './expired.ts'
import type { LetGoStore } from './expired.ts'
import { HomeNotice } from './HomeNotice.tsx'
import { Opening } from './Opening.tsx'
import { offlineWords } from './opening-view.ts'
import { sinceWords } from './last-here.ts'
import { useLastHere } from './use-last-here.ts'
import { clock } from '../../app/time-words.ts'
import { useOnline } from '../../features/personal/online.ts'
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
import type { HostProblem } from '../surface/decide-surface.ts'
import { handlersFor } from './handlers.ts'
import type { Destination } from './handlers.ts'
import type { ReadState } from './needs-read.ts'
import { settle, useCardDrag } from './use-card-drag.ts'
import { useDesk } from './use-desk.ts'
import { useFloat } from './use-float.ts'
import { useCarousel } from './use-carousel.ts'
import { useHeld } from './use-held.ts'
import type { DecisionDeps } from './use-need-board.ts'
import { keepPlace } from './place.ts'
import { usePlace } from './use-place.ts'
import type { Spot } from './scatter.ts'
import { thingOf } from './Thing.tsx'
import { timesLeft } from './time-left.ts'
import { WaitingList } from './WaitingList.tsx'
import { idOf, toCandidates } from './to-candidates.ts'
import type { Source } from './to-candidates.ts'
import '../theme/violet.css'
import '../theme/field.css'
import '../theme/orb.css'
import './home.css'
import '../theme/board.css'
import '../theme/night.css'
import './board-page.css'

/** The cards, where Home is drawn with them: over the board they aren't, and what reads and checks a card is not asked for (docs/plans/home-lighter.md). */
const SurfaceHost = lazy(() =>
  import('../surface/SurfaceHost.tsx').then((m) => ({ default: m.SurfaceHost<Candidate> })),
)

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
  /** Home as a board of pieces (features/home/HomeBoard.tsx), what waits among them; without it, as cards. */
  board?: (given: Given) => ReactNode
  /** How many projects there are, once that is known: the board says so while the rest is read. */
  found?: number | null
  /** On the board with nothing at all yet: to make the first project; and to where one writes to Sophia. */
  start?: ReactNode
  /** They began on this page: each piece says what it is for. */
  begun?: boolean
  /** What waits on them and is none of the service's needs, and what there is to do after a meeting. */
  asked?: readonly Asked[]
  after?: ReactNode
  undo?: Given['undo']
  /** To say what a project is for, whole; `onSaid` once it is. */
  writes?: Writes
  onAsk?: () => void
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
function useHome(props: NextHomeProps, needs: Needs, now: number, read: boolean) {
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
    () => advance(read ? track : null, [needs, projects], { candidates: shown, dropped: built.dropped, now, letGo }),
    [read, track, needs, projects, shown, built.dropped, now, letGo],
  )
  // Until something is read there is nothing it left.
  if (read && advanced.track !== track) setTrack(advanced.track)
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
  const specs = useMemo(
    () => specsFor(front, view.lead ? (front[0]?.id ?? null) : null, phase(listOf(view), now, letGo).active),
    [front, view, now, letGo],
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
}

function Field({ children, onFront, onSwap, spots, onLeave }: FieldProps) {
  const field = useRef<HTMLDivElement>(null)
  useCardDrag(field, useFloat(field, spots), onLeave)
  const keys = useCardKeys(onSwap)
  const row = useCarousel(field)
  const { front } = row
  useEffect(() => {
    if (front >= 0) onFront(front)
  }, [front, onFront])
  return (
    // The keys are the cards' own (their openers are the buttons); the field only hears them on their way up.
    <div ref={field} className="vh-field" data-field onKeyDown={keys.onKeyDown}>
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

interface ReadyProps {
  props: NextHomeProps
  needs: Needs
  now: number
  /** Told what Home says beside her light. */
  onSay: (words: string) => void
  /** On the board, until they are read: what is said in their place. It is the same board from then on. */
  before?: Before | null
}
type Before = Pick<Given, 'notice' | 'coming'>

type Home = ReturnType<typeof useHome>

interface CardsProps extends Omit<ReadyProps, 'onSay' | 'before'> {
  home: Home
  fresh: ReadonlySet<string>
  rows: Omit<ComponentProps<typeof WaitingList>, 'label' | 'candidates'>
  /** What changed: it stands on the line under what she says, with the rest that waits. */
  news: ReactNode
  onProblem: (problems: readonly HostProblem[]) => void
}

/** The cards in front, and the rest under them. */
function Cards({ props, needs, now, home, fresh, rows, news, onProblem }: CardsProps) {
  const { view, handlers, front, specs, leave, desk } = home
  const more = useMore(props.decisions, now, leave)
  const { place, onFront, onToggle } = useKeptPlace(props.account, front)
  const lefts = useMemo(() => timesLeft(needs, now), [needs, now])
  const left = useCallback((c: Candidate) => lefts.get(c.id) ?? null, [lefts])
  const { decisions } = props
  const art = useCallback((c: Candidate) => thingOf(c, decisions), [decisions])
  return (
    <>
      {front.length + view.waiting.length > 0 && (
        <>
          <Field onFront={onFront} onSwap={desk.swap} spots={desk.spots} onLeave={desk.leave}>
            <Suspense fallback={null}>
              <SurfaceHost specs={specs} candidates={front} {...{ handlers, onProblem, fresh, left, art, more }} />
            </Suspense>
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
    </>
  )
}

/** What changed since the last read, or that it could not be read. */
function Changed({ props, arrived, moved }: { props: NextHomeProps; arrived: number; moved: number }) {
  const { refreshFailed = false, rereading = false, onReread = props.onRetry } = props
  return <News items={newsOf({ refreshFailed, rereading, arrived, moved })} onReread={onReread} />
}

interface OnBoardProps extends Pick<CardsProps, 'props' | 'needs' | 'now' | 'home' | 'fresh' | 'news'> {
  board: (given: Given) => ReactNode
  before: Before | null
}

/** What the mount gives the board, whole. */
const givenBy = ({ asked, start, after, undo, begun, onAsk, writes }: NextHomeProps) => ({
  asked: asked ?? NO_ASKED,
  start: start ?? null,
  after: after ?? null,
  undo: undo ?? null,
  begun: begun ?? false,
  onAsk: onAsk ?? nothing,
  writes: writes ?? (() => null),
})

/** All of it on the board: that the last read failed is said there, and what came is marked on what it is. */
function OnBoard({ props, needs, now, home, fresh, news, board, before }: OnBoardProps) {
  const candidates = listOf(home.view)
  const last = useLastHere(props.account)
  const online = useOnline()
  // As it was read, and not as long ago as the clock goes.
  const [read, setRead] = useState({ needs, at: now })
  if (read.needs !== needs) setRead({ needs, at: now })
  const waits = new Set(candidates.map(({ id }) => id))
  const came = needs.filter((need) => waits.has(idOf(need))).map(({ at }) => at)
  const offline = !online && <p className="hb-stale">{offlineWords(clock(new Date(read.at)))}</p>
  return (
    <BoardOf
      {...{ candidates, fresh, now, board }}
      {...givenBy(props)}
      notice={before?.notice ?? null}
      coming={before?.coming ?? null}
      handlers={home.handlers}
      decisions={props.decisions}
      leave={home.leave}
      stale={before ? null : offline || (props.refreshFailed ? news : null)}
      since={sinceWords(came, last, now)}
    />
  )
}

/** All of it as a plain list, and back; and how much there is, for a screen reader. */
function Head({ view, more, plain, onPlain }: { view: HomeView; more: number; plain: boolean; onPlain: () => void }) {
  return (
    <>
      <button type="button" className="vh-toggle" aria-pressed={plain} onClick={onPlain}>
        {plain ? CARD_VIEW : LIST_VIEW}
      </button>
      <p className="vh-live" role="status" aria-live="polite">
        {countWords(view, more)}
        {view.fresh.length > 0 && ` ${newWords(view.fresh.length)}`}
      </p>
    </>
  )
}

function Ready({ props, needs, now, onSay, before = null }: ReadyProps) {
  const home = useHome(props, needs, now, before === null)
  const { view, handlers, letGo, front } = home
  const { asked, start } = givenBy(props)
  const more = asked.length
  const { tally, onProblem } = useProblems()
  const [plain, setPlain] = useState(false)
  const empty = front.length + view.waiting.length + more === 0
  const fresh = useMemo(() => new Set(view.fresh), [view.fresh])
  const moved = useMoved(front, view.waiting)
  const { held, going, hold, undo } = useHeld(home.onLetGo)
  const rows = { handlers, letGo, now, onLetGo: hold, held, going, onUndo: undo, fresh }
  const says = empty ? EMPTY_LINE : countWords(view, more)
  const news = <Changed props={props} arrived={view.fresh.length} moved={moved} />
  const beside = { news, rows, fresh }
  useLayoutEffect(() => onSay(says), [onSay, says])
  return (
    <>
      {before === null && <Head {...{ view, plain, more }} onPlain={() => setPlain((on) => !on)} />}
      {plain && !empty ? (
        <>
          {news}
          <AskedList asked={asked} />
          <WaitingList label={HOME_LABEL} candidates={listOf(view)} {...rows} open />
        </>
      ) : props.board ? (
        <OnBoard {...{ props, needs, now, home, before }} {...beside} board={props.board} />
      ) : (
        <>
          {empty && news}
          {empty && props.teaches === true && <p className="vh-teach">{EMPTY_TEACH}</p>}
          {empty && start !== null && <div className="vh-asked">{start}</div>}
          <AskedList asked={asked} />
          <Cards {...{ props, needs, now, home, onProblem }} {...beside} />
        </>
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
const nothing = () => undefined
const NONE: Needs = []
const NO_ASKED: readonly Asked[] = []

const COMING: Partial<Record<ReadState['kind'], Given['coming']>> = { loading: 'first', slow: 'late' }

/** What the board says until what waits is read; null once it is. */
const beforeOf = (props: NextHomeProps, shown: ReadState): Before | null =>
  shown.kind === 'ready'
    ? null
    : {
        notice: <Opening {...props} state={shown} found={props.found ?? null} />,
        coming: COMING[shown.kind] ?? null,
      }

/** The read, late once it is. */
function useLate(state: ReadState): ReadState {
  const slow = useSlow(state.kind === 'loading')
  return state.kind === 'loading' && slow ? { kind: 'slow' } : state
}

export function NextHome(props: NextHomeProps) {
  const shown = useLate(props.state)
  const [said, onSay] = useState('')
  const minute = useNow(60_000)
  const evening = useNight()
  return (
    <main
      data-next
      className="vh-home"
      data-boards={props.board ? '' : undefined}
      data-evening={evening ? '' : undefined}
      aria-label={HOME_NAME}
      tabIndex={-1}
    >
      <div className="vh-page" data-board={props.board ? '' : undefined}>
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
        {props.board ? (
          <Ready
            {...{ props, onSay }}
            needs={shown.kind === 'ready' ? shown.needs : NONE}
            now={shown.kind === 'ready' ? shown.now : minute}
            before={beforeOf(props, shown)}
          />
        ) : shown.kind === 'ready' ? (
          <Ready {...{ props, onSay }} needs={shown.needs} now={shown.now} />
        ) : (
          <Notice {...props} state={shown} />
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

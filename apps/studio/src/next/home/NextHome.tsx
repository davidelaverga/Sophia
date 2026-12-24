// Home on live needs (VP-06, first slice): the needs the service returned, as Violet cards through the surface host, one
// leading. It renders; the words are in home-view.ts and sentence-view.ts, the order in decide/rules.ts. The places row, the Room entrance and the
// composer are the mount's (NextHomeMount.tsx): `top` and `footer` are their places.
import type { ProjectSummary } from '@sophia/contracts'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useSlow } from '../../app/useSlow.ts'
import { SophiaLight } from '../../features/light/SophiaLight.tsx'
import { SurfaceHost } from '../surface/SurfaceHost.tsx'
import type { Candidate } from './candidates.ts'
import { CardTools } from './CardTools.tsx'
import type { LetGoStore } from './expired.ts'
import { HomeNotice } from './HomeNotice.tsx'
import {
  ASIDE_SAID,
  DECIDING,
  orderNote,
  OUT_OF_FRONT,
  placeWords,
  UNDO,
  listOf,
  countWords,
  EMPTY_LINE,
  droppedWords,
  goneWords,
  SOURCE_NOTE,
  HOME_LABEL,
  HOME_NAME,
  LIST_VIEW,
  CARD_VIEW,
  NO_PROBLEMS,
  newWords,
  problemsNote,
  REFRESH_FAILED,
  tallyProblems,
  WAITING_LABEL,
} from './home-view.ts'
import type { HomeView, ProblemTally } from './home-view.ts'
import type { HostProblem } from '../surface/host-view.ts'
import type { Destination } from './handlers.ts'
import type { ReadState } from './needs-read.ts'
import type { Decider } from './use-adaptive.ts'
import { useArrange } from './use-arrange.ts'
import { useCarousel } from './use-carousel.ts'
import { useDragOrder } from './use-drag-order.ts'
import type { DragOrder } from './use-drag-order.ts'
import { useHome } from './use-home.ts'
import type { Landed, Needs } from './use-home.ts'
import { WaitingList } from './WaitingList.tsx'
import type { Source } from './to-candidates.ts'
import '../theme/violet.css'
import '../theme/field.css'
import '../theme/orb.css'
import './home.css'
import './adaptive.css'

export interface NextHomeProps {
  state: ReadState
  /** Whose Home this is (`accountOf`): what "let it go" keeps is kept for this account only. */
  account: string
  /** The last re-read failed: the cards are those read before it. */
  refreshFailed?: boolean
  projects: readonly ProjectSummary[]
  source: Source
  navigate: (destination: Destination) => void
  /** `markNeedSeen` with the person's token applied. */
  markSeen: (needId: string) => Promise<void>
  onRetry: () => void
  onStopWaiting: () => void
  onSignIn: () => void
  /** Where "let it go" is kept; the browser's localStorage by default. */
  letGoStore?: LetGoStore
  /** The places beside Home and a call that is still going: above everything, where a person looks first. */
  top?: ReactNode
  /** The Room entrance and the composer, docked at the foot of the page. */
  footer?: ReactNode
  /**
   * What may suggest the order Home opens on, inside the guarantees (decide/guarantees.ts). Omitted, as in the signed-in
   * Studio today: the default order and the person's corrections, and no question is asked of anything.
   */
  decider?: Decider
  /** A call is going: one of the structured signals a decider is told. */
  inCall?: boolean
  /** Told the project of the card in the lead, as shown (null: it has none, or nothing leads). */
  onLead?: (projectId: string | null) => void
}

/** The field of cards. It owns the arranged element, so the arrangement starts and stops with it (a list view, an empty Home). */
function Field({ children, drag }: { children: ReactNode; drag: DragOrder }) {
  const field = useArrange<HTMLDivElement>()
  const row = useCarousel(field)
  return (
    <div ref={field} className="vh-field" data-field {...drag}>
      {children}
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

/** The quiet notes under Home: a refresh that failed, what is not shown and why, the surface's fallback counted. */
function Notes({ view, refreshFailed }: { view: HomeView; refreshFailed: boolean }) {
  return (
    <>
      {refreshFailed && (
        <p className="vh-note" role="note" data-refresh-failed>
          {REFRESH_FAILED}
        </p>
      )}
      {view.dropped > 0 && (
        <p className="vh-note" role="note">
          {droppedWords(view.dropped)}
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
 * "Not this" said back, with the way to undo it: the focus goes to it, since the card it was pressed on has gone. Once
 * for each card set aside (`claim`): coming back from the List view takes the focus from nothing.
 */
function UndoLine({ onUndo, claim }: { onUndo: () => void; claim: () => boolean }) {
  const press = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (claim()) press.current?.focus()
  }, [claim])
  return (
    <p className="vh-undo" role="status" data-undo>
      <span>{ASIDE_SAID}</span>
      <button ref={press} type="button" className="vh-undo-press" onClick={onUndo}>
        {UNDO}
      </button>
    </p>
  )
}

/** How the order came about, said only where a decider is in use, with how real it is. */
function OrderLine({ view, decider }: { view: HomeView; decider: Decider | undefined }) {
  if (!decider) return null
  return (
    <p className="vh-order" role="note" data-order={view.source}>
      {orderNote(decider.label, view.basis)}
    </p>
  )
}

type Home = ReturnType<typeof useHome>

/** The control of a card wherever it now stands: its own button in front, else its row's, else the list's heading. */
function controlOf(root: HTMLElement, id: string): HTMLElement | null {
  const named = (name: string) => `[data-${name}="${CSS.escape(id)}"]`
  const rows = root.querySelector<HTMLElement>('.vh-waiting-head')
  const row = root.querySelector<HTMLElement>(`${named('entry')} button`)
  return root.querySelector<HTMLElement>(named('more')) ?? (row?.offsetParent ? row : rows)
}

/** After a correction: says where the card now stands and, where its own press has gone, puts the focus on it. */
function Landing({ landed, view }: { landed: Landed | null; view: HomeView }) {
  const line = useRef<HTMLParagraphElement>(null)
  const done = useRef<Landed | null>(null)
  const [said, setSaid] = useState({ words: '', turn: 0 })
  useEffect(() => {
    if (landed === done.current) return
    done.current = landed
    const front = [...(view.lead ? [view.lead] : []), ...view.beside].map((c) => c.id)
    const at = landed ? front.indexOf(landed.id) : -1
    const here = landed !== null && listOf(view).some((c) => c.id === landed.id)
    const words = !here ? '' : at === -1 ? OUT_OF_FRONT : placeWords(at + 1, front.length)
    setSaid(({ turn }) => ({ words, turn: turn + 1 }))
    const root = line.current?.closest<HTMLElement>('[data-next]')
    if (landed?.focus && root) controlOf(root, landed.id)?.focus()
  }, [landed, view])
  return (
    <p ref={line} className="vh-said" role="status" data-landed>
      {/* A new line each time, so the same words said twice are heard twice. */}
      <span key={said.turn}>{said.words}</span>
    </p>
  )
}

/** What a card says, as the name of its own button: five buttons in a row are told apart by it. */
const nameOf = (c: Candidate): string => c.sentence.map((part) => part.text).join('')

/** The cards in front, each with its tools, and "Everything waiting" under them. */
function Front({ home, view, rows }: { home: Home; view: HomeView; rows: Rows }) {
  const { tools, onAct, canDrop, onMove, undo, onUndo, claimUndo } = home.corrects
  const drag = useDragOrder(canDrop, onMove)
  const { tally, onProblem } = useProblems()
  const toolsOf = useCallback(
    (candidate: Candidate) => {
      const tool = tools.get(candidate.id)
      return tool ? <CardTools tool={tool} name={nameOf(candidate)} onAct={onAct} /> : null
    },
    [tools, onAct],
  )
  return (
    <>
      <Field drag={drag}>
        <SurfaceHost
          specs={home.specs}
          candidates={home.front}
          handlers={home.handlers}
          onProblem={onProblem}
          tools={toolsOf}
        />
      </Field>
      {undo !== null && <UndoLine key={undo.id} onUndo={onUndo} claim={claimUndo} />}
      <WaitingList label={WAITING_LABEL} candidates={view.waiting} {...rows} />
      {tally.times > 0 && (
        <p className="vh-note" role="note" data-problems>
          {problemsNote(tally)}
        </p>
      )}
    </>
  )
}

interface Rows {
  handlers: Home['handlers']
  letGo: ReadonlySet<string>
  now: number
  onLetGo: (id: string) => void
  fresh: ReadonlySet<string>
  aside: ReadonlySet<string>
  onBringBack: (id: string) => void
}

function Arranged({ home, view, now, props }: { home: Home; view: HomeView; now: number; props: NextHomeProps }) {
  const { handlers, letGo, onLetGo, front } = home
  const [plain, setPlain] = useState(false)
  const empty = front.length === 0 && view.waiting.length === 0
  const fresh = useMemo(() => new Set(view.fresh), [view.fresh])
  const aside = useMemo(() => new Set(view.aside), [view.aside])
  const rows: Rows = { handlers, letGo, now, onLetGo, fresh, aside, onBringBack: home.corrects.onBringBack }
  return (
    <>
      <button type="button" className="vh-toggle" aria-pressed={plain} onClick={() => setPlain((on) => !on)}>
        {plain ? CARD_VIEW : LIST_VIEW}
      </button>
      <p className="vh-live" role="status" aria-live="polite">
        {countWords(view)}
        {view.fresh.length > 0 && ` ${newWords(view.fresh.length)}`}
      </p>
      <Landing landed={home.corrects.landed} view={view} />
      {empty && <p className="vh-quiet">{EMPTY_LINE}</p>}
      {!empty && plain && <WaitingList label={HOME_LABEL} candidates={listOf(view)} {...rows} open />}
      {!empty && !plain && <Front home={home} view={view} rows={rows} />}
      {!empty && <OrderLine view={view} decider={props.decider} />}
      <Notes view={view} refreshFailed={props.refreshFailed === true} />
    </>
  )
}

function Ready({ props, needs, now }: { props: NextHomeProps; needs: Needs; now: number }) {
  const home = useHome(props, needs, now)
  // Until the decision asked on opening settles (its deadline at the latest), no card is drawn: none moves afterwards.
  if (!home.view)
    return (
      <p className="vh-quiet" role="status" data-deciding>
        {DECIDING}
      </p>
    )
  return <Arranged home={home} view={home.view} now={now} props={props} />
}

export function NextHome(props: NextHomeProps) {
  const { state } = props
  const slow = useSlow(state.kind === 'loading')
  const shown: ReadState = state.kind === 'loading' && slow ? { kind: 'slow' } : state
  return (
    <main data-next className="vh-home" aria-label={HOME_NAME}>
      <div className="vn-light">
        <SophiaLight mode="rest" target={null} attention={null} working={false} onPaper />
      </div>
      <div className="vh-page">
        {props.top && (
          <div className="vh-top" data-slot="top">
            {props.top}
          </div>
        )}
        {SOURCE_NOTE[props.source] !== '' && (
          <p className="vn-note" role="note">
            {SOURCE_NOTE[props.source]}
          </p>
        )}
        {shown.kind === 'ready' ? (
          <Ready props={props} needs={shown.needs} now={shown.now} />
        ) : (
          <HomeNotice state={shown} onRetry={props.onRetry} onStop={props.onStopWaiting} onSignIn={props.onSignIn} />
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

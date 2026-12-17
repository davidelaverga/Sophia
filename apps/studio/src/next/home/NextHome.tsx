// Home on live needs (VP-06, first slice): the needs the service returned, as Violet cards through the surface host, one
// leading. It renders; the words are in home-view.ts and sentence-view.ts, the order in decide/rules.ts. The places row, the Room entrance and the
// composer are the mount's (NextHomeMount.tsx): `top` and `footer` are their places.
import type { ProjectSummary } from '@sophia/contracts'
import { useCallback, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useSlow } from '../../app/useSlow.ts'
import { SophiaLight } from '../../features/light/SophiaLight.tsx'
import { SurfaceHost } from '../surface/SurfaceHost.tsx'
import { specsFor } from './build-spec.ts'
import { keepLetGo, readLetGo, storeIn } from './expired.ts'
import type { LetGoStore } from './expired.ts'
import { HomeNotice } from './HomeNotice.tsx'
import {
  homeView,
  listOf,
  countWords,
  EMPTY_LINE,
  droppedWords,
  goneWords,
  SOURCE_NOTE,
  HOME_LABEL,
  LIST_VIEW,
  CARD_VIEW,
} from './home-view.ts'
import { handlersFor } from './handlers.ts'
import type { Destination } from './handlers.ts'
import type { ReadState } from './needs-read.ts'
import { WaitingList } from './WaitingList.tsx'
import { toCandidates } from './to-candidates.ts'
import type { Source } from './to-candidates.ts'
import '../theme/violet.css'
import '../theme/field.css'
import './home.css'

export interface NextHomeProps {
  state: ReadState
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
}

const browserStore = (): LetGoStore =>
  storeIn({
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
  })

type Needs = Extract<ReadState, { kind: 'ready' }>['needs']

/** Everything Ready shows, worked out from the read: the view, the handlers, and what "let it go" has kept. */
function useHome(props: NextHomeProps, needs: Needs, now: number) {
  const store = useMemo(() => props.letGoStore ?? browserStore(), [props.letGoStore])
  const [left, setLeft] = useState<readonly string[]>([])
  const [letGo, setLetGo] = useState<ReadonlySet<string>>(() => readLetGo(store))
  const built = useMemo(
    () => toCandidates(needs, props.projects, now, props.source),
    [needs, props.projects, now, props.source],
  )
  const shown = useMemo(() => built.candidates.filter((c) => !left.includes(c.id)), [built, left])
  const view = useMemo(
    () => homeView({ candidates: shown, dropped: built.dropped, now, letGo }),
    [shown, built.dropped, now, letGo],
  )
  const { navigate, markSeen } = props
  const handlers = useMemo(
    () =>
      handlersFor({
        needs: () => needs,
        navigate,
        markSeen,
        onSeen: (id) => setLeft((before) => [...before, id]),
      }),
    [needs, navigate, markSeen],
  )
  const onLetGo = useCallback((id: string) => setLetGo(keepLetGo(store, id)), [store])
  const front = useMemo(() => [...(view.lead ? [view.lead] : []), ...view.beside], [view])
  const specs = useMemo(() => specsFor(front, view.lead?.id ?? null), [front, view.lead])
  return { view, handlers, letGo, onLetGo, front, specs }
}

function Ready({ props, needs, now }: { props: NextHomeProps; needs: Needs; now: number }) {
  const { view, handlers, letGo, onLetGo, front, specs } = useHome(props, needs, now)
  const [plain, setPlain] = useState(false)
  const empty = front.length === 0 && view.waiting.length === 0
  const rows = { handlers, letGo, now, onLetGo }
  return (
    <>
      <button type="button" className="vh-toggle" aria-pressed={plain} onClick={() => setPlain((on) => !on)}>
        {plain ? CARD_VIEW : LIST_VIEW}
      </button>
      <p className="vh-live" role="status" aria-live="polite">
        {countWords(view)}
      </p>
      {empty && <p className="vh-quiet">{EMPTY_LINE}</p>}
      {!empty && plain && <WaitingList label={HOME_LABEL} candidates={listOf(view)} {...rows} open />}
      {!empty && !plain && (
        <>
          <div className="vh-field" data-field>
            <SurfaceHost specs={specs} candidates={front} handlers={handlers} />
          </div>
          <WaitingList label="Everything waiting" candidates={view.waiting} {...rows} />
        </>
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

export function NextHome(props: NextHomeProps) {
  const { state } = props
  const slow = useSlow(state.kind === 'loading')
  const shown: ReadState = state.kind === 'loading' && slow ? { kind: 'slow' } : state
  return (
    <main data-next className="vh-home" aria-label="Home">
      <div className="vn-light">
        <SophiaLight mode="rest" target={null} attention={null} working={false} />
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

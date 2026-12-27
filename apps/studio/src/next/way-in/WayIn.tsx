// The way in as one moment (docs/plans/one-moment.md): on Home's own ground, her one light beside the one piece there is. It asks
// where the email goes, then for its code, then says what is being opened, and is still that same piece as Home takes it from
// where it stands. It is over whatever opens under it until then; in any other place it goes, and her light into that place's mark.
// Home's own sheets, in the order Home has them: what is here first is first there too.
import '../theme/violet.css'
import '../theme/field.css'
import '../theme/orb.css'
import '../home/home.css'
import '../theme/board.css'
import '../home/board-page.css'
import '../home/dock.css'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { accountOf } from '../../app/auth-callback.ts'
import { sendMagicLink, verifyEmailCode, type AuthState } from '../../app/auth.ts'
import type { WayInProps } from '../../app/way.ts'
import { Mark } from '../../app/Mark.tsx'
import { herIs } from '../../app/one-take.ts'
import { openWay, whereLeft, type At, type Rects } from '../../app/passage.ts'
import { askedAs, remembered, rememberIfAsked } from '../../app/remembered.ts'
import { isEvening } from '../../app/time-words.ts'
import { useMedia } from '../../app/useMedia.ts'
import { useNow } from '../../app/use-now.ts'
import { figureStudio } from '../../features/figure/studio.ts'
import { shortName } from '../../features/voice/room-view.ts'
import { Piece } from './Piece.tsx'
import { HerLight, type Mood } from './HerLight.tsx'
import { her, inStep, OWN, says } from './her.ts'
import type { Ports } from './use-door.ts'
import './way-in.css'

type Props = WayInProps & { ports?: Ports }

const PORTS: Ports = {
  // Whoever asked to be remembered is whoever this goes to (app/remembered.ts).
  send: (email) => {
    askedAs(email)
    return sendMagicLink(email)
  },
  verify: verifyEmailCode,
}
const REST: Mood = { mode: 'rest', attention: null }
/** Where her light goes in a place that isn't Home: its own mark. */
const MARK = '.topbar .umbral, .places-bar .umbral, .vp-brand .umbral, .screen-mark .umbral'
const GOES = 420

/** The middle of a light: it is as high as it is wide, whatever it is in. */
const middle = (el: Element | null): At | null => {
  const at = el?.getBoundingClientRect()
  return at && at.width > 0 ? { x: at.x + at.width / 2, y: at.y + at.width / 2, size: at.width } : null
}

const isIn = (auth: AuthState) => auth.status === 'signed_in' && auth.identity.role !== 'guest'

const HERS = '.hb-her'
/** What she does changes in her this slowly: until then she is not yet as the other is. */
const CHANGES = 900

/** Until what opens takes over, keys go to nothing one can't see. */
function guards(page: HTMLElement | null): () => void {
  const guard = (e: KeyboardEvent) => {
    if (e.target instanceof Node && page?.contains(e.target)) return
    e.stopImmediatePropagation()
    if (e.key !== 'Tab') return
    e.preventDefault()
    page?.querySelector('button')?.focus()
  }
  window.addEventListener('keydown', guard, true)
  return () => window.removeEventListener('keydown', guard, true)
}

const rectsOf = (page: HTMLElement | null): Rects =>
  new Map(
    [...(page?.querySelectorAll<HTMLElement>('[data-moves]') ?? [])].map((one) => [
      one.dataset.moves ?? '',
      one.getBoundingClientRect(),
    ]),
  )

/** What stands here is told to Home, and whatever takes it from here ends this. */
function usePassage(
  page: RefObject<HTMLElement | null>,
  inside: boolean,
  { onOver, onMood }: { onOver: () => void; onMood: (mood: Mood) => void },
) {
  useLayoutEffect(() => {
    if (!inside) return undefined
    const el = page.current
    const root = document.documentElement
    const free = guards(el)
    let told = -CHANGES
    // One of her at every moment: this one, until she is where that one stands and as it is.
    const there = () => {
      const left = CHANGES - (performance.now() - told)
      if (left > 0) {
        setTimeout(() => her()?.go(() => middle(document.querySelector(HERS)), there), left)
        return
      }
      const other = document.querySelector(HERS)
      if (other) inStep(other)
      her()?.hide()
      root.removeAttribute('data-her')
      onOver()
    }
    const close = openWay({
      rects: () => rectsOf(el),
      her: () => her()?.at() ?? { x: 0, y: 0, size: 0 },
      gives: () => says('gives'),
      does: (mode) => {
        told = performance.now()
        onMood({ mode, attention: null })
      },
      taken: () => {
        free()
        root.setAttribute('data-her', '')
        if (el) el.style.display = 'none'
        document.querySelector<HTMLElement>('.vh-home:not(.wi)')?.focus({ preventScroll: true })
        her()?.go(() => middle(document.querySelector(HERS)), there)
      },
      land: () => {
        if (!el || el.dataset.goes !== undefined || el.style.display === 'none') return
        free()
        el.dataset.goes = ''
        // To where she is in the place there is, or, where she isn't in it, to the app's own mark.
        her()?.go(() => herIs() ?? middle(document.querySelector(MARK)))
        setTimeout(onOver, GOES)
      },
    })
    return () => {
      free()
      close()
      root.removeAttribute('data-her')
    }
  }, [page, inside, onOver, onMood])
}

/** This device keeps whoever asked for it, once they are in. */
function useRemembers(auth: AuthState) {
  const identity = auth.status === 'signed_in' && auth.identity.role !== 'guest' ? auth.identity : null
  useEffect(() => {
    if (!identity) return
    // By the name they were kept by: the one they chose is known on their Home (features/home/You.tsx), and an address says another.
    const was = remembered()
    rememberIfAsked(identity, was?.account === accountOf(identity) ? was.name : shortName(identity.name))
  }, [identity])
  return identity ? accountOf(identity) : null
}

/** Home is fetched while the email is on its way, or who is in is found out, so it is here by the time they are; not on a
 * connection that asks to save data. One that can't be fetched now is asked for again as it is needed. */
function useAhead(begun: boolean) {
  useEffect(() => {
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } }
    if (!begun || connection?.saveData === true) return
    void Promise.allSettled([import('../home/NextHomeMount.tsx'), import('../../features/home/HomeBoard.tsx')])
  }, [begun])
}

function useMood(page: RefObject<HTMLElement | null>) {
  const [mood, setMood] = useState<Mood>(REST)
  // She is beside the piece, and by as much as it asks.
  const slot = useCallback(() => {
    const at = middle(page.current?.querySelector('.wi-at') ?? null)
    return at ?? { x: window.innerWidth / 2, y: window.innerHeight * 0.4, size: OWN * 1.4 }
  }, [page])
  return { mood, setMood, slot }
}

function Page({
  children,
  page,
  evening,
}: {
  children: ReactNode
  page: RefObject<HTMLElement | null>
  evening: boolean
}) {
  return (
    <main ref={page} data-next className="vh-home wi" data-boards data-evening={evening || undefined} data-content>
      <div className="vh-page" data-board>
        <div className="vh-top">
          <div className="vp-top">
            <span className="vp-brand">
              <Mark size={24} />
              <span className="vp-brand-word">Sophia</span>
            </span>
          </div>
        </div>
        {children}
      </div>
    </main>
  )
}

function Way({ auth, home, ended, onAccept, onDecline, ports = PORTS, onOver }: Props & { onOver: () => void }) {
  const page = useRef<HTMLElement>(null)
  const inside = isIn(auth)
  const { mood, setMood, slot } = useMood(page)
  const minute = useNow(60_000)
  const evening = home && isEvening(new Date(minute))
  const narrow = useMedia('(max-width: 680px)')
  usePassage(page, inside, { onOver, onMood: setMood })
  useRemembers(auth)
  useAhead(home && (inside || auth.status === 'loading' || mood.mode === 'think'))
  // Figures take their first seconds to be ready: nobody waits for theirs at Home.
  useEffect(() => void figureStudio(), [])
  return (
    <>
      {/* First: whatever comes out of her needs her to be there. */}
      <HerLight from={whereLeft} {...{ mood, slot, page }} />
      <Page {...{ page, evening }}>
        <Piece {...{ auth, home, ended, narrow, onAccept, onDecline, ports }} onMood={setMood} />
      </Page>
    </>
  )
}

export default function WayIn(props: Props) {
  const [over, setOver] = useState(false)
  const inside = isIn(props.auth)
  if (over && !inside) setOver(false)
  const end = useCallback(() => setOver(true), [])
  const { onHere } = props
  useEffect(onHere, [onHere])
  return over && inside ? null : <Way {...props} onOver={end} />
}

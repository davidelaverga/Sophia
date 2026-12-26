// The one piece of the way in, and beside it whoever this device remembers. What it holds changes in place: what was there goes,
// it takes the size of what comes, and that is read. It is Home's own first piece (features/home/board.css), under its name.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { AuthState } from '../../app/auth.ts'
import { accountOf } from '../../app/auth-callback.ts'
import { askedToRemember, askToRemember, forgetRemembered, remembered, type Remembered } from '../../app/remembered.ts'
import { useNow } from '../../app/use-now.ts'
import { Person } from '../../features/home/Person.tsx'
import { arrive, calm, SPRING } from '../../features/home/moves.ts'
import type { Mood } from './HerLight.tsx'
import { Scene, See, useShow } from './Scene.tsx'
import { SCENE } from './scene.ts'
import { her, seed } from './her.ts'
import { Holds, Notice } from './Holds.tsx'
import { useAddress, type Ports } from './use-door.ts'
import { isNot, stepOf, WORDS, type At, type Step } from './words.ts'
import { writes } from './writes.ts'

interface Props {
  auth: AuthState
  home: boolean
  ended: string | null | undefined
  narrow: boolean
  onAccept: () => Promise<void>
  onDecline: () => void
  ports: Ports
  onMood: (mood: Mood) => void
}

const TAKES = { goes: 130, grows: 560 }
/** Whatever is ready sooner than this is never said to be opening. */
const SAID_AFTER = 300

/** What it holds now: what it is to hold comes once what was there has gone. */
function useShown(step: Step | null, inside: RefObject<HTMLElement | null>): Step | null {
  const [shown, setShown] = useState(step)
  useEffect(() => {
    if (step === shown) return undefined
    const el = inside.current
    if (!el || calm()) {
      setShown(step)
      return undefined
    }
    const goes = el.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: TAKES.goes,
      easing: 'ease-out',
      fill: 'forwards',
    })
    goes.onfinish = () => setShown(step)
    return () => goes.cancel()
  }, [step, shown, inside])
  return shown
}

/** It comes out of her, and from then on it is as tall as what it holds, and grows to it. */
function useGrows(piece: RefObject<HTMLElement | null>, shown: Step | null) {
  const was = useRef<number | null>(null)
  useLayoutEffect(() => {
    const el = piece.current
    const inside = el?.firstElementChild
    if (!el || !(inside instanceof HTMLElement)) return undefined
    const grow = () => {
      // As it is laid out, and not as it is seen on its way here.
      const [from, to] = [was.current, inside.offsetHeight]
      was.current = to
      if (from === null || Math.abs(to - from) < 1 || calm()) return
      const frames = [{ height: `${String(from)}px` }, { height: `${String(to)}px` }]
      el.animate(frames, { duration: TAKES.grows, easing: SPRING })
    }
    if (was.current === null) {
      const board = el.closest<HTMLElement>('.wi-hb')
      if (board) arrive(board, undefined, her()?.at() ?? seed())
      was.current = el.offsetHeight
    } else grow()
    const sizes = new ResizeObserver(grow)
    sizes.observe(inside)
    return () => sizes.disconnect()
  }, [piece, shown])
}

function useLasting(is: boolean, after: number): boolean {
  const [lasts, setLasts] = useState(false)
  useEffect(() => {
    if (!is) return undefined
    const timer = setTimeout(() => setLasts(true), after)
    return () => {
      clearTimeout(timer)
      setLasts(false)
    }
  }, [is, after])
  return is && lasts
}

function useWho() {
  const [who, setWho] = useState<Remembered | null>(() => remembered())
  const [forgot, setForgot] = useState<string | null>(null)
  const [keeps, setKeeps] = useState(() => askedToRemember())
  const forget = () => {
    setForgot(who?.name ?? null)
    setWho(null)
    forgetRemembered()
  }
  const keep = (is: boolean) => {
    askToRemember(is)
    setKeeps(is)
  }
  return { who, forgot, forget, keeps, keep }
}

/** What she does by what one does: she attends to where they write, and thinks while something goes. */
function useAttends(busy: boolean, onMood: Props['onMood']) {
  useEffect(() => writes((at) => onMood({ mode: at ? 'listen' : 'rest', attention: at })), [onMood])
  useEffect(() => {
    if (!busy) return undefined
    onMood({ mode: 'think', attention: null })
    return () => onMood({ mode: 'rest', attention: null })
  }, [busy, onMood])
}

/** What the one piece is to hold, and since when: what opens stands here only once it is worth saying. */
function useStep(auth: AuthState, at: At, inside: RefObject<HTMLElement | null>) {
  const guest = auth.status === 'signed_in' && auth.identity.role === 'guest'
  const wanted = stepOf(auth.status, guest, at)
  const said = useLasting(wanted === 'opening', SAID_AFTER)
  const [stood, setStood] = useState(wanted !== 'opening')
  if (!stood && (said || wanted !== 'opening')) setStood(true)
  const shown = useShown(stood ? wanted : null, inside)
  return { wanted, said, shown }
}

/** Whoever came in is who is greeted, or nobody is. */
function greeted(who: Remembered | null, auth: AuthState, shown: Step): Remembered | null {
  if (shown === 'offer') return null
  const other =
    auth.status === 'signed_in' && auth.identity.role !== 'guest' && accountOf(auth.identity) !== who?.account
  return other ? null : who
}

function Greets({ who, onForget }: { who: Remembered; onForget: (() => void) | null }) {
  const now = new Date(useNow(60_000))
  return (
    <div className="hb-col" data-col="you">
      <Person account={who.account} name={who.name} now={now}>
        {onForget && (
          <p className="hb-own">
            <button type="button" onClick={onForget}>
              {isNot(who.name)}
            </button>
          </p>
        )}
      </Person>
    </div>
  )
}

const Legal = ({ first }: { first: boolean }) => (
  <p className="wi-legal">
    {first && `${WORDS.first} `}
    By continuing you agree to the <a href="/terms">Terms</a> and acknowledge the <a href="/privacy">Privacy notice</a>.
  </p>
)

interface AroundProps {
  shown: Step
  known: boolean
  show: ReturnType<typeof useShow>
  /** They have been to see how she works, and are back. */
  back: boolean
  onSee: () => void
}

/** Around it, while there is still nobody in: what Sophia is, for whoever is new, how she works, for whoever asks, and what
 * continuing means. */
function Around({ shown, known, show, back, onSee }: AroundProps) {
  if (shown !== 'address' && shown !== 'ways' && shown !== 'works') return null
  return (
    <>
      {shown !== 'ways' && !known && (
        <>
          <p className="wi-is">
            {SCENE.is}
            <span>{SCENE.who}</span>
          </p>
          <div className="wi-shows">
            {shown === 'address' && <See {...{ back, onSee }} />}
            <Scene beat={show.beat} />
          </div>
        </>
      )}
      {shown !== 'works' && <Legal first={!known} />}
    </>
  )
}

export function Piece(props: Props) {
  const { auth, ended, narrow, ports, onMood } = props
  const [at, setAt] = useState<At>('address')
  const [piece, inside] = [useRef<HTMLElement>(null), useRef<HTMLDivElement>(null)]
  const { who, forgot, forget, keeps, keep } = useWho()
  const [back, setBack] = useState(false)
  const address = useAddress(ports, () => {
    setBack(false)
    setAt('sent')
  })
  const { wanted, said, shown } = useStep(auth, at, inside)
  // Once they are in, the sign-in begins again from its beginning.
  if (wanted === 'opening' && at !== 'address') setAt('address')
  useGrows(piece, shown)
  const show = useShow(shown === 'works')
  useAttends(address.going || wanted === 'opening' || show.beat?.works === true, onMood)
  const see = () => {
    setBack(true)
    setAt('works')
  }
  if (shown === null) return null
  const greets = greeted(who, auth, shown)
  return (
    <>
      <div className="hb wi-hb" data-shape={narrow ? 'narrow' : 'wide'} data-greets={greets ? '' : undefined}>
        {greets && <Greets who={greets} onForget={shown === 'opening' ? null : forget} />}
        <div className="hb-col" data-col="waits">
          <div className="wi-stands">
            <section ref={piece} className="hb-piece hb-lead" data-moves="lead" data-step={shown}>
              <div ref={inside} className="hb-lead-in" key={shown}>
                <Holds
                  {...props}
                  {...{ step: shown, said, address, who, keeps }}
                  notice={<Notice {...{ auth, ended, forgot }} />}
                  onKeeps={keep}
                  onAt={setAt}
                  onAgain={show.again}
                />
              </div>
            </section>
            <span className="wi-at" aria-hidden />
          </div>
        </div>
      </div>
      <Around {...{ shown, show, back }} known={who !== null} onSee={see} />
    </>
  )
}

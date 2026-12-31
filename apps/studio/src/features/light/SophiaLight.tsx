// SophiaLight: the light as a React component. React says what the room is (mode, where she sits,
// whom she attends to, whether work runs); the engine draws it outside React's render cycle.
import {
  lazy,
  Suspense,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type Ref,
  type RefObject,
} from 'react'
import { grows } from '../../app/panel/worn.ts'
import { usePaper } from '../../app/theme.ts'
import { defaultTarget, LightEngine, type LightInput, type LightMode, type LightTarget, type MarkAt } from './engine.ts'
import type { Mode } from './her/feels.ts'
import { gladOfIt } from './her/now.ts'
import type { Point } from './motion.ts'
import { highRest, restsHigh, sameRest } from './screen-rest.ts'
import { markSize, shapedTarget } from './threshold.ts'
import { Threshold } from './Threshold.tsx'

export interface SophiaLightHandle {
  /** The floor travels from one person, through Sophia, to the next. */
  handoff: (from: Point, to: Point) => void
  /** A result arrived: one soft bloom (orb-result.md). */
  arrive: () => void
}

interface Props extends LightInput {
  ref?: Ref<SophiaLightHandle>
  /** Someone writing at this point: the light leans a little towards it (the sign-in's threshold, threshold.ts). */
  pull?: Point | null
  /** Someone is through (the threshold): the light condenses where it rests and Umbral forms there, rising from `from`. */
  formed?: { from: Point | null } | null
  /** A guest waits at the door: at rest she breathes deeper and slower (guest-light-opens.md). */
  waiting?: boolean | undefined
  /**
   * A screen without a room (sign-in, the home, an invitation): the light is the first child of `.screen` and its
   * words are the `.screen-body` beside it. The light rests higher and smaller when they would not fit under it.
   */
  screen?: boolean
  /** Where she is when not simply here (orb-presence.md): `data-presence` on the box, for the paper orb. */
  presence?: 'away' | 'joining' | 'paused' | null
  /** She speaks but this browser blocked her sound: `data-sound` on the box, a call on the paper orb's rim. */
  sound?: 'blocked' | null
  /** Draw as on paper whatever the root's theme: a light ground inside a dark Studio. Unset: follows the root. */
  onPaper?: boolean
}

/**
 * On a screen without a room the light follows its words (screen-rest.ts): it rests high when they would not fit
 * under it, and marks the screen (`data-rest-high`) so theme.css starts the words by the same numbers. A window that
 * changes decides afresh; words that grow can only lift the light, so typing never drops it back mid-word; the fonts
 * arriving decide afresh too.
 */
function useScreenRest(screen: boolean, box: RefObject<HTMLDivElement | null>): LightTarget | null {
  const [rest, setRest] = useState<LightTarget | null>(null)
  useLayoutEffect(() => {
    const room = screen ? box.current?.parentElement : null
    const words = room?.querySelector('.screen-body')
    if (!room || !(words instanceof HTMLElement)) return undefined
    let high = false
    const place = (keep: boolean) => {
      const { clientWidth: width, clientHeight: height } = room
      high = (keep && high) || restsHigh(width, height, words.offsetHeight)
      room.toggleAttribute('data-rest-high', high)
      const next = high ? highRest(width, height) : null
      setRest((was) => (sameRest(was, next) ? was : next))
    }
    place(false)
    const resized = new ResizeObserver(() => place(false))
    const grown = new ResizeObserver(() => place(true))
    resized.observe(room)
    grown.observe(words)
    // The font arriving is not typing: words set in a wider fallback (a line more) that settle shorter are decided
    // afresh, without the growth's latch, so a rest lifted only by the fallback comes back down (Codex on #247).
    let live = true
    void document.fonts.ready.then(() => {
      if (live) place(false)
    })
    return () => {
      live = false
      resized.disconnect()
      grown.disconnect()
    }
  }, [screen, box])
  return rest
}

interface BoxSize {
  width: number
  height: number
}

/**
 * The box's size while the light is shaped from where it rests (threshold.ts), so a resized window places it and its
 * mark again; null otherwise, so a light that isn't shaped (the room's) neither observes nor renders for it.
 */
function useShapingSize(box: RefObject<HTMLDivElement | null>, shaping: boolean): BoxSize | null {
  const [size, setSize] = useState<BoxSize | null>(null)
  useLayoutEffect(() => {
    const b = box.current
    if (!shaping || !b) return undefined
    const measure = () => {
      // Out of sight the box has no size: keep the last one, so nothing is shaped (or formed) at nothing.
      if (b.clientWidth < 1 || b.clientHeight < 1) return
      setSize((was) =>
        was?.width === b.clientWidth && was.height === b.clientHeight
          ? was
          : { width: b.clientWidth, height: b.clientHeight },
      )
    }
    measure()
    const resized = new ResizeObserver(measure)
    resized.observe(b)
    return () => resized.disconnect()
  }, [box, shaping])
  return shaping ? size : null
}

/**
 * The box's marks: what she is doing, whom she attends to and where the mark forms, as the engine was told, for the checks
 * to read; and where she is and whether her sound is blocked, for the paper orb to draw (orb-presence.md).
 */
function boxData(
  mode: LightMode,
  attention: Point | null,
  mark: MarkAt | null,
  { presence, sound, waiting }: { [K in 'presence' | 'sound' | 'waiting']: Props[K] },
) {
  return {
    'data-mode': mode,
    'data-waiting': waiting ? '' : undefined,
    'data-attention': attention ? `${String(Math.round(attention.x))} ${String(Math.round(attention.y))}` : undefined,
    'data-mark': mark ? `${String(Math.round(mark.x))} ${String(Math.round(mark.y))} ${String(mark.size)}` : undefined,
    'data-presence': presence ?? undefined,
    'data-sound': sound ?? undefined,
  }
}

const handleOf = (engine: RefObject<LightEngine | null>): SophiaLightHandle => ({
  handoff: (from, to) => engine.current?.handoff(from, to),
  arrive: () => {
    engine.current?.arrive()
    gladOfIt()
  },
})

/**
 * On paper the trace writes in the paper's inks (trace.ts) and no WebGL canvas is kept. The root's theme is followed as it
 * changes, unless the caller draws on paper whatever the root is (`onPaper`: a light ground inside a dark Studio).
 */
function usePaperAs(onPaper: boolean | undefined): boolean {
  const root = usePaper()
  return root || onPaper === true
}

/** In the pilot she is one in all of the app, and is drawn here as in the person's own space (docs/plans/one-sophia.md). */
const HerOrb =
  import.meta.env.VITE_SOPHIA_NEXT === '1'
    ? lazy(() => import('./her/HerOrb.tsx').then((m) => ({ default: m.HerOrb })).catch(() => ({ default: () => null })))
    : null
const onRoot = (tell: () => void) => {
  const watch = new MutationObserver(tell)
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-next-room'] })
  return () => watch.disconnect()
}
const DOES: Readonly<Record<LightMode, Mode>> = {
  rest: 'rest',
  listen: 'listen',
  think: 'think',
  speak: 'speak',
  work: 'write',
}
/** Where the engine has her in the light's box, and how large her ball is there (app/theme.css, the paper's orb). */
const BALL = 0.3
const LARGEST = 1.2
const said = (box: HTMLElement, name: string) => parseFloat(box.style.getPropertyValue(name))
/** On Home and on the way in the page's sheet has her at a place of its own, whatever the engine says. That is asked of the page now and then. */
const LOOKS = 900
type Place = { x: number; y: number; r: number }
const sheets = new WeakMap<HTMLElement, { at: number; is: Place | 'away' | null }>()
function bySheet(box: HTMLElement): Place | 'away' | null {
  const was = sheets.get(box)
  if (was && performance.now() - was.at < LOOKS) return was.is
  const style = getComputedStyle(box)
  const [x = 0, y = 0, r = 0] = ['--lx', '--ly', '--lr'].map((name) => parseFloat(style.getPropertyValue(name)))
  // Put away for a talk, she is in that, and there is one of her.
  // The engine may have said nothing yet: what the sheet says is so from the first moment.
  const isSame = Math.abs(r - said(box, '--lr')) <= 1
  const own = r > 0 && !isSame ? { x, y, r: r * BALL } : null
  const is = style.visibility === 'hidden' ? 'away' : own
  sheets.set(box, { at: performance.now(), is })
  return is
}
function herIn(box: HTMLElement) {
  const [x, y, r] = [said(box, '--lx'), said(box, '--ly'), said(box, '--lr')]
  const isSaid = x > 0 && r > 0
  const sheet = bySheet(box)
  if (sheet === 'away') return null
  return sheet ?? (isSaid ? { x, y, r: r * BALL * Math.min(LARGEST, said(box, '--ls') || 1) } : null)
}
const loudIn = (box: HTMLElement) => Math.max(said(box, '--amp') || 0, said(box, '--hear') || 0)

interface HersProps {
  box: RefObject<HTMLDivElement | null>
  mode: LightMode
  presence: Props['presence'] | undefined
  off: boolean
}
function Hers({ box, mode, presence, off }: HersProps) {
  const pilot = useSyncExternalStore(onRoot, grows, () => false)
  if (!HerOrb || !pilot || off) return null
  return (
    <Suspense fallback={null}>
      <HerOrb
        place={box}
        at={herIn}
        mode={DOES[mode]}
        loud={loudIn}
        pale={presence === 'away' || presence === 'paused'}
        comes={presence === 'joining'}
      />
    </Suspense>
  )
}

export function SophiaLight({
  mode,
  target,
  attention,
  working,
  voice = null,
  hearing = null,
  screen = false,
  pull = null,
  formed = null,
  waiting,
  presence,
  sound,
  onPaper,
  ref,
}: Props) {
  const box = useRef<HTMLDivElement>(null)
  const glCanvas = useRef<HTMLCanvasElement>(null)
  const traceCanvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<LightEngine | null>(null)
  const rest = useScreenRest(screen, box)
  const shaping = pull !== null || formed !== null
  const size = useShapingSize(box, shaping)
  // Where the light rests once through, for the mark to form there: the same numbers the engine is given.
  const [restsAt, setRestsAt] = useState<LightTarget | null>(null)
  const paper = usePaperAs(onPaper)
  const markAt = formed && restsAt ? { x: restsAt.x, y: restsAt.y, size: markSize(restsAt.radius) } : null

  useEffect(() => {
    if (!box.current || !traceCanvas.current) return undefined
    const running = new LightEngine(box.current, traceCanvas.current)
    engine.current = running
    return () => {
      running.stop()
      engine.current = null
    }
  }, [])

  useEffect(() => {
    engine.current?.setPaper(paper, glCanvas.current)
  }, [paper])

  useEffect(() => {
    const placed = target ?? rest
    // Leaning or formed, the light is placed from where it would rest; otherwise the engine places it as before.
    const base = shaping ? (placed ?? (size ? defaultTarget(size.width, size.height) : null)) : null
    const shaped = base ? shapedTarget(base, pull, formed !== null) : placed
    const through = formed ? base : null
    const mark = through ? { x: through.x, y: through.y, size: markSize(through.radius) } : null
    engine.current?.update({ mode, target: shaped, attention, working, mark, voice, hearing, waiting })
    setRestsAt((was) => (sameRest(was, through) ? was : through))
  }, [mode, target, rest, attention, working, voice, hearing, pull, formed, shaping, size, waiting])

  useImperativeHandle(ref, () => handleOf(engine), [])

  return (
    <div ref={box} className="light" aria-hidden {...boxData(mode, attention, markAt, { presence, sound, waiting })}>
      {/* The WebGL light is the room's: on paper no canvas, so no context held for a light never drawn there. */}
      {!paper && <canvas ref={glCanvas} className="light-gl" />}
      {/* Where she forms the mark, or leans to it, that is what is seen of her. */}
      <Hers {...{ box, mode, presence }} off={shaping} />
      <canvas ref={traceCanvas} className="light-trace" />
      {formed && restsAt && <Threshold at={restsAt} from={formed.from} />}
    </div>
  )
}

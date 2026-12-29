// A page there is before anyone is in, or beside it (app/SignIn.tsx's `Centered`): an invitation and its lobby, how a visit ended, a door that is closed,
// what couldn't be opened. It is the way in's own: one piece on Home's ground, with her light at its corner. From one of them to the next she stays,
// and the piece takes the size of what it holds now; what each says and does is its caller's.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { useNight } from '../../app/night.ts'
import type { CenteredProps } from '../../app/way.ts'
import { isLeft, leftAt, whereLeft } from '../../app/passage.ts'
import { arrive, calm, SPRING } from '../../features/home/moves.ts'
import { Ground } from './Ground.tsx'
import { her, says, seed } from './her.ts'
import { HerLight } from './HerLight.tsx'
import { useMood } from './slot.ts'
import { writes } from './writes.ts'
import './standing.css'

const TAKES = { grows: 560, comes: 300 }
/** Another of them was here just now: longer than that, this one comes by itself. */
const FRESH = 400
let stood: { h: number; when: number } | null = null

function goesOnFrom(): number | null {
  return stood && performance.now() - stood.when < FRESH ? stood.h : null
}

/** It comes out of her; or, where another stood, it is that one, and grows to what it holds now. */
function useStands(piece: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = piece.current
    const inside = el?.firstElementChild
    if (!el || !(inside instanceof HTMLElement)) return undefined
    const was = goesOnFrom()
    let [h, seen] = [was ?? el.offsetHeight, false]
    const grows = () => {
      const [from, to] = [h, inside.offsetHeight]
      h = to
      if (Math.abs(to - from) < 1 || calm()) return
      el.animate([{ height: `${String(from)}px` }, { height: `${String(to)}px` }], {
        duration: TAKES.grows,
        easing: SPRING,
      })
    }
    const board = el.closest<HTMLElement>('.wi-hb')
    if (was === null) {
      if (board) arrive(board, undefined, her()?.at() ?? seed())
    } else {
      inside.animate([{ opacity: 0 }, { opacity: 1 }], { duration: TAKES.comes, easing: 'ease-out' })
      grows()
    }
    const sizes = new ResizeObserver(grows)
    sizes.observe(inside)
    const frame = requestAnimationFrame(() => {
      seen = true
      stood = null
    })
    return () => {
      sizes.disconnect()
      cancelAnimationFrame(frame)
      if (seen) stood = { h, when: performance.now() }
    }
  }, [piece])
}

/** The room may take this long to have her, and then this is out in no more than that. */
const [WAITS, OUT, SAID] = [3000, 340, 130]
const goesOut = (one: Element | null | undefined, ms: number) => {
  const goes = one?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-out', fill: 'forwards' })
  if (goes) goes.onfinish = () => one?.remove()
}
/** Into the room: what stood here stays over it until it has her, and goes out from there. */
function staysOver(page: HTMLElement): void {
  const [ground, light] = [page, document.querySelector<HTMLElement>('.wi-her')].map((one) => {
    const copy = one?.cloneNode(true)
    if (!(copy instanceof HTMLElement)) return null
    copy.inert = true
    copy.ariaHidden = 'true'
    for (const el of [copy, ...copy.querySelectorAll('[id]')]) el.removeAttribute('id')
    document.body.append(copy)
    return copy
  })
  const since = performance.now()
  const looks = () => {
    if (isLeft() && performance.now() - since < WAITS) {
      requestAnimationFrame(looks)
      return
    }
    // She is drawn there from now on, and what was said here is said there: only the ground takes its time.
    goesOut(light, SAID)
    for (const words of ground?.querySelectorAll('.hb-lead-in, .vh-top') ?? []) goesOut(words, SAID)
    goesOut(ground, OUT)
  }
  requestAnimationFrame(looks)
}

/** Whatever comes next has her from where she is here; and as one is let in, that is the room. */
function useLeaves(page: RefObject<HTMLElement | null>, opens: boolean) {
  const lets = useRef(opens)
  useLayoutEffect(() => {
    lets.current = opens
  })
  useLayoutEffect(
    () => () => {
      const at = her()?.at()
      if (at) leftAt(at, 'face')
      if (lets.current && page.current && !calm()) staysOver(page.current)
    },
    [page],
  )
}

export default function Standing({ title, above, children, busy, light }: CenteredProps) {
  const [page, piece] = [useRef<HTMLElement>(null), useRef<HTMLElement>(null)]
  const { mood, setMood, slot } = useMood(page)
  const evening = useNight()
  const opens = Boolean(light?.formed)
  const works = busy === true && light?.waiting !== true
  useLeaves(page, opens)
  useStands(piece)
  // She attends to whoever writes, thinks while something goes, and gives as they are let in.
  useEffect(() => writes((at) => setMood({ mode: at ? 'listen' : 'rest', attention: at })), [setMood])
  useEffect(() => {
    if (!works) return undefined
    setMood({ mode: 'think', attention: null })
    return () => setMood({ mode: 'rest', attention: null })
  }, [works, setMood])
  useEffect(() => {
    if (opens) says('yes')
  }, [opens])
  return (
    <>
      <HerLight from={whereLeft} {...{ mood, slot, page }} />
      <Ground {...{ page, evening }}>
        <div className="hb wi-hb">
          <div className="hb-col" data-col="waits">
            <div className="wi-stands">
              <section ref={piece} className="hb-piece hb-lead" data-moves="lead" data-step="stands" aria-busy={busy}>
                <div className="hb-lead-in wi-own">
                  {above}
                  <h1 className="wi-title">{title}</h1>
                  {children}
                </div>
              </section>
              <span className="wi-at" aria-hidden />
            </div>
          </div>
        </div>
      </Ground>
    </>
  )
}

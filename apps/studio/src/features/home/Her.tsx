// Her light on Home: beside what comes first, and at what she is doing for the person while she is at it; as it is ready she is seen to be glad
// of it, and goes back. Pressed, one talks with her there. While one does, she is in the talk itself (next/home/talk), and not here.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Tip } from '@sophia/ui'
import { hasHer } from '../../app/one-take.ts'
import { does, leftAt } from '../../app/passage.ts'
import { SophiaLight, type SophiaLightHandle } from '../light/SophiaLight.tsx'
import { herFromFace } from '../personal/face/from-home.ts'
import type { Given } from './given.ts'
import type { Left } from './left.ts'
import type { Shape } from './moment.ts'

const parentOf = ({ offsetParent }: HTMLElement) => (offsetParent instanceof HTMLElement ? offsetParent : null)
/** Over the corner of it, and on the page all the same where that has little beside it. */
const AT: Readonly<Record<Shape, number>> = { wide: -16, half: -16, narrow: -9 }

/** Once it is ready she stays by it for as long as it takes to be seen, and goes back to what comes first. */
const STAYS = 3400
/** Where her light is: at what she makes, while she is at it and as it is ready; and beside what comes first. */
function useAtWork(is: Left['is'] | null): { works: boolean; ready: boolean } {
  const [was, setWas] = useState(is)
  const [ready, setReady] = useState(false)
  // It became so while one was here: whoever comes to it later finds it there.
  if (was !== is) {
    setWas(is)
    setReady(was === 'thinking' && is === 'answered')
  }
  useEffect(() => {
    if (!ready) return undefined
    const done = setTimeout(() => setReady(false), STAYS)
    return () => clearTimeout(done)
  }, [ready])
  return { works: is === 'thinking' || ready, ready }
}

const isSeen = (one: HTMLElement) => {
  const { top, bottom } = one.getBoundingClientRect()
  return bottom > 0 && top < window.innerHeight * 0.86
}
/** Her light, beside the piece that is looked at: it goes from one to the next. */
function useHer(board: RefObject<HTMLElement | null>, shape: Shape, when: unknown, at: string, talks: boolean) {
  const her = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const [el, light] = [board.current, her.current]
    if (!el || !light) return undefined
    // Where it will be, and not where it is on its way there.
    const go = () => {
      let [x, y] = [AT[shape], AT[shape]]
      const there = el.querySelector<HTMLElement>(at)
      // Where that isn't in sight she stays where she can be seen.
      const by = there && isSeen(there) ? there : el.querySelector<HTMLElement>('.hb-lead')
      for (let one = by; one && one !== el; one = parentOf(one)) [x, y] = [x + one.offsetLeft, y + one.offsetTop]
      light.style.translate = `${String(x)}px ${String(y)}px`
    }
    go()
    const sizes = new ResizeObserver(go)
    sizes.observe(el)
    return () => sizes.disconnect()
  }, [board, shape, when, at])
  // Come back to from the person's own space, or from a talk with her here, she comes from where she was there.
  useEffect(() => {
    if (her.current && !talks) herFromFace(her.current)
  }, [talks])
  // As Home goes she is where she was: whatever comes next has her from there.
  useLayoutEffect(() => {
    const light = her.current
    const is = () => {
      const { x, y, width } = light?.getBoundingClientRect() ?? { x: 0, y: 0, width: 0 }
      return width > 0 ? { x: x + width / 2, y: y + width / 2, size: width } : null
    }
    const has = hasHer(is)
    return () => {
      const last = is()
      if (last) leftAt(last)
      has()
    }
  }, [])
  return her
}

interface Props {
  board: RefObject<HTMLElement | null>
  shape: Shape
  busy: boolean
  coming: Given['coming']
  /** One talks with her here. */
  talks: boolean
  /** Where they left it with her, or what she is at. */
  left: Left['is'] | null
  /** Whatever may have moved what she is by. */
  when: string
  /** Pressed, one talks with her; and what she says of that until it was done once. */
  press: { label: string; hint: string | null; press: () => void }
}
export function Her({ board, shape, busy, coming, talks, left, when, press }: Props) {
  const { works, ready } = useAtWork(left)
  const her = useHer(board, shape, when, works ? '.hb-space' : '.hb-lead', talks)
  const light = useRef<SophiaLightHandle>(null)
  useEffect(() => {
    if (ready) light.current?.arrive()
  }, [ready])
  useEffect(() => does(busy ? 'think' : 'rest'), [busy])
  return (
    <div
      ref={her}
      className="hb-her vn-light"
      data-busy={coming ?? undefined}
      data-ready={ready || undefined}
      data-works={works || undefined}
      data-talks={talks || undefined}
    >
      <SophiaLight
        ref={light}
        mode={busy || left === 'thinking' ? 'think' : 'rest'}
        target={null}
        attention={null}
        working={false}
        onPaper
      />
      {!busy && !talks && (
        <button
          type="button"
          className={press.hint ? undefined : 'has-tip'}
          aria-label={press.label}
          onClick={press.press}
        >
          {press.hint ? (
            <span className="hb-invites">{press.hint}</span>
          ) : (
            <Tip label={press.label} side="bottom" align="start" />
          )}
        </button>
      )}
    </div>
  )
}

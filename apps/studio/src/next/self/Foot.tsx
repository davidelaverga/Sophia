// Where one talks and writes: the field is the personal space's own (PersonalComposer.tsx), and beside it, where there is a voice to talk
// with (director.ts), how to begin, what is heard, and how to end.
import { useEffect, useRef, type ReactNode, type Ref, type RefObject } from 'react'
import { directorNow } from './director.ts'
import { now } from './store.ts'

const BARS = 34
const EVERY = 30
/** What is heard, as it goes by: one's own voice, and hers. */
function Heard() {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current
    const pen = el?.getContext('2d')
    if (!el || !pen) return undefined
    const bars = Array.from({ length: BARS }, () => 0)
    const timer = window.setInterval(() => {
      const { muted, her } = now()
      bars.shift()
      bars.push(muted || !her ? 0 : (directorNow()?.loud() ?? 0))
      pen.clearRect(0, 0, el.width, el.height)
      pen.fillStyle = getComputedStyle(el).color
      for (const [i, bar] of bars.entries()) {
        const h = 5 + bar * 46
        pen.beginPath()
        pen.roundRect(i * 7, 30 - h / 2, 4, h, 2)
        pen.fill()
      }
    }, EVERY)
    return () => window.clearInterval(timer)
  }, [])
  return <canvas ref={canvas} width={BARS * 7} height={60} aria-hidden />
}

/** What stands beside the field takes its room from it. */
function useRoom(what: string) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const [el, foot] = [box.current, box.current?.parentElement]
    if (!el || !foot) return undefined
    const sizes = new ResizeObserver(() => foot.style.setProperty('--talk', `${String(el.offsetWidth)}px`))
    sizes.observe(el)
    return () => sizes.disconnect()
  }, [what])
  return box
}

/** In a talk one may write as well: the field says so in less, for it has less room. */
function useOrWrite(box: RefObject<HTMLElement | null>, talks: boolean) {
  useEffect(() => {
    const field = box.current?.parentElement?.querySelector('textarea')
    if (!talks || !field) return undefined
    const was = field.placeholder
    field.placeholder = 'Or write'
    return () => {
      field.placeholder = was
    }
  }, [box, talks])
}

/** One's own voice, as it is heard, and to stop that. */
const Hearing = ({ muted }: { muted: boolean }) => (
  <>
    <button type="button" data-muted={muted || undefined} onClick={() => directorNow()?.mutes(!muted)}>
      {muted ? 'Unmute me' : 'Mute me'}
    </button>
    <Heard />
  </>
)

interface Props {
  foot: Ref<HTMLDivElement>
  composer: ReactNode
  talks: boolean
  muted: boolean
  deaf: string | null
}
export function Foot({ foot, composer, talks, muted, deaf }: Props) {
  const director = directorNow()
  const box = useRoom(`${String(talks)} ${String(muted)} ${deaf ?? ''}`)
  useOrWrite(box, talks)
  return (
    <div ref={foot} className="self-foot" data-talks={talks || undefined} data-voice={director !== null || undefined}>
      {composer}
      {director && composer && (
        <div ref={box} className="self-talk">
          {talks ? (
            <>
              {deaf ? <span className="self-deaf">{deaf}</span> : <Hearing muted={muted} />}
              <button type="button" className="self-main" onClick={director.ends}>
                End talk
              </button>
            </>
          ) : (
            <button type="button" className="self-main" onClick={director.talks}>
              Talk
            </button>
          )}
        </div>
      )}
    </div>
  )
}

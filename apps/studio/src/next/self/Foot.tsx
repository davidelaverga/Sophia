// Where one talks and writes: the field is the personal space's own (PersonalComposer.tsx), and beside it, where there is a voice to talk
// with (director.ts), how to begin, what is heard, and how to end.
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Icon, Tip } from '@sophia/ui'
import { directorNow, type Director } from './director.ts'
import { now, type Self } from './store.ts'
import { wasCopied } from './use-told.ts'

const BARS = 34
const EVERY = 30
const isHers = () => now().her?.is === 'speak'
/** What is heard, as it goes by: one's own voice in one's own colour, and hers in hers. One's own is seen in the microphone too. */
function Heard({ mic }: { mic: RefObject<HTMLElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current
    const pen = el?.getContext('2d')
    if (!el || !pen) return undefined
    const bars = Array.from({ length: BARS }, () => 0)
    const timer = window.setInterval(() => {
      const { muted, deaf, her } = now()
      const hers = isHers()
      const loud = her && (hers || (!muted && !deaf)) ? (directorNow()?.loud() ?? 0) : 0
      el.dataset['who'] = hers ? 'sophia' : 'you'
      mic.current?.style.setProperty('--loud', hers ? '0' : loud.toFixed(2))
      bars.shift()
      bars.push(loud)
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
  }, [mic])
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

/** What the field asks for, where that isn't what it always does; until something is written in it. */
function useAsks(box: RefObject<HTMLElement | null>, asks: string | null, there: boolean) {
  useEffect(() => {
    const field = box.current?.querySelector('textarea')
    if (asks === null || !field) return undefined
    const was = field.placeholder
    field.placeholder = asks
    return () => {
      field.placeholder = was
    }
  }, [box, asks, there])
}

type Mine = Pick<Self, 'muted' | 'deaf'>
const MIC = {
  on: { name: 'Mute me', icon: 'mic' },
  muted: { name: 'Unmute me', icon: 'micOff' },
  gone: { name: 'Your microphone is disconnected', icon: 'micOff' },
  waits: { name: 'Paused', icon: 'mic' },
} as const
/** One's own microphone, as it is; and what is heard. */
export function Hearing({ muted, deaf }: Mine) {
  const mic = useRef<HTMLButtonElement>(null)
  const is = deaf ?? (muted ? 'muted' : 'on')
  const { name, icon } = MIC[is]
  return (
    <>
      <button
        ref={mic}
        type="button"
        className="self-mic has-tip"
        data-is={is}
        disabled={deaf !== null}
        aria-label={is === 'muted' ? undefined : name}
        onClick={() => directorNow()?.mutes(!muted)}
      >
        <i aria-hidden />
        <Icon name={icon} />
        {is === 'muted' ? name : <Tip label={name} side="top" align="start" />}
      </button>
      {(is === 'on' || is === 'waits') && <Heard mic={mic} />}
    </>
  )
}

/** A picture is brought from here too: let go anywhere on the page it is the same. */
function Bring() {
  const file = useRef<HTMLInputElement>(null)
  const takes = () => {
    const picture = file.current?.files?.[0]
    if (picture) directorNow()?.brings?.(picture, null)
    if (file.current) file.current.value = ''
  }
  return (
    <>
      <button
        type="button"
        className="self-bring has-tip"
        aria-label="Bring a picture"
        onClick={() => file.current?.click()}
      >
        <Icon name="plus" />
        <Tip label="Bring a picture" side="top" align="end" />
      </button>
      <input ref={file} type="file" accept="image/*" hidden onChange={takes} />
    </>
  )
}

/** The browser is a press away, where one was in it (things/browser.ts): it comes out of here, and goes back here. */
function Browse({ browses }: { browses: () => void }) {
  return (
    <button type="button" className="self-bring self-browse has-tip" aria-label="Open the browser" onClick={browses}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <circle cx="12" cy="12" r="8.2" />
        <path d="M3.8 12h16.4M12 3.8c2.6 2.3 3.8 5 3.8 8.2s-1.2 5.9-3.8 8.2c-2.6-2.3-3.8-5-3.8-8.2S9.4 6.1 12 3.8Z" />
      </svg>
      <Tip label="Open the browser" side="top" align="end" />
    </button>
  )
}

const Ways = ({ browses, brings }: Pick<Director, 'browses' | 'brings'>) => (
  <>
    {browses && <Browse browses={browses} />}
    {brings && <Bring />}
  </>
)

interface Props extends Mine {
  foot: RefObject<HTMLDivElement | null>
  composer: ReactNode
  talks: boolean
}
export function Foot({ foot, composer, talks, muted, deaf }: Props) {
  const director = directorNow()
  const box = useRoom(`${String(talks)} ${String(muted)} ${deaf ?? ''}`)
  const all = useRef<HTMLDivElement | null>(null)
  // One was signed out with something written, and took it along.
  const [paste] = useState(wasCopied)
  // In a talk one may write as well: the field says so in less, for it has less room.
  useAsks(all, talks ? 'Or write' : paste ? 'Paste your words here' : null, composer !== null)
  const both = useCallback(
    (el: HTMLDivElement | null) => {
      all.current = el
      foot.current = el
    },
    [foot],
  )
  return (
    <div ref={both} className="self-foot" data-talks={talks || undefined} data-voice={director !== null || undefined}>
      {composer}
      {director && composer && (
        <div ref={box} className="self-talk">
          {talks ? (
            <>
              <Hearing {...{ muted, deaf }} />
              <button type="button" className="self-main" onClick={director.ends}>
                Hang up
              </button>
            </>
          ) : (
            <button type="button" className="self-main" onClick={director.talks}>
              Talk
            </button>
          )}
        </div>
      )}
      {director && composer && <Ways {...director} />}
    </div>
  )
}

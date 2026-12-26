// The person's own space, on their Home: where they left it with Sophia, and what they kept. Only they see it, and it says so.
// It is their space's own read (useSpaceGlance), so it goes when that does; while it can't be read, the way there is still here.
import { useLayoutEffect, useRef } from 'react'
import type { SpaceRead } from '../../api/personal.ts'
import { Mark } from '../../app/Mark.tsx'
import { useMaking, type Picture } from '../personal/face/making.ts'
import { leftIn } from './left.ts'

/** What she made, as it is, as wide as the piece: it comes up out of it once it is ready. */
function Made({ picture }: { picture: () => Picture | null }) {
  const box = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = box.current
    const made = picture()
    if (!el || !made) return undefined
    const sheet = document.createElement('span')
    sheet.append(made.el)
    sheet.style.width = `${String(made.wide)}px`
    el.append(sheet)
    const piece = el.closest<HTMLElement>('.hb-piece')
    const [up, low] = made.hue ?? []
    if (up && low)
      for (const [name, hue] of [
        ['--made-up', up],
        ['--made-low', low],
      ] as const)
        piece?.style.setProperty(name, hue)
    const fits = () => (sheet.style.scale = String(el.clientWidth / made.wide))
    fits()
    const sizes = new ResizeObserver(fits)
    sizes.observe(el)
    return () => {
      sizes.disconnect()
      sheet.remove()
      for (const name of ['--made-up', '--made-low']) piece?.style.removeProperty(name)
    }
  }, [picture])
  return <span ref={box} className="hb-made" aria-hidden />
}

interface SpaceProps {
  space: SpaceRead | undefined
  account: string
  /** Said aloud since, and not written. */
  said: string | null
  onPersonal: () => void
}
export function Space({ space, account, said, onPersonal }: SpaceProps) {
  const making = useMaking()
  const left = leftIn(space, making, account, said)
  if (!left) return null
  return (
    <button
      type="button"
      className="hb-piece hb-space"
      data-moves="space"
      data-about=""
      data-is={left.is}
      data-made={making?.is}
      onClick={onPersonal}
    >
      <Mark size={26} />
      <span className="hb-only">{left.says ?? 'Your conversation with Sophia'}</span>
      <span className="hb-said">{making || left.is === 'answered' ? left.words : `“${left.words.trim()}”`}</span>
      {making?.is === 'ready' && making.picture && <Made picture={making.picture} />}
    </button>
  )
}

export function Notes({ space, onNotes }: { space: SpaceRead | undefined; onNotes: () => void }) {
  const notes = space?.notes ?? []
  if (notes.length === 0) return null
  return (
    <button type="button" className="hb-piece hb-notes" data-moves="notes" onClick={onNotes}>
      <strong>Your notes</strong>
      {notes.slice(0, 3).map(({ id, text }, i) => (
        <span key={id} data-about="" data-item={`note:${String(i)}`}>
          {text}
        </span>
      ))}
    </button>
  )
}

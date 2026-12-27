// What was kept goes to where the project keeps it (docs/plans/made-on-the-board.md): a copy of it leaves the board for «Knowledge» in the bar,
// and that answers as it comes in. It goes once, as it is kept, and only where it is seen to.
import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { boardBox } from '../set/look.ts'
import type { Rect } from './laid.ts'

const FLIES = 1050
const LANDS = 700
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const linked = () => document.querySelector<HTMLElement>('.view-nav a[href*="/knowledge"]')

interface Props {
  kept: string | null
  picture: string | null
  /** Where on the board that is seen, as a part of it. */
  from: Rect
}

/** Across it goes evenly and up it is quick at first: it is thrown, not pulled. */
function throwTo(link: HTMLElement, el: HTMLElement, own: HTMLElement) {
  const [to, from] = [link.getBoundingClientRect(), el.getBoundingClientRect()]
  const [x, y] = [to.x + to.width / 2 - from.x - from.width / 2, to.y + to.height / 2 - from.y - from.height / 2]
  const across = el.animate(
    { transform: ['none', `translateX(${String(x)}px)`] },
    { duration: FLIES, easing: 'ease-in' },
  )
  const up = own.animate(
    [
      { transform: 'none', opacity: 1 },
      { transform: 'translateY(-10px) scale(1.03)', opacity: 1, offset: 0.16 },
      { opacity: 1, offset: 0.88 },
      { transform: `translateY(${String(y)}px) scale(${String(to.width / from.width)})`, opacity: 0 },
    ],
    { duration: FLIES, easing: 'cubic-bezier(0.3, 0.1, 0.35, 1)' },
  )
  return { across, up }
}

export function GoesToKnowledge({ kept, picture, from }: Props) {
  const [was, setWas] = useState(kept)
  const [goes, setGoes] = useState(false)
  if (was !== kept) {
    setWas(kept)
    setGoes(kept !== null && picture !== null && !calm())
  }
  const out = useRef<HTMLDivElement>(null)
  const copy = useRef<HTMLImageElement>(null)
  const { x, y, w, h } = from
  useLayoutEffect(() => {
    const [link, el, own, box] = [linked(), out.current, copy.current, boardBox({ x, y, w, h })]
    if (!goes || !link || !el || !own || !box) return undefined
    // It leaves from where the sheet is seen now: the eye may still be on its way.
    Object.assign(el.style, {
      left: `${String(box.x)}px`,
      top: `${String(box.y)}px`,
      width: `${String(box.width)}px`,
      height: `${String(box.height)}px`,
    })
    const { across, up } = throwTo(link, el, own)
    let rests: ReturnType<typeof setTimeout> | undefined
    up.onfinish = () => {
      setGoes(false)
      link.setAttribute('data-lands', '')
      rests = setTimeout(() => link.removeAttribute('data-lands'), LANDS)
    }
    return () => {
      across.cancel()
      up.cancel()
      if (rests === undefined) link.removeAttribute('data-lands')
    }
  }, [goes, x, y, w, h])
  if (!goes || picture === null) return null
  // Over the bar too: it goes in at the word itself.
  return createPortal(
    <div ref={out} className="made-goes" aria-hidden>
      <img ref={copy} src={picture} alt="" />
    </div>,
    document.body,
  )
}

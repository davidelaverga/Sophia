// What was kept goes to where the project keeps it (docs/plans/made-on-the-board.md): a copy of it leaves the board for «Knowledge» in the bar,
// and that answers as it comes in. It goes once, as it is kept, and only where it is seen to.
import { useLayoutEffect, useRef, useState } from 'react'
import type { Size } from '../set/ink.ts'
import { useOnBoard } from '../set/look.ts'
import { sheetPart } from './make-ink.ts'

const FLIES = 1050
const LANDS = 700
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const linked = () => document.querySelector<HTMLElement>('.view-nav a[href*="/knowledge"]')

interface Props {
  kept: string | null
  picture: string | null
  size: Size
}

export function GoesToKnowledge({ kept, picture, size }: Props) {
  const corners = useOnBoard(sheetPart(size))
  const [was, setWas] = useState(kept)
  const [goes, setGoes] = useState(false)
  if (was !== kept) {
    setWas(kept)
    setGoes(kept !== null && !calm())
  }
  const out = useRef<HTMLDivElement>(null)
  const copy = useRef<HTMLImageElement>(null)
  const [a, , c] = corners ?? []
  const has = goes && picture !== null && a !== undefined && c !== undefined
  useLayoutEffect(() => {
    const [link, el, own] = [linked(), out.current, copy.current]
    if (!has || !link || !el || !own) return undefined
    const [to, from] = [link.getBoundingClientRect(), el.getBoundingClientRect()]
    const [x, y] = [to.x + to.width / 2 - from.x - from.width / 2, to.y + to.height / 2 - from.y - from.height / 2]
    // Across it goes evenly and up it is quick at first: it is thrown, not pulled.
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
  }, [has])
  if (!has) return null
  const place = { left: a.x, top: a.y, width: c.x - a.x, height: c.y - a.y }
  return (
    <div ref={out} className="made-goes" style={place} aria-hidden>
      <img ref={copy} src={picture} alt="" />
    </div>
  )
}

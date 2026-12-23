// How large the page of the piece that is open is (page.ts): as tall as what is written on it, which only the page knows,
// so it is measured before it is seen and again whenever it says something else.
import { useCallback, useLayoutEffect, useMemo, useState, type RefObject } from 'react'
import { pageOf, pageRoom, type Page, type Paged } from './page.ts'

export interface Pages {
  /** The page of this piece. */
  of: (piece: Paged) => Page
  /** The most of the window one takes: past that what is written on it scrolls. */
  most: number
  /** What is written on it is this tall. */
  sized: (key: string, tall: number) => void
}

export function usePages(free: { w: number; h: number; wide?: number | undefined }): Pages {
  const { w, h, wide } = free
  const room = useMemo(() => pageRoom({ w, h, wide }), [w, h, wide])
  const [last, setLast] = useState<{ key: string; tall: number } | null>(null)
  const sized = useCallback(
    (key: string, tall: number) => setLast((was) => (was?.key === key && was.tall === tall ? was : { key, tall })),
    [],
  )
  return useMemo(
    () => ({ of: (piece) => pageOf(piece, room, last?.key === piece.key ? last.tall : null), most: room.most, sized }),
    [room, last, sized],
  )
}

/** Tells how tall this is, from before it is first seen on. */
export function useTall(el: RefObject<HTMLElement | null>, key: string | null, sized: Pages['sized']) {
  useLayoutEffect(() => {
    const page = el.current
    if (!page || key === null) return undefined
    const tell = () => sized(key, page.offsetHeight)
    tell()
    const watch = new ResizeObserver(tell)
    watch.observe(page)
    return () => watch.disconnect()
  }, [el, key, sized])
}

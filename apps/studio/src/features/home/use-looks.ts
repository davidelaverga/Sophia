// The line of a piece that Sophia is at as she speaks of it is lit there, for as long as she is (HomeBoard.tsx), and is brought to where it is seen. It is
// marked on the page itself, as what is spoken of is (use-about.ts).
import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { calm, stands, whereItWillBe } from './moves.ts'

const BY_WORDS = 'act:'
/** By what it is called, or a button of what comes first by its own words. */
function itemOf(board: HTMLElement, item: string): HTMLElement | undefined {
  const byWords = item.startsWith(BY_WORDS)
  const all = [...board.querySelectorAll<HTMLElement>(byWords ? '.hb-lead button' : '[data-item]')]
  return all.find((one) =>
    byWords ? one.textContent.trim() === item.slice(BY_WORDS.length) : one.dataset.item === item,
  )
}
/** Under the bar of the page, and over what is at its foot. */
const HEAD = 76
const ROOM = 24
/** Of a whole piece this much is enough: the page doesn't go for the rest of it until she is there. */
const BEGINS = 160
/** How far the page goes for all of it to be seen, or its beginning where it is longer than that: by where it will be, and not on its way there. */
function away(one: HTMLElement, board: HTMLElement, needs: number): number {
  const { y, h } = whereItWillBe(board, () => stands(one, board))
  const larger = board.currentCSSZoom
  const top = board.getBoundingClientRect().top + (y - h / 2) * larger
  const foot = Number.parseFloat(getComputedStyle(board).getPropertyValue('--ht-foot')) || 0
  const [over, under] = [top - HEAD, top + Math.min(h, needs) * larger - (window.innerHeight - foot - ROOM)]
  return over < 0 ? over : Math.max(0, Math.min(over, under))
}
const rolls = (to: number) => window.scrollTo({ top: to, behavior: calm() ? 'auto' : 'smooth' })

/** The page goes to what is looked at; and with nothing any more, back to where one was, unless one went elsewhere since. */
function useSight() {
  const went = useRef<{ from: number; to: number } | null>(null)
  const sees = useCallback((one: HTMLElement, board: HTMLElement, needs = Infinity) => {
    const by = away(one, board, needs)
    if (Math.abs(by) < 1) return
    const to = window.scrollY + by
    went.current = { from: went.current?.from ?? window.scrollY, to }
    rolls(to)
  }, [])
  const back = useCallback(() => {
    if (went.current && Math.abs(window.scrollY - went.current.to) < 4) rolls(went.current.from)
    went.current = null
  }, [])
  return { sees, back }
}

type Looks = { piece: string; item: string | null } | null
export function useLooks(board: RefObject<HTMLElement | null>, looks: Looks): void {
  const [piece, item] = [looks?.piece ?? null, looks?.item ?? null]
  const { sees, back } = useSight()
  useEffect(() => {
    const el = board.current
    const first = el?.querySelector<HTMLElement>('[data-front] > [data-moves], .hb-lead')
    if (piece === null) back()
    else if (el && first) sees(first, el, BEGINS)
  }, [board, piece, sees, back])
  useEffect(() => {
    const el = board.current
    const is = el && item !== null ? itemOf(el, item) : undefined
    if (!el || !is) return undefined
    is.setAttribute('data-spoken', '')
    sees(is, el)
    return () => is.removeAttribute('data-spoken')
  }, [board, item, sees])
}

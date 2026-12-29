// The person's own figure is with what happens on their Home (docs/plans/figure-at-home.md): it looks at what comes, at what they write and at what Sophia
// speaks of; and does what they do: it greets as they arrive, nods once their answer is saved, and claps for what they finished.
import { useEffect, useRef, type RefObject } from 'react'
import { onGoing } from '../../api/going.ts'
import { herIs } from '../../app/one-take.ts'
import { doesIt, looksTo, middleOf } from '../figure/attending.ts'
import { herNow, onHer } from '../light/her/now.ts'
import { useFinished } from './finished.ts'
import type { Waits } from './given.ts'
import type { HomeBoardProps } from './HomeBoard.tsx'

/** Greeted once each time the app is opened, a moment after the page is there to be seen; and not again at each way back to it. */
const GREETS = 700
let greeted = false

/** Where one writes to Sophia. */
const FIELD = 'c-input'
const LIVE = '.hb-live'
/** What Sophia speaks of is looked at for as long as she does. */
const SPOKEN = 60_000

/** What they pressed is looked at; and it says yes with them once it is saved. Lost, it goes on looking at what is said of it. */
function usePresses(board: RefObject<HTMLElement | null>) {
  useEffect(
    () =>
      onGoing(({ by, asked, is }) => {
        const piece = by && board.current?.contains(by) ? by : null
        if (piece && is === 'works') looksTo(piece)
        if (!asked) return
        if (is === 'done' && piece) doesIt('nod')
        else if ((is === 'lost' || is === 'refused') && piece) {
          looksTo(piece, 3200)
          doesIt('asks', 160)
        }
      }),
    [board],
  )
}

/** She is looked at as something of hers went well, and asked with the head where she went. */
function useHers() {
  useEffect(() => {
    let was = herNow()
    return onHer(() => {
      const now = herNow()
      if (now.back > was.back) looksTo(herIs, 2200)
      if (now.near === 'far' && was.near !== 'far') {
        looksTo(herIs, 2800)
        doesIt('asks', 300)
      }
      was = now
    })
  }, [])
}

/** One task less: it claps; and jumps at the last of them. */
function useFinishes(left: number) {
  const done = useFinished().filter(({ stands }) => stands !== 'unsure' && stands !== 'refused').length
  const was = useRef(done)
  const rest = useRef(left)
  rest.current = left
  useEffect(() => {
    if (done > was.current) doesIt(rest.current <= done ? 'leap' : 'clap')
    was.current = done
  }, [done])
}

/** What came while they were here. */
function useComes(board: RefObject<HTMLElement | null>, order: readonly Waits[], lead: Waits | undefined) {
  const had = useRef<ReadonlySet<string> | null>(null)
  useEffect(() => {
    const before = had.current
    had.current = new Set(order.map(({ id }) => id))
    const came = before && before.size > 0 ? order.find(({ id }) => !before.has(id)) : undefined
    const el = came && board.current?.querySelector<HTMLElement>(`[data-moves="${CSS.escape(came.id)}"]`)
    if (!el) return
    looksTo(el, 2600)
    // One is about to meet: it is pointed at.
    if (came === lead && came.meets) doesIt('points', 260)
  }, [order, lead, board])
}

/** What they write, and then her, whose it is by then; and what she speaks of. */
function useWords(board: RefObject<HTMLElement | null>, typed: string, looks: HomeBoardProps['looks']) {
  const wrote = useRef(false)
  useEffect(() => {
    const field = document.getElementById(FIELD)
    if (typed !== '' && field) looksTo(field, 1400)
    else if (wrote.current) looksTo(herIs, 2600)
    wrote.current = typed !== ''
  }, [typed])
  useEffect(() => {
    if (!looks) return undefined
    const { item, piece } = looks
    const at = item === null ? `[data-moves="${piece}"]` : `[data-item="${CSS.escape(item)}"], [data-spoken]`
    looksTo(() => middleOf(board.current?.querySelector<HTMLElement>(at)), SPOKEN)
    return () => looksTo(() => null, 0)
  }, [looks, board])
}

/** Those who are meeting are waved to by whoever is about to join them. */
function useWaves(board: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = board.current
    if (!el) return undefined
    let on: Element | null = null
    const over = ({ target }: Event) => {
      const by = target instanceof Element ? target.closest<HTMLElement>(LIVE) : null
      if (by && by !== on) {
        looksTo(by, 2000)
        doesIt('hello', 120)
      }
      on = by
    }
    el.addEventListener('pointerover', over)
    return () => el.removeEventListener('pointerover', over)
  }, [board])
}

function useGreets() {
  useEffect(() => {
    if (greeted) return undefined
    const hello = setTimeout(() => {
      greeted = true
      doesIt('hello')
    }, GREETS)
    return () => clearTimeout(hello)
  }, [])
}

interface On extends Pick<HomeBoardProps, 'typed' | 'looks'> {
  order: readonly Waits[]
  lead: Waits | undefined
  /** How many tasks there are for them. */
  left: number
}
export function useAttends(board: RefObject<HTMLElement | null>, { typed, looks, order, lead, left }: On): void {
  useGreets()
  usePresses(board)
  useHers()
  useFinishes(left)
  useComes(board, order, lead)
  useWords(board, typed, looks)
  useWaves(board)
}

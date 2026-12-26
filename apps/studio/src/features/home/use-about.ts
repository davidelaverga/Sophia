// What belongs together on Home is seen together (docs/plans/home-board.md): with a project, a meeting or a task under
// the pointer or with the focus, all there is of that project comes forward and the rest steps back; and so it does with
// whatever something is about as it is written to Sophia. It is marked on the page itself, by its project and its own words: nothing is asked of anyone, and nothing of what is written leaves.
import { useEffect, type RefObject } from 'react'
import type { ProjectSummary } from '@sophia/contracts'
import { aboutIt } from '../../app/about.ts'

const PIECES = '[data-about]'
/** Where one points to ask what there is of a project; over what waits one is reading it. */
const ASKS = ':is(.hb-projects, .hb-today) [data-about], .hb-live'
/** Passing over one on the way to another says nothing. */
const RESTS = 160

const piecesOf = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>(PIECES)]
const nameOf = (one: HTMLElement) => one.dataset.about ?? ''

function mark(el: HTMLElement, all: readonly HTMLElement[], on: readonly HTMLElement[]): void {
  const set = new Set(on)
  for (const one of all) one.toggleAttribute('data-on', set.has(one))
  el.toggleAttribute('data-gathers', set.size > 0)
}

/** By what is written. */
function useWritten(
  board: RefObject<HTMLElement | null>,
  topics: readonly string[],
  projects: readonly ProjectSummary[],
) {
  useEffect(() => {
    const el = board.current
    if (!el || topics.length === 0) return undefined
    const named = new Set(projects.filter((p) => aboutIt(topics, p.title) > 0).map((p) => p.projectId))
    const all = piecesOf(el)
    const found = all.filter((one) => named.has(nameOf(one)) || aboutIt(topics, one.textContent) > 0)
    mark(el, all, found)
    return () => mark(el, piecesOf(el), [])
  })
}

/** By what is pointed at. */
function usePointed(board: RefObject<HTMLElement | null>, off: boolean) {
  useEffect(() => {
    const el = board.current
    if (!el || off) return undefined
    let [timer, is] = [0, '']
    const go = (of: string) => {
      if (of === is) return
      is = of
      window.clearTimeout(timer)
      timer = window.setTimeout(
        () => {
          const all = piecesOf(el)
          const on = of === '' ? [] : all.filter((one) => nameOf(one) === of)
          // By itself it has nothing to come forward with.
          mark(el, all, on.length > 1 ? on : [])
        },
        of === '' ? 0 : RESTS,
      )
    }
    const over = ({ target }: Event) => {
      const one = target instanceof Element ? target.closest<HTMLElement>(ASKS) : null
      go(one ? nameOf(one) : '')
    }
    const pointer = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') over(e)
    }
    const away = () => go('')
    el.addEventListener('pointerover', pointer)
    el.addEventListener('focusin', over)
    el.addEventListener('pointerleave', away)
    el.addEventListener('focusout', away)
    return () => {
      window.clearTimeout(timer)
      el.removeEventListener('pointerover', pointer)
      el.removeEventListener('focusin', over)
      el.removeEventListener('pointerleave', away)
      el.removeEventListener('focusout', away)
      mark(el, piecesOf(el), [])
    }
  }, [board, off])
}

export function useAbout(
  board: RefObject<HTMLElement | null>,
  topics: readonly string[],
  projects: readonly ProjectSummary[],
): void {
  usePointed(board, topics.length > 0)
  useWritten(board, topics, projects)
}

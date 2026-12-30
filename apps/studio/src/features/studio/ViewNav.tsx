// Project views as real links: they can be opened in a new tab, and a plain click navigates in place.
// A thin line slides under the current view. On a narrow screen the row scrolls: the current view stays in
// sight, and an edge fades only where more views hide. What waits on you is counted beside the view where it is
// answered (needs-you-in-project.md).
import { useEffect, type RefObject } from 'react'
import { useSlidingThumb } from '@sophia/ui'
import { routePath, viewsShown, type View } from '../../app/route.ts'
import { ATTENTION } from '../../app/attention.ts'
import { CONVERSATIONS, VISION } from '../../app/vision.ts'
import { waitingOnYou } from '../work/goals-glance.ts'

export const VIEW_LABEL: Record<View, string> = {
  studio: 'Studio',
  map: 'Map',
  conversations: 'Conversations',
  goals: 'Goals',
  work: 'Tasks',
  knowledge: 'Knowledge',
  updates: 'Updates',
  resources: 'Resources',
}

/**
 * Only the served views (app/route.ts): saved conversations where the build turns them on, Updates under the attention
 * flag, the rest under the vision flag.
 */
const SHOWN = viewsShown(VISION, CONVERSATIONS, ATTENTION)

interface Props {
  projectId: string
  view: View
  onShow: (view: View) => void
  /** What waits on this person, by the view where it is answered: the numbers the tab's title sums. */
  waiting?: Partial<Record<View, number>>
}

/** The share of the row an end's fade covers (theme.css: the mask's 18 % and 82 %). */
const FADE = 0.18

/**
 * A row that scrolls keeps its current item in sight and clear of the fades, and marks the ends that hide more items
 * (data-more-start, data-more-end) for the CSS fade. Both run again when the row or the current item changes size, as
 * when the font arrives after the first layout. A view with a count (`counted`, their names) is brought clear of the
 * fades too where both fit: a row on Tasks still shows what waits on Resources.
 */
function useScrollRow(ref: RefObject<HTMLElement | null>, current: string, counted: string) {
  useEffect(() => {
    const row = ref.current
    if (!row) return undefined
    // An end hides more only when its outermost item is cut, not when a few pixels of padding are left to scroll.
    const mark = () => {
      const box = row.getBoundingClientRect()
      const first = row.firstElementChild?.getBoundingClientRect()
      const last = row.lastElementChild?.getBoundingClientRect()
      row.toggleAttribute('data-more-start', first !== undefined && first.left < box.left - 1)
      row.toggleAttribute('data-more-end', last !== undefined && last.right > box.right + 1)
    }
    const item = row.querySelector('[aria-current="page"]')
    // Into sight, and out of a fade: an end that hides more fades 18 % of the row, where the current view must not stand
    // (Codex on #233: Updates at 1024, in sight but under the fade before Resources), nor a link the keyboard reached.
    const clear = (el: Element) => {
      const box = row.getBoundingClientRect()
      const r = el.getBoundingClientRect()
      const fade = box.width * FADE
      const moreEnd = row.scrollLeft + row.clientWidth < row.scrollWidth - 1
      const overEnd = r.right - (box.right - fade)
      const overStart = box.left + fade - r.left
      if (moreEnd && overEnd > 0) row.scrollLeft += overEnd
      else if (row.scrollLeft > 0 && overStart > 0) row.scrollLeft -= overStart
    }
    // A count first, then the current view: where both can't stand clear, the current one does (Luis 2026-11-16, #233
    // wins), and the count may sit under a fade, still counted in the tab's title.
    const count = row.querySelector('a:has(.view-count):not([aria-current="page"])')
    const settle = () => {
      if (count) clear(count)
      if (item) clear(item)
      mark()
    }
    // Only a focus the keyboard brought: a mouse press focuses its link too, and scrolling then would move the link from
    // under the pointer between press and release, so the click would miss it (Codex on #233).
    const onFocus = (e: FocusEvent) => {
      if (e.target instanceof Element && e.target.matches(':focus-visible')) clear(e.target)
    }
    row.addEventListener('scroll', mark, { passive: true })
    row.addEventListener('focusin', onFocus)
    // It is told of both as soon as they have a size, before they are seen: asked for here, all of the page would be worked out for it.
    const observer = new ResizeObserver(settle)
    observer.observe(row)
    if (item) observer.observe(item)
    return () => {
      row.removeEventListener('scroll', mark)
      row.removeEventListener('focusin', onFocus)
      observer.disconnect()
    }
  }, [ref, current, counted])
}

/** A row of names with the one that is open marked, whose mark goes from one to the next. `counted`: those with a number. */
export function useNamesRow(current: string, counted: readonly string[]): RefObject<HTMLElement | null> {
  const row = useSlidingThumb<HTMLElement>(current)
  useScrollRow(row, current, counted.join(' '))
  return row
}

/** A view's name, and what waits there on this person: «Tasks, 1 waiting on you». */
const nameOf = (v: View, n: number) => (n > 0 ? `${VIEW_LABEL[v]}, ${waitingOnYou(n)}` : undefined)

export function ViewNav({ projectId, view, onShow, waiting = {} }: Props) {
  const row = useNamesRow(
    view,
    SHOWN.filter((v) => (waiting[v] ?? 0) > 0),
  )
  const follow = (event: React.MouseEvent, next: View) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onShow(next)
  }
  return (
    <nav ref={row} className="view-nav" aria-label="Project views">
      {SHOWN.map((v) => {
        const n = waiting[v] ?? 0
        return (
          <a
            key={v}
            href={routePath({ projectId, view: v })}
            data-thumb={v}
            aria-current={v === view ? 'page' : undefined}
            aria-label={nameOf(v, n)}
            onClick={(e) => follow(e, v)}
          >
            {VIEW_LABEL[v]}
            {n > 0 && <span className="view-count">{n}</span>}
          </a>
        )
      })}
    </nav>
  )
}

// A hint that appears on hover and keyboard focus: what a control does, and its key. It is decorative for
// assistive technology: the control carries its own name (aria-label), so nothing is announced twice.
// The control needs the `has-tip` class. Controls at an edge align the tip to their end (at a left edge, their
// start), so it never reaches past the edge (and never widens a scrolling panel).
// Nor is anything seen twice: where the control says the same in words, the tip is only its key, or isn't there.
import { useEffect, useRef } from 'react'
import { isSaid } from './tip-says.ts'

interface Props {
  label: string
  keys?: string | undefined
  side?: 'top' | 'bottom'
  align?: 'center' | 'end' | 'start'
  /** For a control whose description the tip is (`aria-describedby`): read by reference, though hidden from the tree. */
  id?: string | undefined
}

/** What is read on the control just now: in a narrow page it may be its icon alone. */
function wordsOn(control: Element): string {
  const walk = document.createTreeWalker(control, NodeFilter.SHOW_TEXT)
  const all: string[] = []
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const el = node.parentElement
    if (el && !el.closest('.tip, .sr-only') && el.checkVisibility() && el.getBoundingClientRect().width > 2)
      all.push(node.nodeValue ?? '')
  }
  return all.join(' ')
}

export function Tip({ label, keys, side = 'top', align = 'center', id }: Props) {
  const tip = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = tip.current
    const control = el?.parentElement
    if (!control) return undefined
    // Asked as it is about to be seen, and not before: how much of the control is there goes with the page.
    const look = () => el.toggleAttribute('data-said', isSaid(label, wordsOn(control)))
    control.addEventListener('pointerenter', look)
    control.addEventListener('focusin', look)
    return () => {
      control.removeEventListener('pointerenter', look)
      control.removeEventListener('focusin', look)
    }
  }, [label])
  return (
    <span ref={tip} id={id} className="tip" data-side={side} data-align={align} aria-hidden>
      <span>{label}</span>
      {keys && <kbd>{keys}</kbd>}
    </span>
  )
}

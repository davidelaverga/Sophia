// Something she made, on the stage: it draws itself (types.ts), and here it is hung there, with its name where it is put away. A press
// opens it; it is taken by hand too (carry.ts).
import { useLayoutEffect, useRef, type RefObject } from 'react'
import { answers, busy, opens, turnsTo } from './acts.ts'
import { carries } from './carry.ts'
import type { Stage } from './stage.ts'
import { isSample } from './samples.ts'
import type { Look } from './taste.ts'
import { now, set } from './store.ts'
import type { Rests, Thing } from './types.ts'

/** Put away, that it isn't as it was asked is by its name. */
export const RESTS: Readonly<Record<Rests, string>> = {
  unfinished: 'Unfinished',
  later: 'Being finished',
  unsaved: 'Not saved',
}

interface Props {
  thing: Thing
  stage: RefObject<Stage | null>
  /** Everything has its place again. */
  lays: () => void
  /** On what paper it is: its name is on that too. */
  on: Look | null
}

function hangs(
  thing: Thing,
  tab: HTMLElement,
  { stage, lays }: Pick<Props, 'stage' | 'lays'>,
  signal: AbortSignal,
): void {
  const { id, el } = thing
  const rises = (on: boolean) => () => {
    const up = on ? id : null
    if (now().open !== id && now().up !== up) set({ up })
  }
  const press = (e: PointerEvent) => {
    // One of the ways something is shown: pressed, it is chosen, as by its button.
    const choice = now().choices[now().picks.indexOf(id)]
    if (choice) return answers(choice)
    if (now().open === id || !stage.current || isSample(id)) return
    if (now().also === id) return turnsTo(id)
    if (!now().reads) carries(e, { id, stage: stage.current, el, tab, lays })
    else if (!busy()) opens(id, true)
  }
  for (const one of [tab, el]) {
    // Of the ways something is shown, only a hand that moves is over one: it comes under the hand by itself.
    one.addEventListener(isSample(id) ? 'pointermove' : 'pointerenter', rises(true), { signal })
    one.addEventListener('pointerleave', rises(false), { signal })
    one.addEventListener('pointerdown', press, { signal })
  }
  // Put away it is one press: what is in it isn't pressed until it is open.
  const holds = (e: Event) => {
    if (now().open !== id && now().also !== id && !now().reads) e.stopPropagation()
  }
  el.addEventListener('click', holds, { capture: true, signal })
}

export function Paper({ thing, stage, lays, on }: Props) {
  const tab = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const [name, own] = [tab.current, new AbortController()]
    name?.closest('.self')?.querySelector('.self-things')?.append(thing.el)
    if (name) hangs(thing, name, { stage, lays }, own.signal)
    return () => {
      own.abort()
      thing.el.remove()
    }
  }, [thing, stage, lays])
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') opens(thing.id, true)
  }
  return (
    <button
      ref={tab}
      type="button"
      className="self-tab"
      data-of={thing.id}
      data-paper={on?.paper}
      hidden={isSample(thing.id)}
      onKeyDown={key}
    >
      {thing.name}
      {thing.rests && <small data-rests={thing.rests}>{RESTS[thing.rests]}</small>}
      {!thing.rests && thing.news && (
        <small data-news={thing.news.isReady ? 'ready' : 'goes'}>
          <i aria-hidden />
          {thing.news.says}
        </small>
      )}
    </button>
  )
}

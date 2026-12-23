// The figures on the room's stage, around Sophia's light or in their tiles (docs/plans/table-figures.md): they look at her
// while she speaks and at whoever speaks otherwise, wherever each is; around her, they rest turned to her.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { lookAcross, type Attends } from './alive.ts'
import { LASTS, type Gesture } from './gestures.ts'
import { hasFigure } from './Face.tsx'
import { useFigures } from './kept.ts'
import { heardAt, sitting, type Lives } from './sitting.ts'

export interface Heard {
  /** How loud someone in the call is now, 0…1. */
  level: (identity: string) => number
  /** Sophia is heard. */
  sophia: boolean
  /** Where her light is on the stage; null in its own place there. */
  her: { x: number; y: number } | null
}

/** Her light's own place, in parts of the stage (theme.css); and how much of a look they rest turned to it with. */
const HERS = { x: 0.5, y: 0.42 }
const RESTS = 0.7

const middle = (el: Element) => {
  const { left, top, width, height } = el.getBoundingClientRect()
  return { x: left + width / 2, y: top + height / 2 }
}

function herAt(stage: HTMLElement, her: Heard['her']) {
  const { left, top, width, height } = stage.getBoundingClientRect()
  return { x: left + (her?.x ?? width * HERS.x), y: top + (her?.y ?? height * HERS.y) }
}

/** Around her light they are turned to her; in a tile of their own, to the front. */
const restOf = (stage: HTMLElement, canvas: HTMLCanvasElement, her: Heard['her']) =>
  stage.dataset.mode === 'light' ? lookAcross(middle(canvas), herAt(stage, her), stage.clientWidth).yaw * RESTS : 0

/** What someone did a moment ago, as their place on the stage has it (Gathered.tsx). */
function doingOf({ doing, since }: DOMStringMap) {
  if (doing === undefined || !(doing in LASTS)) return null
  return { gesture: doing as Gesture, since: Number(since) } // oxlint-disable-line typescript/no-unsafe-type-assertion
}

/** For how long who does something is looked at, while nobody speaks. */
const LOOKED_AT = 1500
const doesNow = (stage: HTMLElement) =>
  [...stage.querySelectorAll<HTMLElement>('[data-actor][data-doing]')]
    .toSorted((a, b) => Number(b.dataset.since) - Number(a.dataset.since))
    .find((el) => performance.now() - Number(el.dataset.since) < LOOKED_AT)

function attends(stage: HTMLElement, canvas: HTMLCanvasElement, { level, sophia, her }: Heard): Attends | null {
  const own = canvas.closest<HTMLElement>('[data-actor]')
  if (!own) return null
  const { actor = '', speaking, hand } = own.dataset
  const loud = speaking === undefined ? null : heardAt(level(actor))
  const to = (at: { x: number; y: number }) => lookAcross(middle(canvas), at, stage.clientWidth)
  const said = { loud, hand: hand !== undefined, doing: doingOf(own.dataset) }
  if (sophia) return { ...to(herAt(stage, her)), ...said }
  const speaks = stage.querySelector('[data-actor][data-speaking]') ?? doesNow(stage)
  if (speaks && speaks !== own) return { ...to(middle(speaks)), ...said }
  return { yaw: restOf(stage, canvas, her), pitch: 0, ...said }
}

interface Props extends Heard {
  stage: RefObject<HTMLElement | null>
  /** By whom the figures of those in the room are known. */
  ids: readonly string[]
}

export function StageFigures({ stage, ids, ...heard }: Props): null {
  useFigures()
  const on = ids.some(hasFigure)
  const latest = useRef<Heard>(heard)
  useLayoutEffect(() => {
    latest.current = heard
  })
  const lives = useRef<Lives>(new Map())
  useEffect(() => {
    const el = on ? stage.current : null
    if (!el) return undefined
    return sitting(el, lives.current, {
      attends: (canvas) => attends(el, canvas, latest.current),
      rests: (canvas) => restOf(el, canvas, latest.current.her),
    })
  }, [stage, on])
  return null
}

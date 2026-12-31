// What the person's own space (SelfSpace.tsx) takes from what is served and from what goes on here: the notes as a paper, what is new, what could be written, and how one comes and goes.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { drawsAgain, hasHer } from '../../app/one-take.ts'
import { isAskedHome, isAskedRoom } from '../../app/passage.ts'
import { fromHome, leavesFace } from '../../features/personal/face/from-home.ts'
import { seesMade } from '../../features/personal/face/making.ts'
import type { SelfSpaceProps } from '../../features/personal/face/self-props.ts'
import { closes, opens, thingOf } from './acts.ts'
import { directorNow } from './director.ts'
import { carriesHome, goesToRoom } from './elsewhere.ts'
import { bare } from './bare.ts'
import { NOTES, notesPaper } from './notes.ts'
import { knows, lookOf, TASTE, type Taste } from './taste.ts'
import { lastSaid, makesWay, type Entry, type Looked } from './said.ts'
import type { Stage } from './stage.ts'
import { soundOf, sounds, type Heard } from './sounds.ts'
import { empty, now as selfNow, set, type Mode, type Self } from './store.ts'
import type { useStage } from './use-stage.ts'

/** All of it is of one person and one space: emptied, or with another here, nothing of it is left. */
export function useOwn(whose: string | null): void {
  useLayoutEffect(() => {
    const was = selfNow().whose
    if (whose === null || was === whose) return
    if (was !== null) empty()
    set({ whose })
  }, [whose])
}

/** The notes are a paper while there are any, or while they are open; opened there or anywhere, they are open in both. */
export function useNotes({ kept, notes }: SelfSpaceProps, open: string | null): HTMLElement {
  const go = useRef(notes.set)
  go.current = notes.set
  const paper = useMemo(() => notesPaper((on) => go.current(on)), [])
  const there = notes.open || (kept?.length ?? 0) > 0
  useEffect(() => {
    if (!there) return undefined
    set({ things: [paper, ...thingsBut(NOTES)] })
    return () => set({ things: thingsBut(NOTES), ...(isOpen(NOTES) && { open: null }) })
  }, [paper, there])
  useLayoutEffect(() => paper.says((kept ?? []).slice(0, 5).map(({ text }) => text)), [paper, kept])
  useEffect(() => {
    if (notes.open && open !== NOTES && thingOf(NOTES)) opens(NOTES, true)
    // It is told once: closed on the stage, it was closed there too.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [notes.open, there])
  useEffect(() => {
    if (!notes.open && open === NOTES) closes()
  }, [notes.open, open])
  return paper.panel
}
/** One's taste is a paper too, once there is any of it, or while it is open: made as they like. */
export function useTaste(taste: Taste | null, open: string | null): HTMLElement {
  const paper = useMemo(() => {
    const el = document.createElement('article')
    el.className = 'self-thing self-taste'
    el.ariaLabel = 'Your taste'
    return bare({ id: TASTE, name: 'Your taste', el, wide: 440, made: new Date(0), own: true })
  }, [])
  const there = knows(taste) || open === TASTE
  useEffect(() => {
    if (!there) return undefined
    set({ things: [...thingsBut(TASTE), paper] })
    return () => set({ things: thingsBut(TASTE) })
  }, [paper, there])
  useLayoutEffect(() => {
    Object.assign(paper.el.dataset, lookOf(taste))
  }, [paper, taste])
  return paper.el
}
const thingsBut = (id: string) => selfNow().things.filter((one) => one.id !== id)
const isOpen = (id: string) => selfNow().open === id

/** What was there as one came isn't said again: only what comes after is. */
export function useFresh(entries: readonly Entry[]): (key: string) => boolean {
  const seen = useRef<Set<string> | null>(null)
  if (seen.current === null && entries.length > 0) seen.current = new Set(entries.map((one) => one.key))
  return (key) => seen.current !== null && !seen.current.has(key)
}

/** Beside what is opened to be looked at is what was said with it, and no more of what had been said by then. */
export function useOfIt(entries: readonly Entry[], { open, looks, talks, her, choices }: Self, waits: boolean) {
  const looked = useRef<Looked | null>(null)
  if (open === null || !looks) looked.current = null
  else if (looked.current?.open !== open) looked.current = { open, last: lastSaid(entries)?.key ?? null }
  const goesOn = talks || waits || her !== null || choices.length > 0
  return makesWay(entries, looked.current, goesOn) ? entries.map((one) => ({ ...one, now: false })) : entries
}

/** What it could be told in writing now, while the field is where one is and has nothing in it. */
export function useHints(box: RefObject<HTMLElement | null>, blocked: boolean): readonly string[] {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const el = box.current
    if (!el) return undefined
    const look = () => {
      const field = el.querySelector('textarea')
      setOn(field !== null && document.activeElement === field && field.value === '')
    }
    const later = () => requestAnimationFrame(look)
    for (const type of ['focusin', 'focusout', 'input'] as const) el.addEventListener(type, later)
    return () => {
      for (const type of ['focusin', 'focusout', 'input'] as const) el.removeEventListener(type, later)
    }
  }, [box])
  return on && !blocked ? (directorNow()?.hints() ?? []) : []
}

export const AT_REST: ReadonlySet<Mode> = new Set<Mode>(['rest', 'listen', 'stopped'])

/** Whatever comes next has her from where she is on it, and as she is drawn. */
function sheIsOn(on: Stage): () => void {
  const has = hasHer(() => {
    const { x, y, r } = on.herAt()
    return { x, y, size: r * 2 }
  })
  const canvas = document.querySelector<HTMLCanvasElement>('canvas.self-orb')
  const draws = canvas && drawsAgain(canvas, () => on.still())
  return () => {
    has()
    draws?.()
  }
}

/** Whoever tells what goes on is told that one is here; and one comes from Home, where one does, and is seen to go. */
export function useBegins({ hidden, rows, write }: SelfSpaceProps, stage: ReturnType<typeof useStage>['stage']) {
  const keeps = useRef(write)
  keeps.current = write
  const loaded = rows.length > 0 && !hidden
  const gone = useRef<ReturnType<typeof setTimeout>>(undefined)
  useLayoutEffect(() => {
    if (!loaded) return undefined
    clearTimeout(gone.current)
    const on = stage.current
    if (on) fromHome(on)
    const seen = on && sheIsOn(on)
    seesMade()
    directorNow()?.begins({ keep: (text) => keeps.current(text) })
    return () => {
      seen?.()
      // She hears nobody who isn't here; on Home one goes on being with her. Not where React only takes it up again.
      const [home, room] = [isAskedHome(), isAskedRoom()]
      gone.current = setTimeout(() => {
        if (room) return goesToRoom()
        if (!selfNow().talks) return
        if (home) carriesHome()
        else directorNow()?.ends()
      })
      const at = on?.herAt()
      if (at) leavesFace(new DOMRect(at.x - at.r, at.y - at.r, at.r * 2, at.r * 2), () => on?.still())
    }
  }, [loaded, stage])
}

/** She has said something since one turned back to read. */
export function useAnswered(entries: readonly Entry[], reads: boolean): boolean {
  const last = entries.findLast((one) => one.who === 'sophia')?.key ?? null
  const was = useRef(last)
  if (!reads) was.current = last
  return reads && last !== was.current
}

/** What happens to a talk aloud is heard too: one may not be looking. */
export function useSounds({ talks, muted, deaf }: Self, near: Heard['near'], mode: Mode): void {
  const was = useRef<Heard>({ talks: false, muted: false, deaf: null, near: 'here', mode: 'rest' })
  useEffect(() => {
    const is = { talks, muted, deaf, near, mode }
    const sound = soundOf(was.current, is)
    was.current = is
    if (sound) sounds(sound)
  }, [talks, muted, deaf, near, mode])
}

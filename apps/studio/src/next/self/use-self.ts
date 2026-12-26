// What the person's own space (SelfSpace.tsx) takes from what is served and from what goes on here: what is said by her name, the notes as a
// paper, what is new, what could be written, and how one comes and goes.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { fromHome, leavesFace } from '../../features/personal/face/from-home.ts'
import { herLine, nowOf, type HerLine } from '../../features/personal/face/now.ts'
import type { SelfSpaceProps } from '../../features/personal/face/self-props.ts'
import { closes, opens, thingOf } from './acts.ts'
import { directorNow } from './director.ts'
import { NOTES, notesPaper } from './notes.ts'
import type { Entry } from './said.ts'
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

interface Been {
  online: boolean
  /** Something was said already, or done. */
  begun: boolean
  /** She answered since one turned back. */
  answered: boolean
}
/** By her name while nothing else goes on: with a voice to talk with, how that begins. */
export function lineOf(
  { rows, sending, listening, can }: SelfSpaceProps,
  { online, begun, answered }: Been,
): HerLine | null {
  if (!online) return { words: 'can’t be reached while you’re offline', since: null }
  const line = herLine({ now: nowOf(rows), sending, listening, can })
  // Read back, she has answered below: the way there is beside it.
  if (line?.words === 'is here' && answered) return { ...line, words: 'has answered' }
  if (line?.words !== 'is here' || !directorNow()) return line
  return { ...line, words: begun ? 'is here, not listening' : 'is here. She listens once you press Talk' }
}
export const modeOf = (
  self: Self,
  { listening, sending }: SelfSpaceProps,
  { line, online }: { line: HerLine | null; online: boolean },
): Mode => {
  if (self.her) return self.her.is
  if (!online) return 'offline'
  if (listening) return 'listen'
  return sending || line?.since ? 'think' : 'rest'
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
const thingsBut = (id: string) => selfNow().things.filter((one) => one.id !== id)
const isOpen = (id: string) => selfNow().open === id

/** What was there as one came isn't said again: only what comes after is. */
export function useFresh(entries: readonly Entry[]): (key: string) => boolean {
  const seen = useRef<Set<string> | null>(null)
  if (seen.current === null && entries.length > 0) seen.current = new Set(entries.map((one) => one.key))
  return (key) => seen.current !== null && !seen.current.has(key)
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

/** Whoever tells what goes on is told that one is here; and one comes from Home, where one does, and is seen to go. */
export function useBegins({ hidden, rows, write }: SelfSpaceProps, stage: ReturnType<typeof useStage>['stage']) {
  const keeps = useRef(write)
  keeps.current = write
  const loaded = rows.length > 0 && !hidden
  useLayoutEffect(() => {
    if (!loaded) return undefined
    const on = stage.current
    if (on) fromHome(on)
    directorNow()?.begins({ keep: (text) => keeps.current(text) })
    return () => {
      // She hears nobody who isn't here.
      if (selfNow().talks) directorNow()?.ends()
      const at = on?.herAt()
      if (at) leavesFace(new DOMRect(at.x - at.r, at.y - at.r, at.r * 2, at.r * 2))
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

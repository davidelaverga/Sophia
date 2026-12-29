// Sophia with one in a project (docs/plans/sophia-in-projects.md): what is asked at the foot of a section and the project's own records say, and a talk that
// goes on from Home or from their own space. It is theirs alone: nobody else in the room hears it or sees it, and in the call she is everyone's. It is at the
// foot of the page, the same as on Home and in the same place, and nothing that was there makes way for it; and she goes to each thing she tells of, which
// comes forward as under one's own hand.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { modalOnScreen } from '../../app/shortcuts.ts'
import type { View } from '../../app/route.ts'
import {
  goesToPiece,
  pieceNow,
  placeOf,
  takesAsked,
  takesThere,
  usePieceOfHers,
  writesInField,
} from '../../features/map/hers.ts'
import { goesOut } from '../../features/light/her/out.ts'
import type { Stands } from '../../features/light/her/presence.ts'
import { linesOf } from '../home/talk/lines.ts'
import { Choices, Said, Says } from '../home/talk/Parts.tsx'
import { useFoot } from '../home/talk/use-foot.ts'
import { Call, CutsIn } from '../home/talk/Voice.tsx'
import { useNight } from '../../app/night.ts'
import { directorNow } from '../self/director.ts'
import { comesToRoom, goesOnFrom, isInRoom, isShown, leavesRoom, useInRoom } from '../self/elsewhere.ts'
import { follows, now, useSelf, type Mode, type Self } from '../self/store.ts'
import { followsNames, hasSaidIt, wasAsked } from './names.ts'
import { useSpeak } from './use-speak.ts'
import { asksOf, isTelling, letsGo } from './tells.ts'
import { usePlace, type SaidAt } from './use-place.ts'
import '../self/self.css'
import '../home/talk/talk.css'
import './in-room.css'

/** By the thing she tells of she is small: at its corner; or before its name, and over the beginning of that where the window ends. */
const ROUND = 15
const BEFORE = ROUND + 7
/** To the middle of the first line of a name. */
const LINE = 11
function atPiece(key: string): Stands | null {
  const place = placeOf(key)
  if (!place) return null
  const { rect, bare } = place
  if (!bare) return { x: rect.left - 1, y: rect.top - 5, r: ROUND }
  const line = Math.min(rect.height / 2, LINE)
  if (rect.left > BEFORE + ROUND) return { x: rect.left - BEFORE, y: rect.top + line, r: ROUND }
  return { x: rect.left + ROUND, y: rect.top - ROUND - 3, r: ROUND }
}
/** By what is said, a little smaller than at the foot of Home (home/talk/use-her.ts); null for her own place. */
const HERE = 25
function byWords(): Stands | null {
  const place = document.querySelector('.ht[data-room] .ht-place[data-hers-now]')?.getBoundingClientRect()
  return place
    ? { x: place.x + place.width / 2, y: place.y + place.height / 2, r: Math.min(HERE, place.width / 2) }
    : null
}
function standsAt(): Stands | null {
  const key = pieceNow()
  return (key === null ? null : atPiece(key)) ?? byWords()
}

/** What was said since it is here: the last one asked, and what she answered. */
const NO_TURNS: readonly never[] = []
const saidSince = ({ live }: Self, from: number) => linesOf(NO_TURNS, live, { turn: 0, lines: from }, null)

/** Read, it goes; and what was cut off is read as far as it was said. Come with something to say, she is waited for. */
const READS = 5200
const COMES = 12_000
const GOES = 420
function useIsOver(self: Self, from: number | null): boolean {
  const [goes, setGoes] = useState(false)
  const { talks, her, choices } = self
  const over = from !== null && !talks && her === null && choices.length === 0
  const key = from === null ? undefined : saidSince(self, from).hers?.key
  useEffect(() => {
    if (!over) return undefined
    const wait = key === undefined ? COMES : READS
    const read = setTimeout(() => setGoes(true), wait)
    const gone = setTimeout(leavesRoom, wait + GOES)
    return () => {
      clearTimeout(read)
      clearTimeout(gone)
      setGoes(false)
    }
  }, [over, key])
  return goes
}

const NARROW = '(pointer: coarse), (max-width: 720px)'
/** What is asked at the foot is hers before it is anyone's. */
function useAsked(onShow: (view: View) => void): void {
  const go = useRef(onShow)
  go.current = onShow
  useEffect(() => takesThere((view) => go.current(view)), [])
  useEffect(
    () =>
      takesAsked((question) => {
        // On a phone what one writes with would be over what she says, and has the head to itself.
        if (window.matchMedia(NARROW).matches && document.activeElement instanceof HTMLElement)
          document.activeElement.blur()
        // Aloud she answers aloud; in writing what the records say is said at once, and by them.
        if (!now().talks && asksOf(question)) return true
        const own = directorNow()?.inProject
        if (!own) return false
        letsGo()
        comesToRoom()
        own(question)
        return true
      }),
    [],
  )
  // What she says of it aloud has nobody to tell where it is: she goes by its names.
  useEffect(
    () =>
      follows(() => {
        const { live } = now()
        const line = live.at(-1)
        wasAsked(live.findLast(({ who }) => who === 'you')?.key)
        const isTold = now().talks || directorNow()?.inProject !== undefined
        // What the records say goes through its things by itself (tells.ts), and is by nobody who tells it.
        if (!isTold || !isInRoom() || isTelling()) return
        if (line?.who === 'sophia' && now().her?.is === 'speak') followsNames(line)
        else if (pieceNow() !== null) hasSaidIt()
      }),
    [],
  )
}

/** As long as she is with them here, she goes to what she tells of; and going on by hand, or Esc, is enough to have her let go of it. */
const OWN = '.ht, .map-field'
function useWithThem(on: boolean): void {
  useEffect(() => {
    if (!on) return undefined
    isShown()
    const back = goesOut(standsAt)
    const press = (e: PointerEvent) => {
      if (e.target instanceof Element && !e.target.closest(OWN) && !now().talks) letsGo()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || modalOnScreen()) return
      if (e.target instanceof HTMLInputElement && e.target.value !== '') return
      e.preventDefault()
      e.stopPropagation()
      if (now().talks && now().her?.is === 'speak') return directorNow()?.cutsIn()
      letsGo()
      leavesRoom()
    }
    window.addEventListener('pointerdown', press)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('pointerdown', press)
      window.removeEventListener('keydown', key, true)
      goesToPiece(null)
      back()
    }
  }, [on])
}

/** Out of the project the talk is wherever they go, if that is a place of theirs. */
function useGoesAlong(): void {
  const gone = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    clearTimeout(gone.current)
    return () => {
      // Not where React only takes it up again.
      gone.current = setTimeout(() => goesOnFrom(window.location.pathname))
    }
  }, [])
}

const given = (is: boolean) => is || undefined
interface TalkProps {
  self: Self
  from: number
  at: SaidAt
}
/** How high the bar goes is told to all of the section: what is under the talk goes out into the ground by it. */
function useOver(el: HTMLElement, over: number): void {
  useLayoutEffect(() => {
    el.style.setProperty('--over', `${String(over)}px`)
    return () => {
      el.style.removeProperty('--over')
    }
  }, [el, over])
}
/** What isn't as it should be, or waits for something to be pressed, is said by her name, and is what there is to read. */
const AMISS: ReadonlySet<Mode> = new Set<Mode>(['stuck', 'offline', 'stopped', 'yours', 'check'])
/**
 * One line for what is said: what one says as one says it, and in the same place what she answers. Until either says anything, that she listens; and where
 * something is wrong, that.
 */
function OneLine({ self, from }: Pick<TalkProps, 'self' | 'from'>) {
  const { her, talks, choices } = self
  const { yours, hers } = saidSince(self, from)
  const line = hers ?? yours
  if (her && AMISS.has(her.is)) return <Says her={her} />
  return (
    <>
      {line ? (
        <Said key={line.key} line={line} last={talks} />
      ) : (
        <p className="ht-state" role="status">{`Sophia ${her?.says ?? 'is here'}`}</p>
      )}
      <Choices choices={choices} />
    </>
  )
}
/** At the foot, as on Home, in two lines: what is said; and her, with what the talk is by. None of it goes elsewhere as she does. */
function Talk({ self, from, at: { el, is, over, onBar } }: TalkProps) {
  useOver(el, over)
  const { talks } = self
  const { foot, outer, inner } = useFoot(talks)
  const piece = usePieceOfHers()
  const isAtPiece = piece !== null && placeOf(piece) !== null
  // In the Studio she is at the table; and written to she goes from the section's name to each thing, and back.
  const isHere = is === 'section' && !isAtPiece && talks
  return (
    <aside
      ref={foot}
      className="ht"
      aria-label="Sophia, to you"
      data-room={is}
      data-talks={given(talks)}
      data-away={given(!isHere)}
      data-on-bar={given(onBar)}
      data-evening={given(useNight())}
    >
      <div ref={outer} className="ht-out">
        <div ref={inner} className="ht-in">
          <OneLine {...{ self, from }} />
        </div>
      </div>
      <div className="ht-row">
        {talks && <Call onWrite={is === 'section' ? toWrite : null} />}
        {talks && <div className="ht-place" data-hers-now={given(isHere)} />}
        {talks && self.her?.is === 'speak' && <CutsIn />}
        <small className="ht-only">This is only for you.</small>
      </div>
    </aside>
  )
}
const toWrite = () => writesInField('')

export interface InRoomProps {
  view: View
  /** They are in the call, where she is everyone's. */
  inCall: boolean
  onShow: (view: View) => void
}
export function InRoom({ view, inCall, onShow }: InRoomProps) {
  const from = useInRoom()
  const self = useSelf()
  const on = from !== null
  useAsked(onShow)
  useWithThem(on)
  useGoesAlong()
  const { talks } = self
  useSpeak(inCall, talks)
  useEffect(() => {
    if (on && inCall && talks) leavesRoom()
  }, [on, inCall, talks])
  const goes = useIsOver(self, from)
  const at = usePlace(view, on)
  if (from === null || !at) return null
  // Nothing was asked or said there yet, and she does nothing.
  const isQuiet = !talks && self.her === null && self.choices.length === 0 && self.live.length <= from
  return createPortal(
    <>
      {/* One thing is said at a time: whatever else would be, as how the keys are found, waits (app/KeysTip.tsx). */}
      <span data-guide="held" hidden />
      {!goes && !isQuiet && <Talk {...{ self, from, at }} />}
    </>,
    at.el,
  )
}

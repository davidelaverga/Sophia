// Sophia in a project's sections (docs/plans/sophia-in-projects.md), between whoever tells what she speaks of (next/room) and the sections, which know what
// of the project is in front of the person and where it stands. The sections light the one she is at; neither knows more of the other. Outside React.
import { useSyncExternalStore } from 'react'
import type { View } from '../../app/route.ts'
import type { Island } from './map-model.ts'

/** What of a project is in front of the person. */
export interface InFront {
  projectId: string
  title: string
  view: View
  islands: readonly Island[]
  /** What is new since they looked, by its key; null where this section doesn't say. */
  fresh: ReadonlySet<string> | null
  /** All there is to do was read: until then nobody can say that there is none. */
  whole: boolean
}
/** Something on the page, and whether it is that very thing or what it is in. */
export interface Place {
  rect: DOMRect
  itself: boolean
  /** It is only its name, and on nothing: she stands beside it. */
  bare: boolean
}

const told = new Set<() => void>()
const listen = (tell: () => void) => {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}
const tells = () => {
  for (const tell of told) tell()
}

let front: InFront | null = null
/** The section says it as long as it is there: what it says last is so, and it takes back only its own. */
export function haveFront(is: InFront): () => void {
  front = is
  tells()
  return () => {
    if (front !== is) return
    front = null
    tells()
  }
}
export const frontNow = (): InFront | null => front
/** Told of whatever is in front of them, and of what she is at. */
export const onFront = listen

let at: string | null = null
/** She is at that piece, or at that goal, by its key; null for none. */
export function goesToPiece(key: string | null): void {
  if (at === key) return
  at = key
  tells()
}
export const pieceNow = (): string | null => at
export const usePieceOfHers = (): string | null =>
  useSyncExternalStore(
    listen,
    () => at,
    () => null,
  )

type Finds = (key: string) => Place | null
let finds: Finds | null = null
/** Where each thing of the section is on the page. */
export function havePlaces(is: Finds): () => void {
  finds = is
  return () => {
    if (finds === is) finds = null
  }
}
export const placeOf = (key: string): Place | null => finds?.(key) ?? null

type Takes = (question: string) => boolean
let takes: Takes | null = null
/** Who has what is asked at the foot before it goes anywhere else. */
export function takesAsked(is: Takes): () => void {
  takes = is
  return () => {
    if (takes === is) takes = null
  }
}
export const isTaken = (question: string): boolean => takes?.(question) ?? false

type Goes = (view: View) => void
let goes: Goes | null = null
/** Another section of the project is gone to by whoever has its sections. */
export function takesThere(is: Goes): () => void {
  goes = is
  return () => {
    if (goes === is) goes = null
  }
}
export const goesToSection = (view: View): void => goes?.(view)

/** How one speaks to her from the foot, where that can be; and whether one does. */
export interface Speaks {
  label: string
  on: boolean
  run: () => void
}
let speaks: Speaks | null = null
export function canSpeak(is: Speaks | null): void {
  speaks = is
  tells()
}
export const useSpeaks = (): Speaks | null =>
  useSyncExternalStore(
    listen,
    () => speaks,
    () => null,
  )

type Writes = (words: string) => void
let writes: Writes | null = null
/** The field at the foot: what was heard and nobody here can answer is there to be read, and sent. */
export function haveField(is: Writes): () => void {
  writes = is
  return () => {
    if (writes === is) writes = null
  }
}
export const writesInField = (words: string): void => writes?.(words)

// What each card in front offers beside its own presses (GUARANTEES.md 11 and 12): the line that says why it stands
// there, and the corrections the person may make to it. Pure: the view, the corrections and a clock value in.
import { headLength } from '../decide/guarantees.ts'
import type { Corrections } from '../decide/guarantees.ts'
import { isHard } from '../decide/rules.ts'
import type { Candidate } from './candidates.ts'
import { MOVE_EARLIER, MOVE_LATER, NOT_THIS, PIN, UNPIN } from './home-view.ts'
import type { HomeView } from './home-view.ts'
import { whyThis } from './why.ts'

export interface CardTool {
  id: string
  why: string
  pinned: boolean
  /** Arrived since the last read: marked "new". */
  fresh: boolean
  /** A hard rule or the lead's place holds it: it can be neither pinned nor moved. */
  held: boolean
  /** "Not this" is offered: never on an item a hard rule keeps in front. */
  canSetAside: boolean
  /** The cards it can trade places with, itself among them, in the order shown. */
  group: readonly string[]
}

const frontOf = (view: HomeView): Candidate[] => [...(view.lead ? [view.lead] : []), ...view.beside]

/**
 * The ids in front behind the fixed head, in the order shown, split into the pinned and the rest: a move stays inside
 * one, and never takes a card out of sight ("Not this" does that, and says so).
 */
export function groupsOf(view: HomeView, corrections: Corrections, now: number): { pinned: string[]; free: string[] } {
  const shown = frontOf(view)
  const tail = shown.slice(headLength(shown, now)).map((c) => c.id)
  return {
    pinned: tail.filter((id) => corrections.pinned.includes(id)),
    free: tail.filter((id) => !corrections.pinned.includes(id)),
  }
}

/** One entry for each card in front, by candidate id. */
export function toolsFor(view: HomeView, corrections: Corrections, now: number): Map<string, CardTool> {
  const front = frontOf(view)
  const held = headLength(front, now)
  const groups = groupsOf(view, corrections, now)
  const here = new Set(front.map((c) => c.id))
  const moved = (id: string) =>
    corrections.moved.includes(id) &&
    corrections.before.some(([a, b]) => (a === id && here.has(b)) || (b === id && here.has(a)))
  return new Map(
    front.map((c, at) => {
      const pinned = at >= held && corrections.pinned.includes(c.id)
      const marks = {
        pinned,
        moved: at >= held && moved(c.id),
        fresh: view.fresh.includes(c.id),
        suggested: view.suggested.includes(c.id),
      }
      const group = at < held ? [] : pinned ? groups.pinned : groups.free
      const tool: CardTool = {
        id: c.id,
        why: whyThis(c, now, marks),
        pinned,
        fresh: marks.fresh,
        held: at < held,
        canSetAside: !isHard(c, now),
        group,
      }
      return [c.id, tool]
    }),
  )
}

export type ToolAct = 'pin' | 'unpin' | 'earlier' | 'later' | 'aside'

interface Item {
  act: ToolAct
  label: string
}

/** What the menu offers for a card, in order. A held card (the lead, a hard-rule item) is not pinned or moved. */
export function itemsFor(tool: CardTool): Item[] {
  const at = tool.group.indexOf(tool.id)
  const moves: Item[] = tool.held
    ? []
    : [
        { act: tool.pinned ? 'unpin' : 'pin', label: tool.pinned ? UNPIN : PIN },
        ...(at > 0 ? [{ act: 'earlier', label: MOVE_EARLIER } as const] : []),
        ...(at !== -1 && at < tool.group.length - 1 ? [{ act: 'later', label: MOVE_LATER } as const] : []),
      ]
  return [...moves, ...(tool.canSetAside ? [{ act: 'aside', label: NOT_THIS } as const] : [])]
}

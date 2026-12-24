// Which room the entrance names and what it says (02 section 5.2), without React. Rules, no model: the project of the
// leading card; else the first project with a live room; else the first project the service lists (it gives no
// "most recent", so the rule is its own order). The others fill a short menu.
import type { ProjectSummary } from '@sophia/contracts'
import { homeView } from './home-view.ts'
import { toCandidates } from './to-candidates.ts'
import type { NeedFacts } from './to-candidates.ts'

/** The entrance opens the project; entering the call stays the Room's own press, so it does not say "Join". */
export const ENTER_PREFIX = 'Enter the room'
export const MENU_NAME = 'Other rooms'
export const ENTRANCE_NAME = 'Room'
/** The most other projects the menu lists; a person with more has Projects. */
export const MENU_LIMIT = 6

export type RoomRule = 'lead' | 'live' | 'first'

export interface RoomChoice {
  projectId: string
  title: string
}

export interface Entrance {
  main: RoomChoice
  rule: RoomRule
  others: readonly RoomChoice[]
}

const choice = (p: ProjectSummary): RoomChoice => ({ projectId: p.projectId, title: p.title })

/** The entrance for these projects, or null when the person has none (there is no room to enter). */
export function entranceFor(projects: readonly ProjectSummary[], leadId: string | null): Entrance | null {
  const lead = leadId === null ? undefined : projects.find((p) => p.projectId === leadId)
  const live = projects.find((p) => p.room !== null)
  const [first] = projects
  const main = lead ?? live ?? first
  if (!main) return null
  const rule: RoomRule = lead ? 'lead' : live ? 'live' : 'first'
  const others = projects
    .filter((p) => p.projectId !== main.projectId)
    .slice(0, MENU_LIMIT)
    .map(choice)
  return { main: choice(main), rule, others }
}

/**
 * The project of the card the default order leads with, or null when nothing leads or the lead has no project (a reply
 * is private). It stands in until Home says which card it shows in the lead (NextHome's `onLead`): a correction or a
 * decision may have changed it. The expired never lead, so nothing let go changes it.
 */
export function leadProjectId(
  needs: readonly NeedFacts[],
  projects: readonly ProjectSummary[],
  now: number,
): string | null {
  const built = toCandidates(needs, projects, now, 'live')
  const view = homeView({ candidates: built.candidates, dropped: built.dropped, now, letGo: new Set() })
  return view.lead?.ref.projectId ?? null
}

/** "Enter the room · Finch". */
export const enterWords = (title: string): string => `${ENTER_PREFIX} · ${title}`

/** The name of the menu button: it says which rooms it lists. */
export const menuLabel = (main: string): string => `${MENU_NAME}, besides ${main}`

export type MenuKey = 'ArrowDown' | 'ArrowUp' | 'Home' | 'End'

/** The row a key moves to in a menu of `count` rows (wrapping, as the menu button pattern does). */
export function movedTo(key: MenuKey, at: number, count: number): number {
  if (count <= 0 || key === 'Home') return 0
  if (key === 'End') return count - 1
  return key === 'ArrowDown' ? (at + 1) % count : (at - 1 + count) % count
}

export const isMenuKey = (key: string): key is MenuKey =>
  key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End'

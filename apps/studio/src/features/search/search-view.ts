// Where a search hit is from (docs/plans/room-search.md): its kind and when, a meeting's with its time. Pure, so the
// words are unit-tested; the dates' formats come from the page (Intl).
import type { QueryClient } from '@tanstack/react-query'
import type { Goal } from '@sophia/contracts'
import { SEARCH_WORD, searchWords } from '@sophia/contracts/search-words'
import type { MeetingSummary, SearchHit, SearchPage } from '../../api/vision.ts'
import { closedDoor } from '../studio/project-door.ts'
import { hasAll, hasAny } from './word-match.ts'
import type { DateWords } from '../updates/updates-view.ts'

const KIND: Record<SearchHit['kind'], string> = {
  decision: 'Decision',
  note: 'Kept note',
  report: 'Report',
  report_section: 'Report section',
  recap: 'Meeting recap',
  message: 'Message',
}

/** «Decision · Oct 4»; «Meeting recap · Oct 4, 15:00». */
export function hitSource(hit: Pick<SearchHit, 'kind' | 'at'>, words: DateWords): string {
  const at = new Date(hit.at)
  const when = hit.kind === 'recap' ? `${words.day(at)}, ${words.time(at)}` : words.day(at)
  return `${KIND[hit.kind]} · ${when}`
}

/**
 * Whether a recap hit's meeting runs, as the project's latest meetings say (the running one is the newest): undefined
 * until they are read, or if they can't be, when its recap's own read says.
 */
export function hitRunning(
  meetingId: string,
  latest: readonly Pick<MeetingSummary, 'id' | 'endedAt'>[] | undefined,
): boolean | undefined {
  return latest?.some((m) => m.id === meetingId && m.endedAt === null)
}

/** Fewer characters than this find nothing: one letter matches everything. */
export const MIN_LOCAL = 2

/** A task as the search reads it, from the served board (glancedOf's `tasksFound`). */
export interface TaskFound {
  id: string
  purpose: string
  doer: string
}

/** A goal or a task the search found in what the Studio holds (search-goals.md). */
export interface LocalHit {
  kind: 'goal' | 'task'
  id: string
  title: string
  /** The words that answered, when they aren't the title: a goal's outcome or criterion, a task's goal. */
  words: string | null
  /** «Goal · Needs attention», «Task · Marco's Claude Code»; «Goal» alone while its health isn't known. */
  source: string
  /** A task's doer, marked in its line as its title is (search-honest.md). */
  doer?: string
}

/** What a task's line says before its doer. */
export const TASK_LEAD = 'Task · '

export { says } from './word-match.ts'

/** A goal's health in words; null while it isn't known (its notes unread): then none is said (search-honest.md). */
type HealthWords = (goal: Goal) => string | null

function goalHit(goal: Goal, words: readonly string[], health: HealthWords): LocalHit | null {
  const answers = [goal.outcome, ...goal.criteria.map((c) => c.description)]
  if (!hasAll([goal.title, ...answers].join(' '), words)) return null
  // The words that answered beyond the title: those of a word the title lacks, else any of them.
  const lacking = words.filter((w) => !hasAll(goal.title, [w]))
  const answer = answers.find((t) => hasAny(t, lacking.length > 0 ? lacking : words))
  const said = health(goal)
  return {
    kind: 'goal',
    id: goal.id,
    title: goal.title,
    words: answer ?? null,
    source: said ? `Goal · ${said}` : 'Goal',
  }
}

/** A query's length as A38 counts it (queryOf), in code points: an astral letter is one, not two UTF-16 units (4320173114). */
export const codePoints = (q: string): number => Array.from(q).length

/** At most three goals, then three tasks, found by their words; nothing under two letters. */
export function localHits(
  goals: readonly Goal[],
  plans: Readonly<Record<string, { tasksFound?: readonly TaskFound[] | undefined }>> | undefined,
  query: string,
  health: HealthWords,
): LocalHit[] {
  // The minimum counts the query as typed, as the search read and A38 do: lowercasing may lengthen it (İ is i and a
  // combining dot), and one letter typed still finds nothing (R2 on B83).
  const typed = query.trim()
  const words = searchWords(typed)
  if (codePoints(typed) < MIN_LOCAL || words.length === 0) return []
  const found = goals.flatMap((g) => goalHit(g, words, health) ?? []).slice(0, 3)
  const tasks = goals
    .flatMap((g) => (plans?.[g.id]?.tasksFound ?? []).map((t) => ({ t, goal: g })))
    .filter(({ t }) => hasAll(`${t.purpose} ${t.doer}`, words))
    .slice(0, 3)
    .map(({ t, goal }): LocalHit => ({
      kind: 'task',
      id: t.id,
      title: t.purpose,
      words: goal.title,
      source: `${TASK_LEAD}${t.doer}`,
      doer: t.doer,
    }))
  return [...found, ...tasks]
}

/** The longest of the words that begins `word` (lower case), or undefined. */
const beginning = (word: string, words: readonly string[]) =>
  words
    .filter((w) => word.startsWith(w))
    .reduce<string | undefined>((a, w) => (a && a.length >= w.length ? a : w), undefined)

/**
 * Where the query's words are in a text: the beginning of each word of it that one of them begins. A word whose lower
 * case is longer or shorter than it (İ) is found whole, since its letters can't be counted one to one.
 */
function spans(text: string, query: string): { at: number; end: number }[] {
  const words = searchWords(query)
  if (words.length === 0) return []
  return [...text.matchAll(SEARCH_WORD)].flatMap((run) => {
    const lower = run[0].toLowerCase()
    const whole = { at: run.index, end: run.index + run[0].length }
    if (lower.length !== run[0].length) return hasAny(lower, words) ? [whole] : []
    return [...lower.matchAll(SEARCH_WORD)].flatMap((part) => {
      const w = beginning(part[0], words)
      return w ? [{ at: run.index + part.index, end: run.index + part.index + w.length }] : []
    })
  })
}

/** A text in pieces, every beginning of a word the query's words begin marked, whatever its case. */
export function marked(text: string, query: string): { text: string; mark: boolean }[] {
  const pieces: { text: string; mark: boolean }[] = []
  let from = 0
  for (const { at, end } of spans(text, query)) {
    if (at > from) pieces.push({ text: text.slice(from, at), mark: false })
    pieces.push({ text: text.slice(at, end), mark: true })
    from = end
  }
  if (from < text.length || pieces.length === 0) pieces.push({ text: text.slice(from), mark: false })
  return pieces
}

/**
 * A report's snippet without the marks of its source (docs/plans/say-less.md). The API cuts it from the report's
 * Markdown on one line (`ts_headline`, persistence/search.ts), so a table reached the sheet as pipes and rules. Read as
 * Markdown reads them: a table's cells are set apart by a middle dot (pipes make a table only with a rule or three
 * single ones: «a | b» and «x || y» stay), and rules, heading marks, emphasis marks that open or close a word, code
 * ticks and a link's address go. What is not a mark stays: `REL-2026-07`, `snake_case`, `foo__bar`, «2*3=6», a glob's
 * `**`.
 */
export function plainWords(text: string): string {
  const table = /(^|[\s|]):?-{3,}:?(?=$|[\s|])/.test(text) || (text.match(/(?<!\|)\|(?!\|)/g) ?? []).length >= 3
  const words = text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(^|[\s|]):?-{3,}:?(?=$|[\s|])/g, '$1')
    .replace(/^#{1,6}\s+|(^|\s)#{2,6}\s+/g, '$1')
    .replace(/(?<![\w/*])\*{1,3}(?=[^\s*/])|(?<=[^\s*/])\*{1,3}(?![\w/*])/g, '')
    .replace(/(?<![\w/])__(?=[^\s_])|(?<=[^\s_])__(?![\w/])/g, '')
    .replace(/`+|~~+/g, '')
  return (table ? words.replace(/\s*\|[\s|]*/g, ' · ') : words)
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:[-+*>·](?: |$))+|(?: ·)+$/g, '')
}

/** A long text cut to about `size` characters around the first word the query found, an ellipsis where it was cut. */
export function around(text: string, query: string, size = 160): string {
  if (text.length <= size) return text
  const at = spans(text, query)[0]?.at ?? 0
  const start = Math.max(0, Math.min(at - Math.floor(size / 3), text.length - size))
  const end = Math.min(text.length, start + size)
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`
}

/** A page of hits as it was read, and when that read was set out, in this page's order (`searchOrder`). */
export type SearchRead = SearchPage & { readFrom: number }

let order = 0
/**
 * This page's order of the search's reads and refusals: each call is later than every call before it. Never the clock,
 * which can be set back (R-C4-SEARCH-READ-01): as Updates' (`sinceOrder`) and C1's read fences count, a read set out
 * before a refusal stays before it. A page loaded afresh starts again, with an empty cache.
 */
export const searchOrder = (): number => ++order

/** The hits whose snippet is cut from Markdown: a report and its sections. Any other is a person's or Sophia's words. */
const MARKDOWN_HITS: ReadonlySet<SearchHit['kind']> = new Set(['report', 'report_section'])

/** A hit's own words: a report's without its source's marks, every other kind's as they were written. */
export const hitWords = (hit: Pick<SearchHit, 'kind' | 'snippet'>): string =>
  MARKDOWN_HITS.has(hit.kind) ? plainWords(hit.snippet) : hit.snippet

/** A hit's snippet as the sheet shows it: its words cut around the match, no cell's dot left at a cut end. */
export function snippetWords(hit: Pick<SearchHit, 'kind' | 'snippet'>, query: string): string {
  const cut = around(hitWords(hit), query)
  return MARKDOWN_HITS.has(hit.kind) ? cut.replace(/^(…?)(?:· ?)+/, '$1').replace(/(?: ?·)+(…?)$/, '$1') : cut
}

/** One page read, with when it was set out: before its answer, however late that comes. */
export async function readSearch(read: () => Promise<SearchPage>): Promise<SearchRead> {
  const readFrom = searchOrder()
  return { ...(await read()), readFrom }
}

/** Where the account's query cache keeps when this person's own search of the project was last refused. */
export const searchRefusedKey = (projectId: string) => ['vision', 'search-refused', projectId]

/** A refusal seen: later than every read set out before it, and never earlier than the one kept. */
export const refusalSeen = (at = 0): number => Math.max(at, searchOrder())

/**
 * Keep this person's own refusal (401, 403) of the project's search in the account's query cache that ran the read, as
 * it settles. Kept for as long as that cache lives, observed or not: the account's cache goes with the account.
 */
export function keepRefusal(client: QueryClient, projectId: string): void {
  client.setQueryDefaults(searchRefusedKey(projectId), { gcTime: Infinity, staleTime: Infinity })
  client.setQueryData<number>(searchRefusedKey(projectId), refusalSeen)
}

/**
 * The sheet's query function (R-C4-SEARCH-READ-01): each page stamped when its read is set out, and a refusal of the
 * read kept where it settles, in the query's own client (its account's cache) for its project, before the query's error
 * reaches anything that renders it. A sheet closed or a query changed in between loses nothing; another account's
 * cache, signed in since, is not touched. A read cancelled by its signal (the last observer gone while pending) is
 * no refusal and keeps none.
 */
export function searchPages(
  projectId: string,
  read: (cursor: string | null, signal: AbortSignal) => Promise<SearchPage>,
) {
  return async ({
    pageParam,
    signal,
    client,
  }: {
    pageParam: string | null
    signal: AbortSignal
    client: QueryClient
  }): Promise<SearchRead> => {
    try {
      return await readSearch(() => read(pageParam, signal))
    } catch (error) {
      if (closedDoor(error)) keepRefusal(client, projectId)
      throw error
    }
  }
}

/**
 * The pages the search may show (R-C4-SEARCH-READ-01), as Updates' window (`shownSince`): none while this person's own
 * read is refused (401, 403), and none read before the last refusal (`refusedAt`, in `searchOrder`, 0 when never),
 * whatever comes after it: a later ordinary failure, an older read answering late, the sheet opened again, the query
 * typed again, another query's answer. Only pages all set out since the refusal show again. Without a refusal, an
 * ordinary failure keeps the pages read (and the sheet says the search failed).
 */
export function shownPages(
  pages: readonly SearchRead[] | undefined,
  refusedNow: boolean,
  refusedAt: number,
): readonly SearchRead[] | undefined {
  if (!pages || refusedNow) return undefined
  return pages.every((p) => p.readFrom > refusedAt) ? pages : undefined
}

/**
 * Whether the search's door is closed (4319039634): its own read refused, or refused before and no page read since has
 * answered. Then nothing the sheet found is shown or pressed, the goals and tasks found in what the Studio holds too.
 */
export const doorClosed = (pages: readonly SearchRead[] | undefined, refusedNow: boolean, refusedAt: number): boolean =>
  refusedNow || (refusedAt > 0 && shownPages(pages, refusedNow, refusedAt) === undefined)

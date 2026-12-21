// The evidence on a Home card (design 02 section 6: every card that asks something carries the record it came from),
// from the need's own typed fields with fixed templates. Pure. A need gives little: when it was asked and, for a mention,
// the words themselves (when it stops waiting is the state line's). Nothing here is guessed, and other people's words appear only as the
// quote they are. Each tile opens the record.
import { ago } from '../../app/time-words.ts'
import type { Candidate } from './candidates.ts'
import type { NeedFacts } from './to-candidates.ts'

type Tile = Candidate['evidence'][number]

const time = (value: string | null): number => (value === null ? Number.NaN : Date.parse(value))

/** "1 h ago" over "asked"; nothing when the record's time cannot be read. */
function askedTile(need: NeedFacts, now: number, sub: string): Tile[] {
  if (Number.isNaN(time(need.at))) return []
  const label = ago(need.at, now)
  return [{ kind: 'asked', label: label.charAt(0).toLocaleUpperCase() + label.slice(1), sub, opens: 'openRecord' }]
}

/** The mention's own words as a quote, and when they were written. */
function quoteTile(need: NeedFacts, now: number): Tile[] {
  const words = need.title.trim()
  if (words === '') return []
  const when = Number.isNaN(time(need.at)) ? 'Mention' : ago(need.at, now)
  return [{ kind: 'quote', label: `“${words}”`, sub: when, opens: 'openRecord' }]
}

/**
 * The tiles for a need. A guest and a reply carry none: their card is the whole of what the record says. The time left
 * is no tile: the state line beside the scope says it («Expires in 20 min», sentence-view.ts), and a card says a fact
 * once.
 */
export function evidenceFor(need: NeedFacts, now: number): Candidate['evidence'] {
  switch (need.kind) {
    case 'decision':
    case 'permission':
      return askedTile(need, now, 'asked')
    case 'mention':
      return quoteTile(need, now)
    default:
      return []
  }
}

// The evidence on a Home card (design 02 section 6: every card that asks something carries the record it came from),
// from the need's own typed fields with fixed templates. Pure. A need gives little: when it was asked, when it stops
// waiting, and for a mention the words themselves. Nothing here is guessed, and other people's words appear only as the
// quote they are. Each tile opens the record.
import { about, ago } from '../../app/time-words.ts'
import type { Candidate } from './candidates.ts'
import type { NeedFacts } from './to-candidates.ts'

type Tile = Candidate['evidence'][number]

const time = (value: string | null): number => (value === null ? Number.NaN : Date.parse(value))

/** "20 min" over "left to decide"; nothing once the time has passed (the state line says Expired). */
function leftTile(need: NeedFacts, now: number): Tile[] {
  const at = time(need.expiresAt)
  if (Number.isNaN(at) || at <= now) return []
  const left = at - now < 60_000 ? 'A moment' : about(at - now)
  return [
    {
      kind: 'time',
      label: left,
      sub: need.kind === 'decision' ? 'left to decide' : 'left to answer',
      opens: 'openRecord',
    },
  ]
}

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

/** Up to two tiles for a need. A guest and a reply carry none: their card is the whole of what the record says. */
export function evidenceFor(need: NeedFacts, now: number): Candidate['evidence'] {
  switch (need.kind) {
    case 'decision':
      return [...leftTile(need, now), ...askedTile(need, now, 'asked')].slice(0, 2)
    case 'permission':
      return [...leftTile(need, now), ...askedTile(need, now, 'asked')].slice(0, 2)
    case 'mention':
      return quoteTile(need, now)
    default:
      return []
  }
}

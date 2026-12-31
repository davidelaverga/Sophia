// Whether what she built was tried, said under it (docs/plans/real-results.md). Only what was really tried is said to work, and what couldn't be is said as well.
import type { CheckIs } from './record.ts'

/** What can be done about it: to try what wasn’t, or to put right what isn’t. */
export type Mends = 'check' | 'repair'
export const checkSays = (is: CheckIs | null): string => {
  if (is === null) return ''
  if (is.state === 'running') return 'You can try it already. I’m trying everything in it.'
  if (is.state === 'passed') return 'Everything in it works.'
  if (is.state === 'partial') return 'You can try it. I couldn’t finish checking it.'
  const [first] = is.left
  return first === undefined ? 'Not all of it is right yet.' : `Not all of it is right yet: ${first}`
}
/** The same of what is read, chosen from or set, and not used: what was looked at is named, for it says what that is worth. */
export function checkedSays(is: CheckIs | null): string {
  if (is === null) return ''
  if (is.state === 'running') return 'It’s there already. I’m still checking it.'
  if (is.state === 'partial') return 'It’s there. I couldn’t finish checking it.'
  if (is.state === 'failed') return checkSays(is)
  const [first] = is.tried
  return first === undefined ? 'Checked.' : `Checked: ${first}`
}
const MENDS: Readonly<Partial<Record<CheckIs['state'], { does: Mends; label: string }>>> = {
  partial: { does: 'check', label: 'Check it again' },
  failed: { does: 'repair', label: 'Repair it' },
}
export const mendsOf = (is: CheckIs | null): { does: Mends; label: string } | null => (is && MENDS[is.state]) ?? null

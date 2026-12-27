import type { Identity } from '../../app/dev-identity.ts'
import { WAY } from '../../app/way.ts'
import { useNoteConsent } from '../mission/use-note-consent.ts'
import { STAYS } from '../voice/stays.ts'

/** On the pilot it is asked in the words the room asks it in (voice/HearMe.tsx). */
const ASKS = WAY
  ? { asks: `${STAYS.asks} Everyone in this project can read them.`, yes: 'Take notes', no: 'No notes' }
  : { asks: 'Keep notes from your turns? Members can read them.', yes: 'Allow', no: 'No thanks' }

interface Props {
  projectId: string
  identity: Identity
  cursor: string | undefined
  /** The message bar is on screen. Without it there are no turns to keep notes from, and nothing is asked. */
  withBar: boolean
}

/**
 * Team defaults never manufacture an individual's consent: while notes are on and this person hasn't chosen, the
 * choice sits above the message bar. Otherwise nothing: the brief says where notes stand. It stays mounted without
 * the bar, so the answer is already known when the bar appears and nothing pops in after it.
 */
export function ContinuityChoice({ withBar, ...props }: Props) {
  const { mission, busy, failed, choose } = useNoteConsent(props)
  const policy = mission.data?.notePolicy
  if (!withBar || !policy || policy.capture === 'off' || policy.consent !== 'unset') return null
  return (
    <div className="continuity-choice">
      <p>{ASKS.asks}</p>
      <button
        type="button"
        className="pill"
        aria-label={`${ASKS.yes}: shared notes from my turns`}
        disabled={busy}
        onClick={() => void choose('accepted')}
      >
        {ASKS.yes}
      </button>
      <button
        type="button"
        className="text-button"
        aria-label={`${ASKS.no}: keep no notes from my turns`}
        disabled={busy}
        onClick={() => void choose('declined')}
      >
        {ASKS.no}
      </button>
      {failed && <p role="status">Not confirmed: check the brief before trying again.</p>}
    </div>
  )
}

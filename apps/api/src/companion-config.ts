// Who answers in the personal space, from the API's environment (server.ts):
// - SOPHIA_COMPANION unset: no companion; personal messages are refused and the space says Sophia can't answer here.
// - rehearse: the keyless scripted rehearsal, for development only (a production start refuses it).
// - live: opens the configured owner's recovery path. New provider work needs independently verified Personal
//   billing authority and an enforceable limit, which the API's configured adapter cannot establish.
import type pg from 'pg'
import type { Companion } from './companion.ts'
import { liveCompanion, liveSettings } from './companion-live.ts'
import { rehearsalCompanion } from './companion-rehearsal.ts'

export interface ConfiguredCompanion {
  readonly companion: Companion | null
  dispose(): Promise<void>
}

const noDispose = () => Promise.resolve()
const none: ConfiguredCompanion = { companion: null, dispose: noDispose }

export function personalCompanionFrom(
  env: Readonly<Record<string, string | undefined>>,
  pool: pg.Pool,
): Promise<ConfiguredCompanion> {
  return Promise.resolve().then(() => {
    const mode = env.SOPHIA_COMPANION?.trim() || undefined
    if (!mode) return none
    if (mode === 'rehearse') {
      if (env.NODE_ENV === 'production') throw new Error('The rehearsal companion is for development only')
      return { companion: rehearsalCompanion(), dispose: noDispose }
    }
    if (mode !== 'live') throw new Error('SOPHIA_COMPANION is rehearse, live or unset')
    const settings = liveSettings(env.SOPHIA_PERSONAL_COMPANION)
    return { companion: liveCompanion(settings, null, pool), dispose: noDispose }
  })
}

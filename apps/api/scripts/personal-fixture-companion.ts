// The disposable Personal tests use the real adapter against the known loopback Responses fixture.
import type pg from 'pg'
import { personalCompanionAdmitted } from '@sophia/persistence'
import type { ConfiguredCompanion } from '../src/companion-config.ts'
import { composePersonalLlm } from '../src/companion-dsh.ts'
import { liveCompanion, liveSettings } from '../src/companion-live.ts'

export async function fixturePersonalCompanionFrom(
  env: NodeJS.ProcessEnv,
  pool: pg.Pool,
): Promise<ConfiguredCompanion> {
  const settings = liveSettings(env.SOPHIA_PERSONAL_COMPANION)
  const { api, baseURL } = settings.profile
  const endpoint = typeof baseURL === 'string' ? new URL(baseURL) : null
  const expectedKey = 'test-only-not-a-credential'
  if (
    !endpoint ||
    endpoint.protocol !== 'http:' ||
    endpoint.hostname !== '127.0.0.1' ||
    api !== 'openai-responses' ||
    env[settings.credentialRef] !== expectedKey ||
    process.env[settings.credentialRef] !== expectedKey
  )
    throw new Error('The Personal fixture requires its loopback Responses endpoint and synthetic key')
  if (!(await personalCompanionAdmitted(pool, settings.payer, settings.owner)))
    throw new Error('The Personal fixture payer is not admitted for its owner')
  const service = await composePersonalLlm(settings)
  return { companion: liveCompanion(settings, service.llm, pool), dispose: () => service.dispose() }
}

export { fixturePersonalCompanionFrom as personalCompanionFrom }

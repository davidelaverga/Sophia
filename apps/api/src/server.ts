// Entry point: `node src/server.ts` (Node 24 strips types; no build step).
import { checkRoleSafety, createPool } from '@sophia/persistence'
import { buildApp, buildSignedApp, type AppDeps } from './app.ts'
import { createActorVerifier } from './auth.ts'
import { personalCompanionFrom } from './companion-config.ts'
import { creativeFlowLiveWorkFromEnv } from './creative-flow-live.ts'
import { creativeFlowPilotFromEnv } from './creative-flow-pilot.ts'
import { openPrototypeAdmission, registerPrototypeAdmission } from './finch-prototype-admission.ts'
import { prototypeAuthorityFromEnv, prototypeError } from './finch-prototype-authority.ts'
import { parseOrigins } from './cors.ts'
import type { InviteConfig } from './invite-token.ts'
import { managedExploreAccountFromEnv } from './managed-explore-account.ts'
import { byteStoreFromEnv } from './byte-store.ts'
import { RENDER_BODY_MS } from './renderer-upload-admission.ts'
import { folderMailer, resendMailer, type Mailer } from './mail.ts'
import { prototypePreviewTransport } from './prototype-preview-transport.ts'
import { signedCreativeFlowFailure, signedCreativeFlowFromEnv } from './signed-creative-flow.ts'
import {
  assertLocalCreativeFlowDatabase,
  localCreativeFlowFromEnv,
  registerLocalCreativeFlowGuards,
} from './local-creative-flow.ts'

// Trimmed: a trailing CR from a CRLF env file would silently break the exact issuer check.
const optional = (name: string): string | undefined => process.env[name]?.trim() || undefined
function required(name: string): string {
  const v = optional(name)
  if (!v) throw new Error(`${name} is required (see .env.example)`)
  return v
}

const listen = { host: optional('HOST') ?? '127.0.0.1', port: Number(optional('PORT') ?? 8787) }
const localCreativeFlow = localCreativeFlowFromEnv(process.env, listen)
const prototypeAuthority = prototypeAuthorityFromEnv(process.env)
const signedCreativeFlow = signedCreativeFlowFromEnv(process.env, prototypeAuthority)
const pilot = creativeFlowPilotFromEnv(process.env)
if (
  prototypeAuthority &&
  (!pilot ||
    localCreativeFlow ||
    !signedCreativeFlow.sourcedExplore ||
    !signedCreativeFlow.creativeFlowLiveResearch ||
    !conversationsOn())
)
  throw new Error(prototypeError)
const signedLocalPilot = localCreativeFlow && 'signedPrototypePilot' in localCreativeFlow
if (signedLocalPilot && !pilot) throw new Error('finch-pilot-v1 requires the signed Creative Flow pilot scope')
if (localCreativeFlow && pilot && !signedLocalPilot)
  throw new Error('Choose finch-pilot-v1 for an isolated local signed Creative Flow pilot')
const pool = createPool(required('SOPHIA_API_DATABASE_URL'), { connectionTimeoutMillis: RENDER_BODY_MS })
await checkRoleSafety(pool) // refuse to start as an owner, superuser or BYPASSRLS login
const signedCreativeFlowError = await signedCreativeFlowFailure(pool, signedCreativeFlow)
if (signedCreativeFlowError) throw new Error(signedCreativeFlowError)
if (localCreativeFlow) await assertLocalCreativeFlowDatabase(pool, localCreativeFlow, signedCreativeFlow)

/** Invitation links need a secret (≥ 32 characters) and the Studio address people open. */
function inviteConfig(origins: readonly string[]): InviteConfig | undefined {
  const secret = optional('INVITE_TOKEN_SECRET')
  const studioUrl = optional('STUDIO_URL') ?? origins[0]
  if (!secret || !studioUrl) return undefined
  if (secret.length < 32) throw new Error('INVITE_TOKEN_SECRET must be at least 32 characters')
  return { secret, studioUrl }
}

/**
 * Resend in production (RESEND_API_KEY, INVITE_FROM); a folder of files in development (SOPHIA_MAIL_DIR).
 * Email is optional: without a sender the API still starts, and invitations carry their link and QR.
 */
function inviteMailer(): Mailer | null {
  const resendKey = optional('RESEND_API_KEY')
  const from = optional('INVITE_FROM')
  if (resendKey && from) return resendMailer(resendKey, from)
  if (resendKey) console.warn('RESEND_API_KEY is set without INVITE_FROM: invitation emails are off')
  const dir = optional('SOPHIA_MAIL_DIR')
  return dir ? folderMailer(dir) : null
}

const corsOrigins = parseOrigins(optional('STUDIO_ORIGINS'))
const invites = inviteConfig(corsOrigins)
const livekitUrl = optional('LIVEKIT_URL')
/** The media bridge's capability, as its SHA-256 in hex (the bridge host alone holds the capability). */
function mediaBridgeHash(): Buffer | undefined {
  const hex = optional('SOPHIA_MEDIA_BRIDGE_TOKEN_SHA256')
  if (!hex) return undefined
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error('SOPHIA_MEDIA_BRIDGE_TOKEN_SHA256 must be 64 lowercase hex digits')
  return Buffer.from(hex, 'hex')
}
const mediaBridgeTokenSha256 = mediaBridgeHash()
/**
 * Who answers in the personal space (companion-config.ts): unset, no one (personal messages are refused); rehearse, the
 * keyless scripted rehearsal (development only); live, the live companion with its complete settings, or no start.
 */
const personal = await personalCompanionFrom(process.env, pool)
/**
 * Saved project conversations (CON-01): SOPHIA_CONVERSATIONS=on serves A33 and makes /ready require migration 0063.
 * Unset or off, neither: nothing else changes. Which projects keep text is still each project's own setting (0063).
 */
function conversationsOn(): boolean {
  const mode = optional('SOPHIA_CONVERSATIONS')
  if (!mode || mode === 'off') return false
  if (mode !== 'on') throw new Error('SOPHIA_CONVERSATIONS is on, off or unset')
  return true
}
function conversationInputSwitch(
  name:
    | 'SOPHIA_CONVERSATION_INPUT_ADDRESSING'
    | 'SOPHIA_CONVERSATION_INPUT_OBSERVATION'
    | 'SOPHIA_CREATIVE_FLOW_FINCH_REPLY',
): boolean {
  const mode = optional(name)
  if (!mode || mode === 'off') return false
  if (mode !== 'on') throw new Error(name + ' is on, off or unset')
  return true
}

function voiceQualificationFromEnv(): boolean {
  const value = optional('SOPHIA_VOICE_QUALIFICATION')
  if (value === undefined || value === 'off') return false
  if (value !== 'on') throw new Error('SOPHIA_VOICE_QUALIFICATION is on, off or unset')
  return true
}
/**
 * New owner-runner work (A47, 0092): unset or off refuses new creates and inputs; admit admits them. Either way a
 * qualified owner's Stop is still admitted with all its checks, and the owner keeps reading work already admitted, so
 * turning admissions off never hides admitted, uncertain or settling work, nor takes away its Stop.
 */
function ownerRunnerAdmissionsFromEnv(): 'off' | 'admit' {
  const value = optional('SOPHIA_OWNER_RUNNERS')
  if (value === undefined || value === 'off') return 'off'
  if (value !== 'admit') throw new Error('SOPHIA_OWNER_RUNNERS is off, admit or unset')
  return value
}
function managedExploreAdmissionsFromEnv(): boolean {
  const value = optional('SOPHIA_MANAGED_EXPLORE')
  if (value === undefined || value === 'off') return false
  if (value !== 'on') throw new Error('SOPHIA_MANAGED_EXPLORE is on, off or unset')
  return true
}

function founderBuildHandoffFromEnv(): boolean {
  const value = optional('SOPHIA_FOUNDER_BUILD_HANDOFF')
  if (value === undefined || value === 'off') return false
  if (value !== 'on') throw new Error('SOPHIA_FOUNDER_BUILD_HANDOFF is on, off or unset')
  return true
}

function nativeStaticDesignFromEnv(): boolean {
  const value = optional('SOPHIA_NATIVE_STATIC_DESIGN')
  if (value === undefined || value === 'off') return false
  if (value !== 'on') throw new Error('SOPHIA_NATIVE_STATIC_DESIGN is on, off or unset')
  return true
}

const prototypeAdmission =
  prototypeAuthority && pilot ? await openPrototypeAdmission(pool, prototypeAuthority, pilot) : undefined

const addressedInputs =
  optional('SOPHIA_CONVERSATION_INPUT_ADDRESSING') === 'replay'
    ? 'replay'
    : conversationInputSwitch('SOPHIA_CONVERSATION_INPUT_ADDRESSING')
const creativeFlowLiveWork = creativeFlowLiveWorkFromEnv(optional('SOPHIA_CREATIVE_FLOW_LIVE_WORK'))
const appDeps: AppDeps = {
  pool,
  ...(localCreativeFlow
    ? {
        nativeInteractive: localCreativeFlow.nativeInteractive,
        nativeInteractiveRevision: localCreativeFlow.nativeInteractiveRevision,
        ...('creativeFlowAskSimulation' in localCreativeFlow ? localCreativeFlow : {}),
      }
    : {}),
  ...signedCreativeFlow,
  ...(prototypeAdmission ? { nativeInteractive: true, nativeInteractiveRevision: true } : {}),
  ...(creativeFlowLiveWork ? { creativeFlowLiveWork } : {}),
  logger: true,
  corsOrigins,
  ...(invites ? { invites } : {}),
  mailer: inviteMailer(),
  // The report byte store (SMC-M03, D5): without it the API still starts; stored report bytes answer 503 and inline
  // texts are still read. The retired REST settings stop the start (byteStoreFromEnv).
  byteStore: byteStoreFromEnv(process.env),
  companion: personal.companion,
  conversations: conversationsOn(),
  conversationInputs: Boolean(addressedInputs),
  conversationInputAddressing: addressedInputs,
  conversationInputObservation: conversationInputSwitch('SOPHIA_CONVERSATION_INPUT_OBSERVATION'),
  // Render sets RENDER_GIT_COMMIT; anything but 40 hex is no identity at all (null), never guessed.
  commit: /^[0-9a-f]{40}$/.test(process.env.RENDER_GIT_COMMIT ?? '') ? (process.env.RENDER_GIT_COMMIT ?? null) : null,
  // Voice qualification evidence (A45, 0085): on only by the operator's batch, with 0085 applied.
  voiceQualification: voiceQualificationFromEnv(),
  ownerRunnerAdmissions: ownerRunnerAdmissionsFromEnv(),
  managedExplore: managedExploreAdmissionsFromEnv(),
  managedExploreAccountSnapshot: managedExploreAccountFromEnv(optional('SOPHIA_MANAGED_EXPLORE_ACCOUNT_SNAPSHOT')),
  founderBuildHandoff: founderBuildHandoffFromEnv(),
  nativeStaticDesign: nativeStaticDesignFromEnv(),
  managedExplorePreviewOrigin: optional('SOPHIA_MANAGED_EXPLORE_PREVIEW_ORIGIN'),
  managedExplorePreviewTransport: prototypePreviewTransport(optional('SOPHIA_MANAGED_EXPLORE_PREVIEW_TRANSPORT')),
  ...(mediaBridgeTokenSha256 ? { mediaBridgeTokenSha256 } : {}),
  ...(livekitUrl
    ? { livekit: { url: livekitUrl, apiKey: required('LIVEKIT_API_KEY'), apiSecret: required('LIVEKIT_API_SECRET') } }
    : {}),
  verifyActor: createActorVerifier({
    issuer: required('SUPABASE_JWT_ISSUER'),
    audience: optional('SUPABASE_JWT_AUDIENCE') ?? 'authenticated',
    jwksUrl: optional('SUPABASE_JWKS_URL'),
    secret: optional('SUPABASE_JWT_SECRET'),
  }),
}
const finchWorkReplies = conversationInputSwitch('SOPHIA_CREATIVE_FLOW_FINCH_REPLY')
if (finchWorkReplies && localCreativeFlow && !signedLocalPilot)
  throw new Error('Finch Work replies require signed Creative Flow')
const app =
  localCreativeFlow && !signedLocalPilot ? buildApp(appDeps) : buildSignedApp(appDeps, pilot, finchWorkReplies)
if (prototypeAdmission) registerPrototypeAdmission(app, prototypeAdmission)
if (localCreativeFlow) registerLocalCreativeFlowGuards(app, pool, localCreativeFlow, signedCreativeFlow)

// One shutdown however many signals: app.close waits for the companion's accepted answers (its onClose), then the
// model service and the pool close, then the process ends.
let stopping: Promise<void> | null = null
const shutdown = () =>
  (stopping ??= (async () => {
    await app.close()
    await personal.dispose()
    await pool.end()
    process.exit(0)
  })())
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => void shutdown())

await app.listen(listen)

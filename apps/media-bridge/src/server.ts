// The media bridge process (S1-05A Checkpoint C). It holds the Gemini API key and the media-bridge capability;
// neither is logged, and neither reaches a browser. It needs the API's private base URL, not a public one.
//
//   SOPHIA_SERVICE_URL          the API, e.g. http://127.0.0.1:8787
//   SOPHIA_MEDIA_BRIDGE_TOKEN   the media-bridge capability (the API holds only its SHA-256)
//   GEMINI_API_KEY              Gemini API (never Vertex); only on an authorized execution host
//   SOPHIA_LIVE_MODEL           default gemini-live-1 (gemini-3.8-live until 18 Dec 2026; set it back to roll back)
//   SOPHIA_LIVE_VOICE           Sophia's prebuilt voice name, pinned across models; unset names none (model default)
//   SOPHIA_LIVE_MODE            `rehearse` for local development: no Google call, no key, never live evidence
//   SOPHIA_GUIDE_VERSION        the guide to run: v1.2 (default; adds research) or v1.1 (M01's six operations). The
//                               API must serve the same version's surface; roll the bridge back before the API
//   SOPHIA_BRIDGE_INSTANCE      a name for this host in presence reports (default: the host name); each process adds
//                               a random suffix, so two overlapping processes (a rolling restart) stay distinct and
//                               each must confirm a guest's quiesce request (0013)
//   SOPHIA_LIVE_CAPTIONS        `off` (or false, 0, no; any case) sends the members present no live captions of what
//                               is said aloud (CX-0023); unset, on, true, 1 or yes, they are on. Any other value is
//                               read as off and logged (`bridge.setting_not_understood`). Off, words only cut a
//                               reply, as before. `bridge.start` shows the effective `liveCaptions`
//   SOPHIA_LIVE_SEARCH          `on` (or true, 1, yes) lets Sophia ground answers with Google Search, billed per
//                               search past the free allowance; members get the pages as a sources card. Unset or off,
//                               its default, the setup names no search tool. Never under a voice qualification grant.
//                               Any other value is read as off and logged (`bridge.setting_not_understood`)
//   SOPHIA_VOICE_EVIDENCE       `on` records voice qualification receipts (A45) for an exchange whose assignment names
//                               a grant, while its principal holds the floor, and holds such an exchange to the grant's
//                               bound, reserved on the API (qualification.ts). `off` or unset, its default: nothing of
//                               it runs, what the bridge sends is as before, and an assignment that names a grant is
//                               declined (no provider connection: its spend would have no bound). Any other value stops
//                               the start. `bridge.start` shows it
//   RENDER_GIT_COMMIT           the deployed commit the provider receipts name, when it is 40 hex; otherwise null
//
// One bridge instance serves all rooms: two instances would both join as `sophia` and replace each other.
//
// The guide (src/content/mission-guide/) is loaded and checked before anything else: a missing or altered asset
// stops the process, so a deploy that cannot activate the new guide fails instead of running without it.
import { randomBytes } from 'node:crypto'
import { hostname } from 'node:os'
import { MediaBridge } from './bridge.ts'
import { GUIDE_DIR, guideIdentity, guideVersionOf, loadMissionGuide } from './guide.ts'
import { liveCaptionsSetting } from './captions.ts'
import { liveSearchSetting } from './grounding.ts'
import { connectGeminiLive } from './live-session.ts'
import { commitOf, voiceEvidenceSetting } from './qualification.ts'
import { connectRehearsal, REHEARSAL_BANNER } from './rehearsal.ts'
import { joinLiveKitRoom } from './rtc.ts'
import { httpMediaService } from './service.ts'
import { TOOL_SETS } from './tools.ts'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is required`)
  return value
}

const host = (process.env.SOPHIA_BRIDGE_INSTANCE ?? hostname()).replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 48)
const instance = `${host}-${randomBytes(4).toString('hex')}`

const version = guideVersionOf(process.env.SOPHIA_GUIDE_VERSION)
const guide = loadMissionGuide(TOOL_SETS[version].names, GUIDE_DIR, version)
console.log(JSON.stringify({ at: new Date().toISOString(), event: 'guide.loaded', ...guideIdentity(guide) }))

const captions = liveCaptionsSetting(process.env.SOPHIA_LIVE_CAPTIONS)
if (!captions.understood) {
  console.log(
    JSON.stringify({
      at: new Date().toISOString(),
      event: 'bridge.setting_not_understood',
      name: 'SOPHIA_LIVE_CAPTIONS',
      readAs: 'off',
    }),
  )
}

const search = liveSearchSetting(process.env.SOPHIA_LIVE_SEARCH)
if (!search.understood) {
  console.log(
    JSON.stringify({
      at: new Date().toISOString(),
      event: 'bridge.setting_not_understood',
      name: 'SOPHIA_LIVE_SEARCH',
      readAs: 'off',
    }),
  )
}

// Voice qualification evidence: off unless on, and a value that is neither stops the start (it throws here).
const voiceEvidence = voiceEvidenceSetting(process.env.SOPHIA_VOICE_EVIDENCE)

const rehearse = process.env.SOPHIA_LIVE_MODE === 'rehearse'
const model = rehearse ? 'rehearsal' : (process.env.SOPHIA_LIVE_MODEL ?? 'gemini-live-1')
// Sophia's prebuilt voice, pinned across model changes. Unset or blank: none is named and the model's default speaks.
const voiceName = process.env.SOPHIA_LIVE_VOICE?.trim() || undefined

const bridge = new MediaBridge({
  service: httpMediaService(required('SOPHIA_SERVICE_URL'), required('SOPHIA_MEDIA_BRIDGE_TOKEN')),
  joinRoom: joinLiveKitRoom,
  connectLive: rehearse ? connectRehearsal : connectGeminiLive,
  apiKey: rehearse ? '' : required('GEMINI_API_KEY'),
  model,
  ...(voiceName === undefined ? {} : { voiceName }),
  guide,
  bridgeInstanceId: instance,
  liveCaptions: captions.on,
  liveSearch: search.on,
  voiceEvidence,
  bridgeCommit: commitOf(process.env.RENDER_GIT_COMMIT),
  now: Date.now,
  log: (event, detail) => console.log(JSON.stringify({ at: new Date().toISOString(), event, ...detail })),
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    bridge.stop().then(
      () => process.exit(0),
      () => process.exit(1),
    )
  })
}

console.log(
  JSON.stringify({
    event: 'bridge.start',
    instance,
    model,
    voice: voiceName ?? 'model default',
    liveCaptions: captions.on,
    liveSearch: search.on,
    voiceEvidence,
    ...(rehearse ? { banner: REHEARSAL_BANNER } : {}),
  }),
)
await bridge.run()

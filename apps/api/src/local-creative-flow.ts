import { isIP } from 'node:net'
import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import {
  RESEARCH_SENDER_TURN_PRESENT,
  RESEARCH_SENDER_TURN_ROUTINE,
  RESEARCH_SENDER_TURN_SIGNATURE,
  withoutActor,
} from '@sophia/persistence'
import type { AppDeps } from './app.ts'
import { parseOrigins } from './cors.ts'
import {
  meteredResearchCatalog,
  researchRecoveryRoutineIdentity,
  type SignedCreativeFlow,
} from './signed-creative-flow.ts'

type Env = Readonly<Record<string, string | undefined>>
type Listen = { host: string; port: number }

const FINCH_NATIVE_PROFILE = {
  nativeInteractive: true,
  nativeInteractiveRevision: true,
} as const satisfies Partial<AppDeps>

const FINCH_PILOT_PROFILE = {
  ...FINCH_NATIVE_PROFILE,
  signedPrototypePilot: true,
} as const

const FINCH_PROFILE = {
  ...FINCH_NATIVE_PROFILE,
  syntheticSourceBoundWork: true,
  creativeFlowResourceSimulation: true,
  creativeFlowAskSimulation: true,
} as const satisfies Partial<AppDeps>

type LocalCreativeFlowProfile = typeof FINCH_PROFILE | typeof FINCH_NATIVE_PROFILE | typeof FINCH_PILOT_PROFILE

const FINCH_MODES = new Map<string, LocalCreativeFlowProfile>([
  ['finch-v1', FINCH_PROFILE],
  ['finch-native-v1', FINCH_NATIVE_PROFILE],
  ['finch-pilot-v1', FINCH_PILOT_PROFILE],
])

const HOSTING_MARKERS = [
  'RENDER',
  'RENDER_SERVICE_ID',
  'RENDER_EXTERNAL_URL',
  'RENDER_GIT_COMMIT',
  'VERCEL',
  'VERCEL_ENV',
  'VERCEL_URL',
  'FLY_APP_NAME',
  'RAILWAY_ENVIRONMENT',
  'K_SERVICE',
]

const AMBIENT_SETTINGS = [
  'RESEND_API_KEY',
  'SOPHIA_COMPANION',
  'SOPHIA_PERSONAL_COMPANION',
  'SOPHIA_WORKER_DATABASE_URL',
  'SOPHIA_ASSEMBLER_DATABASE_URL',
  'SOPHIA_SERVICE_URL',
  'SOPHIA_RUNTIME_TOKEN',
  'SOPHIA_MEDIA_BRIDGE_TOKEN',
  'SOPHIA_MEDIA_BRIDGE_TOKEN_SHA256',
  'PAPERCLIP_ORIGIN',
  'PAPERCLIP_INTEGRATION_TOKEN',
  'SOPHIA_COORDINATION_SIGNING_KEY',
  'PGHOST',
  'PGHOSTADDR',
  'PGPORT',
  'PGDATABASE',
  'PGUSER',
  'PGPASSWORD',
  'PGPASSFILE',
  'PGSERVICE',
  'PGSERVICEFILE',
  'PGOPTIONS',
  'PGSSLMODE',
  'PGSSLROOTCERT',
  'PGSSLCERT',
  'PGSSLKEY',
]

const AMBIENT_NETWORK =
  /^(?:HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NODE_USE_ENV_PROXY|SOPHIA_STORAGE_.+|SOPHIA_MANAGED_EXPLORE_OPENAI_.+|(?:OPENAI|ANTHROPIC|GOOGLE|GEMINI|DEEPSEEK|MISTRAL|OPENROUTER)(?:_\w+)?_API_KEY)$/i

const loopbackIp = (host: string) => host === '::1' || (isIP(host) === 4 && host.startsWith('127.'))
const loopbackUrlIp = (host: string) => host === '[::1]' || loopbackIp(host)
const localHttp = (url: URL) => url.protocol === 'http:' || url.protocol === 'https:'

function invalid(reason: string): never {
  throw new Error('SOPHIA_LOCAL_CREATIVE_FLOW ' + reason)
}

function urlFor(name: string, value: string | undefined): URL {
  // URL.canParse lets us report the setting name without placing credentials or URL contents in an error.
  if (!value || !URL.canParse(value)) invalid('requires a valid ' + name)
  return new URL(value)
}

function localOrigin(name: string, value: string, protocol?: 'https:'): URL {
  const url = urlFor(name, value)
  if (
    !localHttp(url) ||
    (protocol !== undefined && url.protocol !== protocol) ||
    (url.hostname !== 'localhost' && !loopbackUrlIp(url.hostname)) ||
    url.origin !== value
  )
    invalid('requires a loopback origin for ' + name)
  return url
}

function assertDatabaseUrl(value: string | undefined): void {
  const url = urlFor('SOPHIA_API_DATABASE_URL', value)
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !loopbackUrlIp(url.hostname) ||
    !url.port ||
    Number(url.port) === 0 ||
    !url.username ||
    !url.password ||
    !/^\/[A-Za-z0-9_-]+$/.test(url.pathname) ||
    url.href.includes('#') ||
    (url.href.includes('?') && url.search !== '?sslmode=disable')
  )
    invalid('requires an explicit TCP loopback Postgres URL with an API login and database')
}

function assertAuth(read: (name: string) => string | undefined): void {
  const issuer = read('SUPABASE_JWT_ISSUER')
  const url = urlFor('SUPABASE_JWT_ISSUER', issuer)
  if (!localHttp(url) || !loopbackUrlIp(url.hostname) || issuer !== url.origin + '/auth/v1')
    invalid('requires a literal loopback SUPABASE_JWT_ISSUER ending in /auth/v1')
  const jwks = read('SUPABASE_JWKS_URL')
  const secret = read('SUPABASE_JWT_SECRET')
  // jose does not follow JWKS redirects. The URL is pinned to the issuer's own local endpoint.
  if (jwks) {
    if (secret || jwks !== issuer + '/.well-known/jwks.json')
      invalid('requires the issuer’s local JWKS and no HS256 secret')
  } else if (!secret || Buffer.byteLength(secret) < 32) {
    invalid('requires a disposable SUPABASE_JWT_SECRET of at least 32 bytes or the issuer’s local JWKS')
  }
}

function assertOrigins(read: (name: string) => string | undefined, listen: Listen): void {
  const origins = parseOrigins(read('STUDIO_ORIGINS'))
  const studioHosts = origins.map((origin) => localOrigin('STUDIO_ORIGINS', origin).hostname)
  for (const name of ['STUDIO_URL', 'SOPHIA_MANAGED_EXPLORE_STUDIO_ORIGIN']) {
    const value = read(name)
    if (value !== undefined && !origins.includes(value)) invalid(name + ' must be listed in STUDIO_ORIGINS')
  }
  const preview = read('SOPHIA_MANAGED_EXPLORE_PREVIEW_ORIGIN')
  if (preview) {
    const host = localOrigin('SOPHIA_MANAGED_EXPLORE_PREVIEW_ORIGIN', preview, 'https:').hostname
    if (host === (listen.host === '::1' ? '[::1]' : listen.host) || studioHosts.includes(host))
      invalid('requires a preview hostname distinct from the Studio and API')
  }
}

function assertLocalLiveKit(read: (name: string) => string | undefined): void {
  const livekit = read('LIVEKIT_URL')
  if (livekit) {
    const url = urlFor('LIVEKIT_URL', livekit)
    if (
      (!localHttp(url) && url.protocol !== 'ws:' && url.protocol !== 'wss:') ||
      !loopbackUrlIp(url.hostname) ||
      livekit !== url.origin
    )
      invalid('requires a literal loopback LIVEKIT_URL origin')
  } else if (read('LIVEKIT_API_KEY') || read('LIVEKIT_API_SECRET')) {
    invalid('requires a literal loopback LIVEKIT_URL with LiveKit credentials')
  }
}

function assertIsolatedEnvironment(env: Env, read: (name: string) => string | undefined): void {
  const environment = read('NODE_ENV')
  if (
    (environment !== undefined && environment !== 'development' && environment !== 'test') ||
    HOSTING_MARKERS.some(read)
  )
    invalid('requires a local development or test process')

  const ambient = AMBIENT_SETTINGS.find(read) ?? Object.keys(env).find((key) => AMBIENT_NETWORK.test(key) && read(key))
  if (ambient) invalid('cannot be used with ' + ambient)
  for (const name of ['SOPHIA_MANAGED_EXPLORE_WORKER', 'SOPHIA_OWNER_RUNNER_DISPATCH', 'SOPHIA_OWNER_RUNNERS']) {
    const value = read(name)
    if (value && value !== 'off') invalid('cannot be used with enabled ' + name)
  }
}

/** Validate every configured boundary before creating the pool or the app. */
export function localCreativeFlowFromEnv(env: Env, listen: Listen): LocalCreativeFlowProfile | undefined {
  const read = (name: string) => env[name]?.trim() || undefined
  const mode = read('SOPHIA_LOCAL_CREATIVE_FLOW')
  if (!mode || mode === 'off') return undefined
  const profile = FINCH_MODES.get(mode)
  if (!profile) invalid('must be finch-v1, finch-native-v1, finch-pilot-v1, off or unset')

  assertIsolatedEnvironment(env, read)
  if (!loopbackIp(listen.host) || !Number.isInteger(listen.port) || listen.port < 0 || listen.port > 65535)
    invalid('requires a literal loopback HOST and a valid PORT')
  if (read('SOPHIA_CONVERSATIONS') !== 'on' || read('SOPHIA_CONVERSATION_INPUT_ADDRESSING') !== 'on')
    invalid('requires SOPHIA_CONVERSATIONS=on and SOPHIA_CONVERSATION_INPUT_ADDRESSING=on')

  assertDatabaseUrl(read('SOPHIA_API_DATABASE_URL'))
  assertAuth(read)
  assertOrigins(read, listen)
  assertLocalLiveKit(read)
  return profile
}

// The historical routine/trigger pins come from the 0193 fixed-assembly activation check.
// The catalog fingerprints bind the entire scoped installation under search_path=pg_catalog.
// Each accepted profile comes from a disposable migration fixture and requires no migration ledger.
const FINCH_0211_FINGERPRINTS = {
  routines: '09b896bfda1b2cdfa8c7244d80e527785d984385edccf6fbb5b0635510535ec9',
  relations: '0752f8d6d51fa314bf484127498347f6ec7c1871566262374857227216dc3d21',
  columns: 'f7beecd05a62d239a6a589bda622f6099393e0297e68e73dc3720cc4fa07a3db',
  constraints: 'c97c4ff7a954f67571db6dd7bcfc2c04ad090c9c43c122c43e48182d2bd011b0',
  indexes: 'e4cdc018c2df19e609669a4769fef749ea2142b50394ab26d053d0b5bb34e873',
  policies: '02bb6e728fac3194c8efb1ef17b036f8bc5e9a734061d51928c7c865ae6483b6',
  triggers: '2d71f9fe5075e00b48b3460f3d8c2cca85b09feeaae915ddcce478c437f8f322',
} as const

const FINCH_CATALOG_PROFILES = [
  {
    version: '0193',
    fingerprints: {
      routines: '9aad96bea3e3a22621e7f5203c7a5e05d96cc6550773ceea4f21563623a4459f',
      relations: 'f98899c791c617ce6f5a45a265a24eff122b43159fce83808059b0a7c3a76dfd',
      columns: 'b955f7e0c03c8e395a97db78573260fbfadd0fae6d313af07eafad8055555e88',
      constraints: '428e63a8914c47d7329e3d499a21d201087c0cb0c5e15b9623ff67080e565722',
      indexes: 'ea0ea41f32e45b4c38726e50bd8cb0b734d75c759dfe82614922bf3781286e25',
      policies: '79d6e2883406b728fd5c40247142b4c2fedcd6969f0dc869a3f95d43596ad6c0',
      triggers: 'dc9750fff827edf119e0824266a8ae39fde7407fdfc67d43be9a6e62e62e0015',
    },
  },
  {
    version: '0200',
    fingerprints: {
      routines: '5609056956e83e123a3d772ef6d60f4506e05998b997eff553880d58aad852a7',
      relations: '2da3529ef02906e215abaa8f174b47bcc640f4b4b2931b770b92dfbf8b8c5baf',
      columns: '87a1804661d30734aa72027a2e7497e498b6d9477d19528c02a6642f4d24f4f0',
      constraints: '4175218755204e13911d561ebf0a91b7c7471675aef260addebf5bafbee1e8d5',
      indexes: '29521d50921643ab404807d57ecd823b8f2571c3d2e18c5ccac4f9021a8bdb95',
      policies: '79d6e2883406b728fd5c40247142b4c2fedcd6969f0dc869a3f95d43596ad6c0',
      triggers: 'c4616cc7f955fd10d01b6fc55604c36733674fd69fbf535b058c95765f9221da',
    },
  },
  {
    version: '0201',
    fingerprints: {
      routines: '1eae5f98ef68b88b25a66b2045a8ca828b3c77aff0f371b67e996a942ff1a6bb',
      relations: 'acc39fabeabaf4b47a8d95e9c66d34c78056c6fbe71cf803ac5e713ef25e6757',
      columns: 'dcd63b7c0ebcf290f08f9b5345e739324ab1ff2b7b58b34e8d0e6bb64a65f747',
      constraints: '8eb690ae7cc19748c52d9fd0ecd48966d871492cf77238a3f86928f0dcfc60aa',
      indexes: '9ade0360719b5a9a20c78255af675886609fce847fe6185c73a055eb921eaeb6',
      policies: '79d6e2883406b728fd5c40247142b4c2fedcd6969f0dc869a3f95d43596ad6c0',
      triggers: '424842b8e0aecc7500ec8f8ae20728cf59dfb8d23c3637d75796d0c20b2f8294',
    },
  },
  {
    version: '0202',
    fingerprints: {
      routines: 'e9e63f06cdf96b523efe1a03b2b9aec54b031d17e2571d619d2e92886b155522',
      relations: 'acc39fabeabaf4b47a8d95e9c66d34c78056c6fbe71cf803ac5e713ef25e6757',
      columns: '0b2099f2cffbce7a33dd9ca2dcb7a4be321bd32a881f45f9bcd03b107bf6cb2a',
      constraints: 'd9380a7854bcc9800e24d5c517dec03e51371bfdcfb9ea7c713746533856988c',
      indexes: '9ade0360719b5a9a20c78255af675886609fce847fe6185c73a055eb921eaeb6',
      policies: '79d6e2883406b728fd5c40247142b4c2fedcd6969f0dc869a3f95d43596ad6c0',
      triggers: '424842b8e0aecc7500ec8f8ae20728cf59dfb8d23c3637d75796d0c20b2f8294',
    },
  },
  {
    version: '0203',
    fingerprints: {
      routines: '71cd700230e459754d58de1ba444b26b7e1cf3fc584533bacd437b5813075263',
      relations: 'ccf073580843857e35fbeaf622ec95e4189d4970f1aa79404d51c2dbeeedb989',
      columns: 'b5377f3e95cf8a3d05694bd2c83a210ebeabc4c1bd32ac6eeac14214fa846c87',
      constraints: '1f0a4d27f0b025b712f9402bf11623e68a28eb5a4600185a36c81c1d1f3424bc',
      indexes: '574cfbd401956addf8c7a3a0c131353bf0997dc43a2e4721bff9d141bf261efd',
      policies: '79d6e2883406b728fd5c40247142b4c2fedcd6969f0dc869a3f95d43596ad6c0',
      triggers: 'fd298c6bbd4c5bfb580cb32daa2f15ec848d2b363c501ff2ec7d69dffa832d68',
    },
  },
  {
    version: '0204',
    fingerprints: {
      routines: '8b36154d3988128551bc1c33e769d10725036a6c16c5e7af5795b9df09f5fde5',
      relations: 'f4c47d31cd393dbb238ffabdc2a951858e39cbbfd68c8d8d6621fbc618b8e3fc',
      columns: 'd0ef8dcd0768b2a5cf5788805be21f64f9b37d2ce5b6fc270f5432021f4f817f',
      constraints: 'e064d8491599592814ebb40e1e1fd48b64a7cc47d51c956f54c13ffe224739d4',
      indexes: '4a3de159925e4cfddb58174244baee043b8a82a3a3f3967a8b6d48a0d2e076a5',
      policies: '79d6e2883406b728fd5c40247142b4c2fedcd6969f0dc869a3f95d43596ad6c0',
      triggers: '2fc68786282f5cfc47ab6741e0a33a02788bbab41297f1280035d4897fa05488',
    },
  },
  {
    version: '0205',
    fingerprints: {
      routines: '2edadb735e402e27caf26a912e14a6f951cb419a289ab63b48edddff3fd265a2',
      relations: 'bd04b5432a925c114075116cca0171eef9a4d1c97db8188e6fddab5385e7da8c',
      columns: '5c4df74b03eb07fd35845e63197800a9134e0b7ee09852f81aa502275ef54c5d',
      constraints: 'ec39b8352fa43bf0d2f3c732c8b2a4d03a1d27b389b478cf91be740ce7b66d2f',
      indexes: '2cc30f90a04bab3991a0a61aa8ffa369f2cb4465781cfd52b581fed21c5d4b59',
      policies: '02bb6e728fac3194c8efb1ef17b036f8bc5e9a734061d51928c7c865ae6483b6',
      triggers: 'c0a02cde39fd5dad2529bb4ebca5e77185a6c1e2caa7273b6e975a8610704d54',
    },
  },
  {
    version: '0206',
    fingerprints: {
      routines: '810f146d8eb749a87645e7a1a102a36908b531fb4cc66404afa0b553cd163169',
      relations: 'bd04b5432a925c114075116cca0171eef9a4d1c97db8188e6fddab5385e7da8c',
      columns: '5c4df74b03eb07fd35845e63197800a9134e0b7ee09852f81aa502275ef54c5d',
      constraints: 'ec39b8352fa43bf0d2f3c732c8b2a4d03a1d27b389b478cf91be740ce7b66d2f',
      indexes: '2cc30f90a04bab3991a0a61aa8ffa369f2cb4465781cfd52b581fed21c5d4b59',
      policies: '02bb6e728fac3194c8efb1ef17b036f8bc5e9a734061d51928c7c865ae6483b6',
      triggers: 'c0a02cde39fd5dad2529bb4ebca5e77185a6c1e2caa7273b6e975a8610704d54',
    },
  },
  {
    version: '0208',
    fingerprints: {
      routines: '493453454b73344811ea739d36d97859d0c547a867c1ae1907f85d180f7981ad',
      relations: 'bd04b5432a925c114075116cca0171eef9a4d1c97db8188e6fddab5385e7da8c',
      columns: '5c4df74b03eb07fd35845e63197800a9134e0b7ee09852f81aa502275ef54c5d',
      constraints: 'ec39b8352fa43bf0d2f3c732c8b2a4d03a1d27b389b478cf91be740ce7b66d2f',
      indexes: '2cc30f90a04bab3991a0a61aa8ffa369f2cb4465781cfd52b581fed21c5d4b59',
      policies: '02bb6e728fac3194c8efb1ef17b036f8bc5e9a734061d51928c7c865ae6483b6',
      triggers: 'c0a02cde39fd5dad2529bb4ebca5e77185a6c1e2caa7273b6e975a8610704d54',
    },
  },
  {
    version: '0210',
    fingerprints: {
      routines: 'bb102ef8d64b55854c8c65502d0f0bccc5bfa8083bccab703ca688095694971a',
      relations: 'bb5a1466fb53d693c8c65bedfe90abf1b2d1ff50af01b9893daffb03d4cfc57f',
      columns: 'b8aef553681a15026030603fe67bb27210301b7d063d32662cee12bbe48efc42',
      constraints: 'a36da338d1ba5568eb76fbb2ce777056afc505814158a8330d4624d31ad4a50f',
      indexes: '6e8c8da2410f9b4cfec7ad06ca4ec70892f7d904e62af17dc3bb4c445167cfbc',
      policies: '02bb6e728fac3194c8efb1ef17b036f8bc5e9a734061d51928c7c865ae6483b6',
      triggers: '9411fdc39e57c9cb0f61b812ab19d9209e45b9d11886e81fc89b7954662a6542',
    },
  },
  { version: '0211', fingerprints: FINCH_0211_FINGERPRINTS },

  // 0212 adds one routine. Fingerprint its full definition and ACL separately from the 0211 sections.
  {
    version: '0212',
    fingerprints: {
      ...FINCH_0211_FINGERPRINTS,
      research_sender_turn: 'c3f1cdffab388dbda41320db79c7d665ff09f76379bae42598cc28a73ded68bc',
    },
  },
] as const

// Measured on 17.6. All other sections match the corresponding PG16 pins.
// Keep the full relation digest, including the owner MAINTAIN entry and its grant-option bit.
const FINCH_0211_PG17_6_RELATIONS = 'c00febe61b60971cfd8d75f34a10d9438866e9dec89323fa93ed4c611e4b74a6'
const FINCH_PG17_6_RELATIONS: Readonly<Record<(typeof FINCH_CATALOG_PROFILES)[number]['version'], string>> = {
  '0193': '7e9fcfe3736eb53b6394618fa238cd977eeeb21878c4d9f0e4239ad8591c55f2',
  '0200': 'f992631f96351ff71e60f056570a4e2a3d1e2acf3c5a516da9f58e10db829cab',
  '0201': '42e81890afbf2d4a3a38ae47e4a5d086bf0ba18782e9c9b4d947e4c4e1f0dcda',
  '0202': '42e81890afbf2d4a3a38ae47e4a5d086bf0ba18782e9c9b4d947e4c4e1f0dcda',
  '0203': '1614bdbc8c256dd5fa38ca16a2db47ebe916f6e2ab21842a3ae614391ff8b359',
  '0204': '7d6fe621f219d270fc8ef9753af680a7a1c6f804c58a0d1bd1d6d846aa25b7d0',
  '0205': '882a6c9d334aa70f1c9026a571023b7d16be5a1c8a78dc47f3719985bc6e973a',
  '0206': '882a6c9d334aa70f1c9026a571023b7d16be5a1c8a78dc47f3719985bc6e973a',
  '0208': '882a6c9d334aa70f1c9026a571023b7d16be5a1c8a78dc47f3719985bc6e973a',
  '0210': 'be77a4a174f0415833ef8b1c112fe2324fb93877d06748df480df04806161253',
  '0211': FINCH_0211_PG17_6_RELATIONS,
  '0212': FINCH_0211_PG17_6_RELATIONS,
}
const FINCH_PG16_CATALOG = FINCH_CATALOG_PROFILES.map((profile) => ({
  ...profile,
  min_server_version: 160000,
  max_server_version: 169999,
}))
const FINCH_VERSIONED_CATALOG = [
  ...FINCH_PG16_CATALOG,
  ...FINCH_CATALOG_PROFILES.map(({ version, fingerprints }) => ({
    version,
    fingerprints: { ...fingerprints, relations: FINCH_PG17_6_RELATIONS[version] },
    min_server_version: 170006,
    max_server_version: 170006,
  })),
]
const FINCH_CATALOG_PINS = JSON.stringify(FINCH_VERSIONED_CATALOG)

const FINCH_DATABASE = `WITH required_routine(signature,digest,api) AS (VALUES
  ('sophia.conversation_delivery_ineligible(sophia.outbox)','2ed7a565e6a38579f9c9ed0d795418b3',false),
  ('sophia.conversation_execution_claim(uuid,uuid,text,bigint)','a370b855578f3d6395595c895e05a403',false),
  ('sophia.conversation_execution_go(uuid,uuid,text,bigint)','6d38a9d46246231785a84f38d0597566',false),
  ('sophia.runtime_conversation_reserve(bytea,text,text,jsonb)','195fbb6da9cd5412f899b6a24e474656',true),
  ('sophia.conversation_dispatch_provenance_kept()','53a177e70c458eb6745b76e078201f0d',false),
  ('sophia.conversation_ledger_kept()','2a2b06be214b6137257fec5135d37951',false),
  ('sophia.conversation_mark_uncertain(uuid,uuid)','f8ed4fc4ff54b15eaaefd488bfbb6598',false),
  ('sophia.conversation_settle(uuid,uuid,integer,jsonb)','a6b06ec9a6516010d30a97582c1a7f45',false),
  ('sophia.change_creative_flow_resource_selection(uuid,uuid,text,text)','04beb7192904c39517dd8f2bd4dc1ff3',true),
  ('sophia.claim_creative_flow(uuid,uuid,text)','2185c5e6dd69fa27866a5d1bc389f790',false),
  ('sophia.claim_creative_flow(uuid,uuid)','c5d42af21f92cb4f3019850abc79dc76',false),
  ('sophia.conversation_reserve(uuid,uuid,integer,jsonb)','95f63cb81efc5f7ef720edc7143f7509',false),
  ('sophia.creative_flow_ask_grant(sophia.creative_flow_operations,sophia.creative_flow_resources)','72e126e5047297f0f5c52b1af8737c54',false),
  ('sophia.creative_flow_ask_terms(sophia.creative_flow_operations,sophia.creative_flow_resources)','0b0e216cb702105a6fdc9e61b5322a5b',false),
  ('sophia.creative_flow_check_simulation(sophia.creative_flow_operations)','f8a793190b830e7c4013ceb5b93fc1e5',false),
  ('sophia.creative_flow_check_work_command(sophia.runtime_commands,uuid)','300481c5196a6a65ba2de9d66b625211',false),
  ('sophia.creative_flow_committed(uuid)','c9c0235e6fa8654235ab3c7ce4373d02',false),
  ('sophia.creative_flow_current_simulation(uuid,uuid,text)','3ada69dcc352499f91ca0c3491170407',false),
  ('sophia.creative_flow_delivery_denial(uuid,uuid)','6e2cb21df54575bc2c90bd076281a046',false),
  ('sophia.creative_flow_end_simulation_without_call()','78cd4fef9760c41cd483b9aa372e2053',false),
  ('sophia.creative_flow_expiry(text)','c5895d8fa90ee13e76cf42508177d2f9',false),
  ('sophia.creative_flow_fence_simulation_dispatch()','b389acad6f0ba76586dfe11524aacd2e',false),
  ('sophia.creative_flow_fence_simulation_reservation()','9a8fe45c1fec2cc5d83bffed99554dbe',false),
  ('sophia.creative_flow_funding_denial(sophia.creative_flow_resources,timestamp with time zone)','0df4d70480dfd248efdd5f1b30ad474c',false),
  ('sophia.creative_flow_knowledge_binding_current(sophia.conversation_replies,sophia.conversation_source_bound_replies,sophia.conversation_grants)','b9f378bfad0a0e36119812936be07c39',false),
  ('sophia.creative_flow_knowledge_reads(uuid,uuid)','d9db973f9463054b333090719c9b236c',false),
  ('sophia.creative_flow_limit_denial(sophia.creative_flow_resources,bigint,bigint)','97ef1ef05df9eef222066a0b12e48a03',false),
  ('sophia.creative_flow_lock_budget()','3d0ff5ff01941f318412e4bef784e929',false),
  ('sophia.creative_flow_note_simulation_reservation()','38fab9d8858695e7452d78b9e3014b79',false),
  ('sophia.creative_flow_private_route(text,text)','81a0d44e7762006e9b82503c654feddc',false),
  ('sophia.creative_flow_receipt(sophia.creative_flow_operations,text)','425b51d4574a4a8a44697410bc26c1b5',false),
  ('sophia.creative_flow_reply_matches(sophia.creative_flow_operations)','19d6ebabdb6acf79d0a1e8e15fb849fd',false),
  ('sophia.creative_flow_resource_immutable()','00c83651935915c49af7a1311bc236d6',false),
  ('sophia.creative_flow_simulated_status(sophia.creative_flow_resources,sophia.api_accounts,timestamp with time zone)','60af6c68760d7b0b15904d8087126118',false),
  ('sophia.creative_flow_simulation_artifact()','88b0a6079d92ccb58a36a5c0667883b0',false),
  ('sophia.creative_flow_simulation_grant(sophia.creative_flow_resources)','423d6f4e689c7c166a078d8bef67fdbd',false),
  ('sophia.creative_flow_simulation_time_current(sophia.creative_flow_resources,sophia.conversation_grants)','6d674c04c043705b4d67548778cacde0',false),
  ('sophia.finish_creative_flow(uuid,uuid,text,bigint)','9bec3008b3523eb7bc0cd48d997b45e9',false),
  ('sophia.prepare_knowledge_only_work(uuid,text)','226ced2cd85847f5757c72b09e6165fe',true),
  ('sophia.prepare_knowledge_only_work(uuid)','aa2dc581700c1412910ef2b856e82193',true),
  ('sophia.queue_creative_flow(uuid,text,jsonb)','4e2a7fc2ce60437462cbc402e5306ccc',false),
  ('sophia.read_creative_flow_resource_selection(uuid)','17ac114b9ed20c99a6d73389064c96f8',true),
  ('sophia.read_creative_flow_resource(uuid,uuid)','e00ed5f0daeb49fb9be5d81eb73ca3c9',false),
  ('sophia.read_creative_flow(uuid,text)','da7409375deb2737ea3f027ffc33a324',false),
  ('sophia.send_creative_flow_simulated_ask(uuid,text,text,text,text)','4326b6331324343e1a6011ab0eca7bea',true),
  ('sophia.source_bound_work_eligible(sophia.conversation_replies,sophia.conversation_source_bound_replies)','eba035742c0d66a7e09978acbf353e92',false)
), required_trigger(name,relation,digest) AS (VALUES
  ('conversation_dispatch_provenance_kept','sophia.conversation_dispatch_provenance','dda1a3fe1b75e1961d2a6a09cc8f449b'),
  ('conversation_dispatch_provenance_not_truncated','sophia.conversation_dispatch_provenance','7a7382faa9507faac719777cd47aff02'),
  ('creative_flow_simulation_dispatch','sophia.conversation_dispatch_provenance','d90bac293400eb2b39c3db70bc24ede4'),
  ('conversation_context_reply_scrub','sophia.conversation_replies','6bda093a3c0804feb7c43bd07156dd4e'),
  ('creative_flow_simulation_end','sophia.conversation_replies','415a142d4778ae5a829955fd453238d9'),
  ('conversation_ledger_tables_kept','sophia.conversation_reservations','d55d5937868a06df7a64e8a872f98fe3'),
  ('conversation_reservations_kept','sophia.conversation_reservations','eede0cb30da07416c6e092894f6ec09d'),
  ('creative_flow_simulation_reserve','sophia.conversation_reservations','a1f597d9a65e96393a145901da5bb664'),
  ('creative_flow_simulation_settle','sophia.conversation_reservations','27a0d7c8a3643fc0ee0edb2372a18af6'),
  ('creative_flow_resource_immutable','sophia.creative_flow_resources','5ad079bbd25303f994be82ea447f486e')
), private_relation(relation) AS (VALUES
  ('sophia.creative_flow_budget'),
  ('sophia.creative_flow_resources'),
  ('sophia.creative_flow_operations'),
  ('sophia.creative_flow_simulated_resources'),
  ('sophia.creative_flow_resource_selections'),
  ('sophia.creative_flow_knowledge_terms'),
  ('sophia.creative_flow_private_executors')
), sophia_namespace AS (
  SELECT oid,nspowner,nspacl FROM pg_namespace WHERE nspname='sophia'
), sourced_explore_profile AS (
   SELECT (EXISTS(SELECT FROM pg_class c WHERE c.relnamespace=to_regnamespace('sophia')
               AND (starts_with(c.relname,'native_sourced_explore_')
                    OR c.relname IN ('managed_explore_session_number','managed_explore_one_native_alternative')))
    OR EXISTS(SELECT FROM pg_attribute a WHERE NOT a.attisdropped AND (
                (a.attrelid=to_regclass('sophia.managed_explore_versions') AND a.attname='comparison_run_id')
                OR (a.attrelid=to_regclass('sophia.managed_explore_direction_evidence')
                    AND (a.attname IN ('native_run_id','citation_source_id') OR (a.attname='turn_id' AND NOT a.attnotnull)))))
    OR (to_regclass('sophia.managed_explore_versions') IS NOT NULL AND NOT EXISTS(
        SELECT FROM pg_constraint k WHERE k.conrelid=to_regclass('sophia.managed_explore_versions')
         AND k.conname='managed_explore_versions_project_id_session_id_number_key'))
    OR EXISTS(SELECT FROM pg_proc p WHERE p.pronamespace=to_regnamespace('sophia') AND (
               position('native_sourced_explore' IN p.proname)>0
               OR (p.proname IN ('runtime_native_interactive_result','managed_explore_version_entry',
                    'managed_explore_session_source_allowed','read_sourced_explore_pair','read_managed_explore_session')
                   AND p.prosrc ~ 'native_sourced_explore_|comparison_run_id|citation_source_id')))) AS present
), sourced_eligibility_profile AS (
  SELECT EXISTS(SELECT FROM pg_proc p WHERE p.pronamespace=to_regnamespace('sophia')
    AND (position('native_sourced_explore_eligibility' IN p.proname)>0
          OR md5(p.prosrc)='41dcae4a5ea5a404382b803d79e764cd')) AS present
), metered_research_profile AS (
  SELECT (to_regclass('sophia.creative_flow_research_meter_policies') IS NOT NULL
    OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=to_regclass('sophia.creative_flow_research_sends')
      AND NOT a.attisdropped AND a.attname IN ('policy_sha256','request_sha256','request_bytes','input_cap','output_cap',
        'bound_micros','metered_response','metered_cost_micros'))
    OR EXISTS(SELECT FROM pg_proc p WHERE p.pronamespace=to_regnamespace('sophia') AND (
      p.proname ~ 'creative_flow_research_meter|creative_flow_research_require_metered_'
      OR md5(p.prosrc) IN ('9e979d159cdf71775b90bc1544c21594','0fce77abf790f7d6cc322a76217c92e7')
      OR (p.proname IN ('claim_creative_flow_research_model_send','end_research_reservation','creative_flow_research_settlement_guard',
            'runtime_research_context','close_creative_flow_research')
        AND p.prosrc ~ 'requires a metered claim|creative_flow_research_require_metered_|metered_response')))) AS present
), metered_finch_profile AS (
  SELECT (EXISTS(SELECT FROM pg_class c JOIN sophia_namespace n ON n.oid=c.relnamespace
    WHERE starts_with(c.relname,'creative_flow_finch_'))
    OR EXISTS(SELECT FROM pg_proc p JOIN sophia_namespace n ON n.oid=p.pronamespace
      WHERE position('creative_flow_finch_' IN p.proname)>0)
    OR EXISTS(SELECT FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
      JOIN sophia_namespace n ON n.oid=c.relnamespace WHERE starts_with(t.tgname,'creative_flow_finch_'))) AS present
), ask_delivery_profile AS (
  SELECT to_regprocedure('sophia.resolve_creative_flow_ask_delivery(uuid,uuid,uuid,uuid,text,uuid,text)') IS NOT NULL AS present
), research_sender_turn_profile AS (
  SELECT ${RESEARCH_SENDER_TURN_PRESENT} AS present
), scoped_relation AS (
  SELECT c.*,n.nspowner FROM pg_class c JOIN sophia_namespace n ON c.relnamespace=n.oid
  WHERE c.relkind NOT IN ('i','I') AND (
    starts_with(c.relname,'creative_flow_') OR c.relname IN (
      'api_accounts','api_connections','conversation_dispatch_provenance','conversation_grant_subjects',
      'conversation_grants','conversation_replies','conversation_reservations','conversation_source_bound_replies',
      'jobs','managed_explore_direction_evidence','managed_explore_preview_permits',
      'managed_explore_sourced_preview_scopes','research_allowances','research_reservations',
      'runtime_commands','source_objects'
    ) OR ((SELECT present FROM sourced_explore_profile) AND (
      starts_with(c.relname,'native_sourced_explore_') OR c.relname='managed_explore_versions'
    )) OR ((SELECT present FROM sourced_eligibility_profile) AND c.relname IN (
      'native_interactive_budgets','native_interactive_grants','native_interactive_source_releases'
    )) OR ((SELECT present FROM metered_finch_profile) AND c.relname IN (
      'goals','native_interactive_revisions','native_interactive_runs','project_members','projects',
      'runtime_instances','runtime_receipts'
    ))
  )
), scoped_routine AS (
  SELECT p.*,n.nspowner FROM pg_proc p JOIN sophia_namespace n ON p.pronamespace=n.oid
  WHERE position('creative_flow' IN p.proname)>0
    -- Include renamed copies of the final and superseded resolver bodies in the fingerprint.
    OR md5(p.prosrc) IN ('3791409294953febf4c560de071f2c72','ef3dcff69532dc309ec9affc563b5444')
    OR (${researchRecoveryRoutineIdentity})
    OR ${RESEARCH_SENDER_TURN_ROUTINE}
    -- Bind the 0211 mailbox entry points even under the older profiles, including renamed copies.
    OR p.proname IN ('start_work_research_delivery','stage_work_research_delivery','runtime_work_research_delivery',
                     'read_work_research_delivery','prune_work_research_delivery')
    OR md5(p.prosrc) IN ('95b224e4595d7cf165b5789f804d9607','22610a7f7ac03cd21caad1ffd4d1b58b',
                       '1f251883ad1b8ea5277099885db1f498','53c87a409e095e106a55fb58628d3313',
                       '7ddf3e2b501c0d53bca69c7d3872ba56')
    OR p.oid IN (SELECT to_regprocedure(signature) FROM required_routine)
    OR p.oid IN (SELECT tgfoid FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN (SELECT oid FROM scoped_relation))
    OR p.proname IN (
      'issue_managed_explore_preview','resolve_managed_explore_preview','mark_sourced_explore_preview_scope',
      'read_sourced_explore_pair','sourced_explore_preview_digest','start_qualified_work_research',
      'native_delivery_ineligible','research_scope_of','runtime_research_context','runtime_poll',
      'reserve_research','research_task_funding','runtime_research_settle'
    )
    OR ((SELECT present FROM sourced_explore_profile) AND (
      position('native_sourced_explore' IN p.proname)>0 OR p.proname IN (
        'lock_native_interactive_child_entry', 'lock_native_interactive_result_inputs',
        'managed_explore_direction_pair', 'managed_explore_funding_view',
        'managed_explore_lock_preview_session', 'managed_explore_manifest',
        'managed_explore_manifest_digest', 'managed_explore_output_text',
        'managed_explore_owned_session', 'managed_explore_precision_entry_allowed',
        'managed_explore_seed', 'managed_explore_seed_view', 'managed_explore_session_source_allowed',
        'managed_explore_verified_package', 'managed_explore_version_entry', 'native_interactive_brief',
        'native_interactive_child_entry_allowed', 'native_interactive_display_allowed',
        'native_interactive_runtime_scope', 'read_managed_explore_session',
        'retain_native_interactive_result', 'runtime_lease', 'runtime_native_interactive_result',
        'source_closure', 'source_withdrawn'
      )
    )) OR ((SELECT present FROM sourced_eligibility_profile) AND (
      md5(p.prosrc)='41dcae4a5ea5a404382b803d79e764cd' OR p.proname IN (
        'read_native_interactive_preflight','native_interactive_budget_used','native_interactive_qualified',
        'native_interactive_quote','native_interactive_releases','native_interactive_role','native_interactive_tool_digest',
        'runtime_unavailable'
      )
    )) OR ((SELECT present FROM metered_research_profile) AND (
      p.proname='end_research_reservation'
      OR md5(p.prosrc) IN ('9e979d159cdf71775b90bc1544c21594','0fce77abf790f7d6cc322a76217c92e7')
    )) OR ((SELECT present FROM metered_finch_profile) AND p.proname IN (
      'actor_id','mark_managed_explore_preview_served','native_interactive_revision_tool_digest','uuid_or_null'
    ))
), scoped_column AS (
  SELECT a.*,c.relname,c.relowner FROM pg_attribute a JOIN scoped_relation c ON c.oid=a.attrelid
  WHERE a.attnum>0 AND NOT a.attisdropped
), acl_input AS (
  SELECT 'routine' AS kind, oid, 0 AS subid, proowner AS owner, coalesce(proacl,acldefault('f',proowner)) AS acl
    FROM scoped_routine
  UNION ALL
  SELECT 'relation',oid,0,relowner,coalesce(relacl,acldefault('r',relowner)) FROM scoped_relation
  UNION ALL
  SELECT 'column',attrelid,attnum,relowner,attacl FROM scoped_column
), qualified_research_grant AS (
  -- Keep the 0204 proof and fingerprint in the same statement.
  SELECT grant_row.routine,grant_row.grantee,'0204' AS version
  FROM jsonb_to_recordset(CASE WHEN $2::boolean THEN (
    SELECT sender_grants FROM (${meteredResearchCatalog}) proof WHERE proof.ok
  ) END) grant_row(routine oid,grantee oid)
  JOIN pg_roles r ON r.oid=grant_row.grantee
  WHERE NOT (r.rolcreatedb OR r.rolreplication)
    AND has_schema_privilege(r.oid,'sophia','USAGE') AND NOT has_schema_privilege(r.oid,'sophia','CREATE')
    AND NOT EXISTS (SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid)
), private_role(kind,name,entry_count) AS (VALUES
  ('viewer','sophia_creative_flow_viewer',2),
  ('ask','sophia_creative_flow_ask_sender',CASE WHEN (SELECT present FROM ask_delivery_profile) THEN 5 ELSE 4 END),
  ('research','sophia_creative_flow_research_sender',CASE WHEN (SELECT present FROM research_sender_turn_profile) THEN 3 ELSE 2 END),
  ('finch','sophia_creative_flow_finch_sender',3)
), private_entry(kind,signature) AS (VALUES
  ('ask','sophia.read_creative_flow_live_ask_authorization(uuid,uuid,text)'),
  ('ask','sophia.claim_creative_flow_live_ask(uuid,uuid,text)'),
  ('ask','sophia.authorize_creative_flow_live_ask_send(uuid,uuid,text,uuid)'),
  ('ask','sophia.record_creative_flow_live_ask_outcome(uuid,uuid,text,uuid,jsonb)'),
  ('ask','sophia.resolve_creative_flow_ask_delivery(uuid,uuid,uuid,uuid,text,uuid,text)'),
  ('research','sophia.claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb)'),
  ('research','sophia.record_creative_flow_research_metered_response(uuid,jsonb)'),
  ('research','${RESEARCH_SENDER_TURN_SIGNATURE}'),
  ('finch','sophia.claim_creative_flow_finch_send(bytea,text,text,jsonb)'),
  ('finch','sophia.authorize_creative_flow_finch_send(bytea,text,text,uuid,jsonb)'),
  ('finch','sophia.record_creative_flow_finch_outcome(uuid,jsonb)'),
  ('viewer','sophia.resolve_managed_explore_preview(text)'),
  ('viewer','sophia.mark_managed_explore_preview_served(text)')
), private_entry_acl AS (
  SELECT e.kind,p.oid AS routine,a.grantee,
    a.grantor=p.proowner AND a.privilege_type='EXECUTE' AND NOT a.is_grantable AS plain_execute
  FROM private_entry e JOIN scoped_routine p ON p.oid=to_regprocedure(e.signature)
  CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
  WHERE $2::boolean AND (SELECT present FROM metered_finch_profile) AND a.grantee<>p.proowner
    AND NOT (e.kind='viewer' AND a.grantee=to_regrole('sophia_api'))
), complete_private_login AS (
  SELECT a.kind,a.grantee FROM private_entry_acl a JOIN private_role e USING (kind)
  JOIN pg_roles r ON r.oid=a.grantee AND r.rolname=e.name
  GROUP BY a.kind,a.grantee,e.entry_count
  HAVING bool_and(a.plain_execute) AND count(DISTINCT a.routine)=e.entry_count
), application_schema AS (
  SELECT oid FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname<>'information_schema'
), qualified_private_login AS (
  -- Match the four separate operator logins only on the exact new profile.
  SELECT login.kind,login.grantee FROM complete_private_login login JOIN pg_roles r ON r.oid=login.grantee
  CROSS JOIN sophia_namespace n
  WHERE r.rolcanlogin AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication)
    AND (r.rolvaliduntil IS NULL OR r.rolvaliduntil>clock_timestamp()) AND r.rolconnlimit<>0
    -- Forbidding direct role memberships also fences inherited privileges such as PG17's pg_maintain.
    AND NOT EXISTS (SELECT FROM pg_auth_members m WHERE m.member=r.oid OR m.roleid=r.oid)
    AND NOT EXISTS (SELECT FROM pg_shdepend d WHERE d.refclassid='pg_authid'::regclass
      AND d.refobjid=r.oid AND d.deptype='o')
    AND has_database_privilege(r.oid,current_database(),'CONNECT')
    AND NOT has_database_privilege(r.oid,current_database(),'CREATE, CONNECT WITH GRANT OPTION, TEMP WITH GRANT OPTION')
    AND NOT EXISTS (
      SELECT FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) c(setting)
      WHERE s.setdatabase IN (0,(SELECT oid FROM pg_database WHERE datname=current_database()))
        AND s.setrole IN (0,r.oid) AND c.setting ~ '^(sophia[.]actor_id|role|session_authorization|session_replication_role)='
    )
    AND EXISTS (SELECT FROM aclexplode(n.nspacl) a WHERE a.grantee=r.oid AND a.grantor=n.nspowner
      AND a.privilege_type='USAGE' AND NOT a.is_grantable)
    AND NOT EXISTS (SELECT FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
      WHERE (a.grantee=0 AND a.privilege_type IN ('CREATE','USAGE'))
        OR (a.grantee=r.oid AND (a.grantor<>n.nspowner OR a.privilege_type<>'USAGE' OR a.is_grantable)))
    AND NOT EXISTS (SELECT FROM application_schema n WHERE has_schema_privilege(r.oid,n.oid,'CREATE, USAGE WITH GRANT OPTION'))
    AND NOT EXISTS (
      SELECT FROM pg_proc p JOIN application_schema n ON n.oid=p.pronamespace
      WHERE has_schema_privilege(r.oid,n.oid,'USAGE') AND has_function_privilege(r.oid,p.oid,'EXECUTE')
        AND NOT EXISTS (SELECT FROM private_entry_acl a WHERE (a.kind,a.grantee,a.routine)=(login.kind,r.oid,p.oid))
    ) AND NOT EXISTS (
      SELECT FROM pg_class c JOIN application_schema n ON n.oid=c.relnamespace
      WHERE EXISTS (SELECT FROM aclexplode(c.relacl) acl WHERE acl.grantee IN (0,r.oid))
        OR EXISTS (SELECT FROM pg_attribute a CROSS JOIN LATERAL aclexplode(a.attacl) acl
          WHERE a.attrelid=c.oid AND acl.grantee IN (0,r.oid))
    )
), qualified_private_grant AS (
  SELECT routine,grantee,version FROM qualified_research_grant WHERE NOT (SELECT present FROM metered_finch_profile)
  UNION ALL
  SELECT a.routine,a.grantee,CASE
    WHEN a.routine=to_regprocedure('${RESEARCH_SENDER_TURN_SIGNATURE}') THEN '0212'
    WHEN (SELECT present FROM ask_delivery_profile) THEN '0206' ELSE '0205' END
  FROM private_entry_acl a JOIN qualified_private_login l USING (kind,grantee)
  WHERE a.kind<>'research' OR EXISTS (
    SELECT FROM qualified_research_grant g WHERE (g.routine,g.grantee)=(a.routine,a.grantee)
  )
), acl_entry AS (
  -- Resolve ephemeral OIDs to role names. Encode object ownership separately from the grant.
  SELECT i.kind,i.oid,i.subid,jsonb_build_array(
    CASE WHEN a.grantor=i.owner THEN NULL ELSE pg_get_userbyid(a.grantor) END,
    a.grantee=i.owner, CASE WHEN a.grantee=i.owner OR a.grantee=0 THEN NULL ELSE pg_get_userbyid(a.grantee) END,
    a.privilege_type,a.is_grantable
  ) AS entry FROM acl_input i CROSS JOIN LATERAL aclexplode(i.acl) a
  WHERE NOT (i.kind='routine' AND a.grantor=i.owner AND a.grantee<>i.owner
    AND a.privilege_type='EXECUTE' AND NOT a.is_grantable AND EXISTS (
      SELECT FROM qualified_private_grant g WHERE g.routine=i.oid AND g.grantee=a.grantee
    ))
), scoped_acl AS (
  SELECT kind,oid,subid,jsonb_agg(entry ORDER BY entry::text COLLATE "C") AS entries
  FROM acl_entry GROUP BY kind,oid,subid
), catalog_row(kind,definition) AS (
  SELECT CASE WHEN p.oid=to_regprocedure('${RESEARCH_SENDER_TURN_SIGNATURE}')
    THEN 'research_sender_turn' ELSE 'routines' END,
    jsonb_build_array(p.oid::regprocedure::text,p.prokind,
    CASE WHEN p.prokind<>'a' THEN pg_get_functiondef(p.oid) END,
    CASE WHEN p.proowner<>p.nspowner THEN pg_get_userbyid(p.proowner) END,a.entries)
  FROM scoped_routine p LEFT JOIN scoped_acl a ON a.kind='routine' AND a.oid=p.oid
  UNION ALL
  SELECT 'relations',jsonb_build_array(c.relname,c.relkind,c.relpersistence,c.relrowsecurity,c.relforcerowsecurity,
    c.relispartition,CASE WHEN c.relowner<>c.nspowner THEN pg_get_userbyid(c.relowner) END,a.entries)
  FROM scoped_relation c LEFT JOIN scoped_acl a ON a.kind='relation' AND a.oid=c.oid
  UNION ALL
  SELECT 'columns',jsonb_build_array(a.relname,a.attname,a.attnum,format_type(a.atttypid,a.atttypmod),
    a.attnotnull,a.attidentity,a.attgenerated,a.attcollation::regcollation::text,
    pg_get_expr(d.adbin,d.adrelid),x.entries)
  FROM scoped_column a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
  LEFT JOIN scoped_acl x ON x.kind='column' AND x.oid=a.attrelid AND x.subid=a.attnum
  UNION ALL
  SELECT 'constraints',jsonb_build_array(c.relname,k.conname,k.contype,k.convalidated,k.condeferrable,
    k.condeferred,pg_get_constraintdef(k.oid))
  FROM scoped_relation c JOIN pg_constraint k ON k.conrelid=c.oid
  UNION ALL
  SELECT 'indexes',jsonb_build_array(c.relname,pg_get_indexdef(i.indexrelid),i.indisvalid,i.indisready,i.indislive)
  FROM scoped_relation c JOIN pg_index i ON i.indrelid=c.oid
  UNION ALL
  SELECT 'policies',jsonb_build_array(c.relname,p.polname,p.polcmd,p.polpermissive,
    (SELECT jsonb_agg(CASE WHEN r=0 THEN NULL ELSE pg_get_userbyid(r) END ORDER BY
      (CASE WHEN r=0 THEN NULL ELSE pg_get_userbyid(r) END)::text COLLATE "C") FROM unnest(p.polroles) r),
    pg_get_expr(p.polqual,c.oid),pg_get_expr(p.polwithcheck,c.oid))
  FROM scoped_relation c JOIN pg_policy p ON p.polrelid=c.oid
  UNION ALL
  SELECT 'triggers',jsonb_build_array(c.relname,g.tgenabled,
    CASE WHEN NOT g.tgisinternal THEN pg_get_triggerdef(g.oid) END,
    -- Internal FK trigger names contain OIDs. Bind their constraint, role and state instead.
    CASE WHEN g.tgisinternal THEN jsonb_build_array(
      k.conrelid::regclass::text,k.conname,g.tgfoid::regprocedure::text,g.tgtype,g.tgdeferrable,g.tginitdeferred
    ) END)
  FROM scoped_relation c JOIN pg_trigger g ON g.tgrelid=c.oid
  LEFT JOIN pg_constraint k ON k.oid=g.tgconstraint
), catalog_section AS (
  SELECT kind,encode(sha256(convert_to(jsonb_agg(definition ORDER BY definition::text COLLATE "C")::text,'UTF8')),'hex') AS digest
  FROM catalog_row GROUP BY kind
), catalog_fingerprints AS (
  SELECT jsonb_object_agg(kind,digest) AS fingerprints FROM catalog_section
), matched_profile AS (
  SELECT p.version FROM catalog_fingerprints c
  JOIN jsonb_to_recordset($1::jsonb) p(version text,fingerprints jsonb,min_server_version integer,max_server_version integer)
    USING (fingerprints)
  WHERE current_setting('server_version_num')::integer BETWEEN p.min_server_version AND p.max_server_version
    AND NOT EXISTS (SELECT FROM qualified_private_grant g WHERE p.version<g.version)
), funded_wrapper(signature,digest) AS (VALUES
  ('sophia.claim_creative_flow(uuid,uuid,text)','fb0c6e3d4d101f5103652a66f2a8b16f'),
  ('sophia.finish_creative_flow(uuid,uuid,text,bigint)','9f4b87f8113073c5bb17b27ccd29df9b'),
  ('sophia.queue_creative_flow(uuid,text,jsonb)','632212c8a1eb1f90dc9c114328fa00c3')
), privileged_role AS (
  SELECT oid FROM pg_roles WHERE rolname IN (
    'sophia_worker','sophia_conversation_assembler','pg_database_owner','pg_read_all_data',
    'pg_write_all_data','pg_maintain','pg_read_server_files','pg_write_server_files','pg_execute_server_program'
  ) OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication
)
SELECT host(inet_server_addr()) AS server, host(inet_client_addr()) AS client,
  (EXISTS (SELECT FROM privileged_role WHERE pg_has_role(oid,'MEMBER'))
   OR has_function_privilege(to_regprocedure('sophia.dispatch_runtime_outbox(uuid,uuid,uuid)'),'EXECUTE') IS TRUE
   OR has_function_privilege(to_regprocedure('sophia.conversation_assembly_claim(uuid,integer)'),'EXECUTE') IS TRUE
   OR EXISTS (
    SELECT FROM sophia_namespace n JOIN pg_proc p ON p.pronamespace=n.oid
    WHERE has_function_privilege(p.oid,'EXECUTE')
      AND EXISTS (
        SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
        JOIN pg_roles r ON r.oid=acl.grantee
        WHERE acl.privilege_type='EXECUTE' AND r.rolname IN ('sophia_worker','sophia_conversation_assembler')
      )
      AND NOT EXISTS (
        SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
        WHERE acl.privilege_type='EXECUTE' AND acl.grantee=to_regrole('sophia_api')
      )
  )) AS privileged,
  current_setting('session_replication_role')='origin'
  AND has_schema_privilege((SELECT oid FROM sophia_namespace),'USAGE')
  AND NOT has_schema_privilege((SELECT oid FROM sophia_namespace),'CREATE')
  AND EXISTS (SELECT FROM matched_profile)
  AND NOT EXISTS (
    SELECT FROM scoped_routine p
    WHERE has_function_privilege(p.oid,'EXECUTE') IS DISTINCT FROM
      has_function_privilege(to_regrole('sophia_api'),p.oid,'EXECUTE')
  )
  AND NOT EXISTS (
    SELECT FROM required_routine r CROSS JOIN sophia_namespace n CROSS JOIN matched_profile m
    LEFT JOIN funded_wrapper w ON m.version IN ('0200','0201','0202','0203','0204','0205','0206','0208','0210','0211','0212') AND w.signature=r.signature
    LEFT JOIN pg_proc p ON p.oid=to_regprocedure(r.signature)
    WHERE md5(pg_get_functiondef(p.oid)) IS DISTINCT FROM coalesce(w.digest,r.digest)
      OR p.proowner IS DISTINCT FROM n.nspowner
      OR has_function_privilege(p.oid,'EXECUTE') IS DISTINCT FROM r.api
      OR EXISTS (
        SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
        WHERE acl.privilege_type='EXECUTE'
          AND acl.grantee<>p.proowner
          AND NOT (r.api AND acl.grantee=to_regrole('sophia_api') AND NOT acl.is_grantable)
      )
  ) AND NOT EXISTS (
    SELECT FROM required_trigger r
    LEFT JOIN pg_trigger t ON t.tgrelid=to_regclass(r.relation) AND t.tgname=r.name AND NOT t.tgisinternal
    WHERE t.tgenabled IS DISTINCT FROM 'O' OR md5(pg_get_triggerdef(t.oid)) IS DISTINCT FROM r.digest
  ) AND NOT EXISTS (
    SELECT FROM private_relation r CROSS JOIN sophia_namespace n
    LEFT JOIN pg_class c ON c.oid=to_regclass(r.relation)
    WHERE c.relowner IS DISTINCT FROM n.nspowner OR c.relrowsecurity IS DISTINCT FROM true
      OR c.relforcerowsecurity IS DISTINCT FROM false
      OR has_table_privilege(c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      OR has_any_column_privilege(c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
  ) AND NOT EXISTS (
    SELECT FROM scoped_relation c
    WHERE (starts_with(c.relname,'creative_flow_') OR c.relname IN (
      'managed_explore_direction_evidence','managed_explore_sourced_preview_scopes',
      'managed_explore_versions','native_sourced_explore_inputs'
    ) OR starts_with(c.relname,'native_sourced_explore_'))
      AND (has_table_privilege(c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege(c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))
  ) AS installed`

interface FinchDatabase {
  server: string | null
  client: string | null
  privileged: boolean
  installed: boolean
}

/** A local URL alone does not establish that the database is local, for example through a published tunnel. */
export async function assertLocalCreativeFlowDatabase(
  pool: pg.Pool,
  profile: LocalCreativeFlowProfile = FINCH_PROFILE,
  signed: SignedCreativeFlow = {},
): Promise<void> {
  const allowRestrictedLogins =
    !('creativeFlowAskSimulation' in profile) &&
    signed.creativeFlowLiveResearch === true &&
    signed.sourcedExplore === true
  const { rows } = await withoutActor(pool, async (client) => {
    // PostgreSQL renders timestamp constants in catalog definitions using the session's date settings.
    // Compiling the catalog plan with LLVM can take seconds even though the read itself is small.
    await client.query(
      "SET LOCAL search_path=pg_catalog; SET LOCAL TIME ZONE 'UTC'; SET LOCAL DateStyle TO 'ISO, YMD'; SET LOCAL jit=off",
    )
    return client.query<FinchDatabase>(FINCH_DATABASE, [FINCH_CATALOG_PINS, allowRestrictedLogins])
  })
  const peer = rows[0]
  if (!peer?.server || !peer.client || !loopbackIp(peer.server) || !loopbackIp(peer.client))
    invalid('requires a loopback connection at both Postgres endpoints')
  if (peer.privileged) invalid('requires an API-only database login without worker or assembler authority')
  if (!peer.installed)
    invalid(
      'requires the complete 0193 or 0200 Creative Flow catalog, exact 0201 sourced Explore profile, exact 0202 Ask metering profile, exact 0203 sourced eligibility profile, exact 0204 Research metering profile, exact 0205 Finch metering profile, exact 0206 Ask delivery profile, exact 0208 Research recovery and runtime poll profile, exact 0210 owner-metered scope profile, exact 0211 Research delivery profile, or exact 0212 Research sender turn profile and API grants',
    )
}

function localRequestHost(host: string | undefined, port: number | undefined): boolean {
  const origin = 'http://' + (host ?? '')
  const url = URL.canParse(origin) ? new URL(origin) : undefined
  return (
    url?.origin === origin &&
    (url.hostname === 'localhost' || loopbackUrlIp(url.hostname)) &&
    Number(url.port || '80') === port
  )
}

export function registerLocalCreativeFlowGuards(
  app: FastifyInstance,
  pool: pg.Pool,
  profile: LocalCreativeFlowProfile = FINCH_PROFILE,
  signed: SignedCreativeFlow = {},
): void {
  app.addHook('onRequest', async (request, reply) => {
    if (!localRequestHost(request.headers.host, request.raw.socket.localPort)) return reply.code(403).send()
    if (request.routeOptions.url === '/ready') {
      try {
        await assertLocalCreativeFlowDatabase(pool, profile, signed)
      } catch {
        return reply.code(503).send({ ready: false, reason: 'database' })
      }
    }
    return undefined
  })
  // The stock CORS hook ends permitted preflights before authentication. Extend only those responses
  // so the compiled Studio can send the selected-binding stamp to this local server.
  app.addHook('onSend', (request, reply, payload, done) => {
    const allowed = reply.getHeader('access-control-allow-headers')
    if (request.method === 'OPTIONS' && reply.statusCode === 204 && typeof allowed === 'string') {
      if (!localRequestHost(request.headers.host, request.raw.socket.localPort)) {
        reply.removeHeader('access-control-allow-origin').code(403)
      } else if ('creativeFlowAskSimulation' in profile) {
        reply.header('access-control-allow-headers', allowed + ', x-sophia-simulation-selection')
      }
    }
    done(null, payload)
  })
}

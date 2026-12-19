import type {
  ManagedExploreFeedback,
  ManagedExploreSourcePackageFile,
  ManagedExploreVersion,
  MissionFrame,
  NativeInteractiveBrief,
  NativeInteractivePreflight,
  NativeInteractiveRevisionQuote,
} from '@sophia/contracts'
import type { SourcedB1Research } from '../src/features/explore/sourced-b1-input.ts'
import { ME, PROJECT } from './data.ts'

const id = (value: string) => `00000000-0000-4000-8000-000000000${value}`
const digest = 'a'.repeat(64)
const pin = `sha256:${digest}`
const time = '2026-12-19T12:00:00Z'

export const brief: MissionFrame = {
  revision: 3,
  decisionId: id('601'),
  sourceId: id('602'),
  sha256: digest,
  statement: [
    'Fictional Finch exception.',
    `Finch B1 direction B ${id('603')}`,
    'Finch B1 behavior SHA-256 1d61cb3670a866e1663d67f7dba58abc46190737c3d14250a27e39f20b9fc506',
    'Finch B1 vectors SHA-256 2e832f542ff102f43615fa60dce862b22caddc29070e0e32c85340558747de86',
  ].join('\n'),
  purpose: null,
  destination: null,
  origin: null,
  acceptedBy: ME,
  acceptedAt: time,
}
export const rootBrief: NativeInteractiveBrief = {
  missionRevision: brief.revision,
  decisionId: brief.decisionId,
  decisionRevision: 2,
  sourceId: brief.sourceId,
  sha256: digest,
  sources: [{ sourceId: brief.sourceId, sha256: digest }],
  sourceDigest: digest,
}
const resource = {
  grantId: id('604'),
  resourceId: id('605'),
  resourceRevision: 1,
  runtimeUnitId: 'synthetic-unit',
  label: 'Synthetic Finch resource',
  payerLabel: 'Synthetic project payer',
  capUsd: '0.012345',
  currency: 'USD',
  egress: 'model-only-v1',
  routeDigest: pin,
  egressDigest: pin,
  sandboxDigest: pin,
} as const
export const rootQuote = {
  state: 'ready',
  brief: rootBrief,
  termsId: digest,
  resource: {
    ...resource,
    routeId: 'native-interactive-v1',
    toolDigest: 'sha256:2f4268fde7a76fc0ddbff767d5487982f42a56760ac569b74a079bd750b412ce',
  },
} satisfies NativeInteractivePreflight
export const childQuote = {
  state: 'ready',
  termsId: digest,
  bindingSha256: digest,
  resource: {
    ...resource,
    roleId: 'sophia-native-interactive-revision-v1',
    routeId: 'native-interactive-revision-v1',
    provider: 'fixture-finch',
    model: 'mock-model',
    toolDigest: 'sha256:fd19ee45d75dffee692c71a41f1e2313dd1b8312e92cea2b8e41009a5ae89371',
  },
} satisfies NativeInteractiveRevisionQuote
export const rootRunId = id('606')
export const sessionId = id('607')
export const version = {
  id: id('608'),
  number: 1,
  parentVersionId: null,
  directionId: id('603'),
  entrySha256: 'b'.repeat(64),
  manifestSha256: 'c'.repeat(64),
  changeSummary: 'Fictional Finch B1.',
  acceptanceCriteria: [],
  mockReplacements: [],
} satisfies ManagedExploreVersion
export const saved: ManagedExploreFeedback = {
  id: id('609'),
  projectId: PROJECT,
  actorId: ME,
  sessionId,
  artifactId: sessionId,
  versionId: version.id,
  target: {
    scope: 'version',
    viewId: digest,
    entrySha256: version.entrySha256,
    manifestSha256: version.manifestSha256,
  },
  operation: 'comment',
  status: 'submitted',
  text: 'Fictional saved B1 feedback for the exact revision.',
  servedAt: time,
  createdAt: time,
}
const sourceFile = { sourceId: id('610'), mime: 'text/html', bytes: 42, sha256: digest } as const
const files = {
  source: { ...sourceFile, path: 'source.html' },
  export: { ...sourceFile, path: 'index.html' },
  behavior: { ...sourceFile, mime: 'application/json', path: 'behavior-contract.json' },
  vectors: { ...sourceFile, mime: 'application/json', path: 'test-vectors.json' },
} satisfies Record<string, ManagedExploreSourcePackageFile>
export const parent = {
  artifactId: sessionId,
  sessionId,
  versionId: version.id,
  runId: rootRunId,
  directionId: version.directionId,
  entrySha256: version.entrySha256,
  manifestSha256: version.manifestSha256,
  packageSha256: digest,
  files,
}

export const research: SourcedB1Research = {
  account: ME,
  projectId: PROJECT,
  artifactId: id('611'),
  title: 'Fictional Finch Research',
  versionNumber: 1,
  citations: ['Shore assignment', 'Vessel acknowledgement'],
  input: { versionId: id('612'), sourceId: id('613'), sha256: digest, citationA: id('614'), citationB: id('615') },
}

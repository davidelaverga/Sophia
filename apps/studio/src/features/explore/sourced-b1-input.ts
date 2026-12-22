import type { ArtifactVersion, ReportSource, SourcedExploreInput } from '@sophia/contracts'
import { listArtifactVersions, listReportSources } from '../../api/artifacts.ts'
import { readSourcedEligibility } from '../../api/native-interactive.ts'
import type { usePilot } from '../../app/creative-flow-pilot.ts'

export interface SourcedB1Research {
  account: string
  projectId: string
  artifactId: string
  title: string
  versionNumber: number | undefined
  input: SourcedExploreInput
  citations: readonly [string, string]
}

export function isB1ResearchVersion(version: ArtifactVersion): boolean {
  return (
    version.trigger?.kind === 'research' &&
    version.format === 'markdown' &&
    (version.state === 'stable' || version.state === 'superseded')
  )
}

export function matchesB1Research(
  selection: SourcedB1Research,
  version: ArtifactVersion,
  sources: readonly ReportSource[],
): boolean {
  const { input, projectId, artifactId } = selection
  const citations = new Set(sources.map(({ sourceId }) => sourceId))
  return (
    isB1ResearchVersion(version) &&
    version.projectId === projectId &&
    version.artifactId === artifactId &&
    version.id === input.versionId &&
    version.sourceId === input.sourceId &&
    version.sourceHash === input.sha256 &&
    citations.has(input.citationA) &&
    citations.has(input.citationB)
  )
}

type ResearchScope = { account: string; projectId: string; token: string }

export async function readB1Research(
  scope: ResearchScope,
  selection: SourcedB1Research,
  signal: AbortSignal,
): Promise<boolean> {
  const { account, projectId, artifactId, input } = selection
  if (account !== scope.account || projectId !== scope.projectId) return false
  signal.throwIfAborted()
  const [versions, { sources }] = await Promise.all([
    listArtifactVersions(scope.token, artifactId, signal),
    listReportSources(scope.token, artifactId, input.versionId, signal),
  ])
  signal.throwIfAborted()
  const version = versions.find(({ id }) => id === input.versionId)
  return version !== undefined && matchesB1Research(selection, version, sources)
}

export async function checkB1Release(
  scope: ResearchScope,
  grantId: string,
  selection: SourcedB1Research,
  signal: AbortSignal,
): Promise<boolean> {
  if (selection.account !== scope.account || selection.projectId !== scope.projectId) return false
  signal.throwIfAborted()
  return (await readSourcedEligibility(scope, { grantId, sourcedInput: selection.input }, signal)).eligible
}

export async function checkB1Research(
  scope: ResearchScope,
  grantId: string,
  selection: SourcedB1Research,
  signal: AbortSignal,
): Promise<boolean> {
  return (await readB1Research(scope, selection, signal)) && (await checkB1Release(scope, grantId, selection, signal))
}

export function sourcedB1Lease(
  pilot: ReturnType<typeof usePilot>,
  { actorId, projectId }: { actorId: string; projectId: string },
) {
  if (!pilot) return undefined
  const grant = pilot.grant
  if (!grant) return null
  if (grant.kind !== 'signed') return undefined
  const lease = pilot.capture()
  return lease?.grant.scope.actorId === actorId &&
    lease.grant.scope.projectId === projectId &&
    lease.grant.scope.conversationId === grant.scope.conversationId
    ? lease
    : null
}

export async function withinSourcedB1Lease(
  lease: ReturnType<typeof sourcedB1Lease>,
  signal: AbortSignal,
  read: (signal: AbortSignal) => Promise<boolean>,
): Promise<boolean> {
  if (lease === null || signal.aborted) return false
  if (lease === undefined) return read(signal)
  if (!lease.valid()) return false
  const controller = new AbortController()
  const current = AbortSignal.any([signal, controller.signal])
  const stop = lease.watch(() => controller.abort())
  try {
    const eligible = await read(current)
    return eligible && !current.aborted && lease.valid()
  } finally {
    stop()
  }
}

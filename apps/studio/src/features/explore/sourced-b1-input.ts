import type { ArtifactVersion, ReportSource, SourcedExploreInput } from '@sophia/contracts'
import { listArtifactVersions, listReportSources } from '../../api/artifacts.ts'
import { readSourcedEligibility } from '../../api/native-interactive.ts'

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

export async function checkB1Research(
  scope: { account: string; projectId: string; token: string },
  grantId: string,
  selection: SourcedB1Research,
  signal: AbortSignal,
): Promise<boolean> {
  const { account, projectId, artifactId, input } = selection
  if (account !== scope.account || projectId !== scope.projectId) return false
  const versions = await listArtifactVersions(scope.token, artifactId, signal)
  const version = versions.find(({ id }) => id === input.versionId)
  if (!version) return false
  const { sources } = await listReportSources(scope.token, artifactId, input.versionId, signal)
  if (!matchesB1Research(selection, version, sources)) return false
  return (await readSourcedEligibility(scope, { grantId, sourcedInput: input }, signal)).eligible
}

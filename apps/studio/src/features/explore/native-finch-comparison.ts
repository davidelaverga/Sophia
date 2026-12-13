import type { MissionFrame } from '@sophia/contracts'
import { prop, uuid } from './native-design-tab.ts'
import { isFinchBrief } from './native-interactive-intent.ts'

export const SHORE_FIRST =
  'The shore analyst can assign a follow-up immediately. Vessel context can be added afterwards.'
export const VESSEL_FIRST =
  'In B1 a vessel team member can acknowledge the finding. The shore analyst can then assign a follow-up.'

interface ComparisonBinding {
  projectId: string
  actorId: string
  sha256: string
  directionId: string
}

export type FinchComparisonBinding = ComparisonBinding &
  ({ decisionId: string; sourceId: string } | { acceptedBy: string; revision: number })

function acceptedTarget(
  data: unknown,
): ({ decisionId: string; sourceId: string } | { acceptedBy: string; revision: number }) | null {
  const decisionId = prop(data, 'decisionId')
  const sourceId = prop(data, 'sourceId')
  const acceptedBy = prop(data, 'acceptedBy')
  const revision = prop(data, 'revision')
  if (acceptedBy === undefined && revision === undefined && uuid(decisionId) && uuid(sourceId))
    return { decisionId, sourceId }
  if (decisionId !== undefined || sourceId !== undefined || !uuid(acceptedBy)) return null
  return typeof revision === 'number' && Number.isSafeInteger(revision) && revision > 0
    ? { acceptedBy, revision }
    : null
}

export function readFinchComparisonBinding(value: unknown): FinchComparisonBinding | null {
  if (typeof value !== 'string') return null
  let data: unknown
  try {
    data = JSON.parse(value)
  } catch {
    return null
  }
  const projectId = prop(data, 'projectId')
  const actorId = prop(data, 'actorId')
  const target = acceptedTarget(data)
  const sha256 = prop(data, 'sha256')
  const directionId = prop(data, 'directionId')
  if (!uuid(projectId) || !uuid(actorId) || !target || !uuid(directionId)) return null
  if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/u.test(sha256)) return null
  return { projectId, actorId, sha256, directionId, ...target }
}

interface ComparisonScope {
  dev: boolean
  hostname: string
  fixtureIdentity: boolean
  account: string
  actorId: string
  projectId: string
  current: boolean
  brief: MissionFrame | null
}

const isLoopback = (hostname: string) => ['127.0.0.1', 'localhost', '[::1]'].includes(hostname)

export function finchComparisonKey(binding: FinchComparisonBinding | null, scope: ComparisonScope): string | null {
  if (!binding || !scope.dev || !isLoopback(scope.hostname) || !scope.fixtureIdentity || !scope.current) return null
  if (scope.actorId !== binding.actorId || scope.account !== binding.actorId || scope.projectId !== binding.projectId)
    return null
  const brief = scope.brief
  if (!brief || !matchesFinchComparisonBrief(binding, brief)) return null
  return JSON.stringify([binding.projectId, binding.actorId, brief.decisionId, brief.revision, brief.sha256])
}

function matchesFinchComparisonBrief(binding: FinchComparisonBinding, brief: MissionFrame): boolean {
  if (brief.sha256 !== binding.sha256) return false
  if ('decisionId' in binding) {
    if (brief.decisionId !== binding.decisionId || brief.sourceId !== binding.sourceId) return false
  } else if (brief.acceptedBy !== binding.acceptedBy || brief.revision !== binding.revision) {
    return false
  }
  if (!isFinchBrief(brief)) return false
  const lines = brief.statement.split('\n')
  return [SHORE_FIRST, VESSEL_FIRST, `Finch B1 direction B ${binding.directionId}`].every((line) =>
    lines.includes(line),
  )
}

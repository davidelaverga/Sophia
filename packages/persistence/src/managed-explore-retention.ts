import type { PrototypeSourceDeclaration } from '@sophia/design'
// Commits validated provider output with the lease and exact completed event that authorized it.
import type { ManagedExploreDirection } from '@sophia/contracts'
import type pg from 'pg'
import type { ManagedExploreDispatchIdentity, ManagedExploreDispatchObservation } from './managed-explore-dispatch.ts'
import type { ServiceControl } from './service-control.ts'
import { onlyRow } from './rows.ts'
import { withService } from './tx.ts'

type DirectionCandidate = Omit<ManagedExploreDirection, 'id' | 'revision'>

type RetentionIdentity = Pick<
  Extract<ManagedExploreDispatchObservation, { kind: 'root' }>,
  'providerSessionId' | 'submissionId' | 'payloadSha256' | 'previousRootId' | 'rootId'
> & { environmentId: string }

export type ManagedExploreRetentionOutput = RetentionIdentity &
  (
    | { kind: 'directions'; directions: [DirectionCandidate, DirectionCandidate] }
    | {
        kind: 'prototype'
        artifactId: string
        artifactRequestId?: string
        path: '/workspace/outputs/index.html'
        byteLength: number
        sha256: string
        bytes: Uint8Array
        changeSummary: string
        acceptanceCriteria: string[]
        mockReplacements: string[]
        limitations?: string[]
        sourcePackage?: {
          declaration: PrototypeSourceDeclaration
          bytes: Uint8Array
          providerArtifactId?: string
          providerRequestId?: string
        }
      }
  )

export type ManagedExploreRetentionResult =
  | { kind: 'completed' }
  | {
      kind: 'denied'
      reason:
        | 'project_unavailable'
        | 'membership_changed'
        | 'source_unavailable'
        | 'direction_unavailable'
        | 'parent_unavailable'
    }

/** Binary transfer preserves the exact provider file through SQL's own digest and UTF-8 checks. */
export function retainManagedExploreOutput(
  pool: pg.Pool,
  { projectId, turnId, leaseToken }: ManagedExploreDispatchIdentity,
  output: ManagedExploreRetentionOutput,
  control?: ServiceControl,
): Promise<ManagedExploreRetentionResult> {
  const { metadata, bytes, sourcePackage } = splitOutput(output)
  return withService(
    pool,
    async (c) => {
      const args = [projectId, turnId, leaseToken, JSON.stringify(metadata), bytes]
      const { rows } = sourcePackage
        ? await c.query<{ result: ManagedExploreRetentionResult }>(
            'SELECT sophia.retain_managed_explore_source_package($1,$2,$3,$4,$5,$6,$7) AS result',
            [
              ...args,
              JSON.stringify({
                ...sourcePackage.declaration,
                sourceArtifactId: sourcePackage.providerArtifactId ?? null,
                sourceRequestId: sourcePackage.providerRequestId ?? null,
              }),
              Buffer.from(sourcePackage.bytes),
            ],
          )
        : await c.query<{ result: ManagedExploreRetentionResult }>(
            'SELECT sophia.retain_managed_explore_output($1,$2,$3,$4,$5) AS result',
            args,
          )
      return onlyRow(rows, 'managed Explore retention').result
    },
    control,
  )
}

function splitOutput(output: ManagedExploreRetentionOutput) {
  if (output.kind === 'directions') return { metadata: output, bytes: null, sourcePackage: undefined }
  const { bytes, sourcePackage, ...metadata } = output
  return { metadata, bytes: Buffer.from(bytes), sourcePackage }
}

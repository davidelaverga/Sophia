// The reader and the revision sheet share the checked HTML of the exact selected version's rendition.
import { useQuery } from '@tanstack/react-query'
import type { ArtifactRendition } from '@sophia/contracts'
import type { Identity } from '../../app/dev-identity.ts'
import { HashMismatch, ownedText } from './download.ts'

export const retryRendition = (n: number, error: Error) => !(error instanceof HashMismatch) && n < 2

export function useReportHtml(
  identity: Identity,
  artifactId: string,
  page: ArtifactRendition | undefined,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['report-html', artifactId, page?.sourceId, page?.sha256, identity.name],
    queryFn: ownedText(identity.token, page?.sourceId ?? '', page?.sha256 ?? '', artifactId),
    enabled: enabled && page !== undefined,
    staleTime: Infinity,
    retry: retryRendition,
  })
}

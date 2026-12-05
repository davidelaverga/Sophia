import type { ArtifactVersion, ReportCard, ReportList, SourceContent } from '@sophia/contracts'
import { ME, PROJECT } from './data.ts'
import { matchesFilter } from './report-data.ts'

export const PILOT_MEMBER = {
  id: ME,
  email: 'synthetic-member@sophia.test',
  role: 'editor',
} as const
export const PILOT_REPORT = '00000000-0000-4000-8000-000000006010'
export const PILOT_TITLE = 'Synthetic Studio report turnaround'

export const PILOT_VERSIONS = [
  {
    number: 1,
    id: '00000000-0000-4000-8000-000000006011',
    sourceId: '00000000-0000-4000-8000-000000006013',
    at: '2026-12-04T10:00:00.000Z',
    passage: 'A Studio request becomes a rendered report in two days.',
    sha256: '97750adc011f8dae474ff7841a55ed154f09bbca1c7050ba4d73ac2381f1a404',
  },
  {
    number: 2,
    id: '00000000-0000-4000-8000-000000006012',
    sourceId: '00000000-0000-4000-8000-000000006014',
    at: '2026-12-04T10:05:00.000Z',
    passage: 'A Studio request becomes a rendered report in five days.',
    sha256: '2fcceec5b0bf342c14b2fd5868c0c297326243a91bc3a6ec837d7d368377be36',
  },
] as const

function reportRead(published: 1 | 2, url: URL): ReportList {
  const latest = PILOT_VERSIONS[published - 1] ?? PILOT_VERSIONS[0]
  const projectTitle = 'Fixture project'
  const card: ReportCard = {
    artifactId: PILOT_REPORT,
    projectId: PROJECT,
    projectTitle,
    title: PILOT_TITLE,
    summary: null,
    summaryAuthorId: null,
    summaryRevision: 1,
    summaryUpdatedAt: null,
    currentVersionId: latest.id,
    currentVersionNumber: latest.number,
    versionCount: published,
    updatedAt: latest.at,
    formats: ['markdown'],
    latestChange: { note: null, retained: null },
  }
  const filter = { q: url.searchParams.get('q'), format: url.searchParams.get('format') }
  const project = url.searchParams.get('project')
  const visible = (!project || project === 'all' || project === PROJECT) && matchesFilter(card, filter)
  return {
    reports: visible ? [card] : [],
    projects: visible ? [{ projectId: PROJECT, title: projectTitle, count: 1 }] : [],
    nextCursor: null,
  }
}

/** Synthetic Knowledge reads through the existing report contracts. Only published versions have readable bytes. */
export function pilotKnowledgeRead(published: 1 | 2, url: URL): Response | null {
  const path = url.pathname
  if (path === '/api/v1/knowledge/reports') return Response.json(reportRead(published, url))

  const versions = PILOT_VERSIONS.slice(0, published)
  const base = `/api/v1/artifacts/${PILOT_REPORT}/versions`
  if (path === base) {
    return Response.json(
      versions.toReversed().map((version): ArtifactVersion => ({
        id: version.id,
        artifactId: PILOT_REPORT,
        projectId: PROJECT,
        parentId: version.number === 1 ? null : PILOT_VERSIONS[0].id,
        sourceId: version.sourceId,
        sourceHash: version.sha256,
        state: version.number === published ? 'stable' : 'superseded',
        previewId: null,
        format: 'markdown',
        exportEditability: 'source_editable',
        title: PILOT_TITLE,
        versionNumber: version.number,
        createdAt: version.at,
      })),
    )
  }
  for (const version of versions) {
    if (path === `${base}/${version.id}/sources`) return Response.json({ sources: [] })
    if (path === `${base}/${version.id}/source-origins`) return Response.json({ origins: [] })
    if (path === `/api/v1/sources/${version.sourceId}/content`) {
      const text = `# ${PILOT_TITLE}\n\n## Turnaround\n\n${version.passage}\n`
      const content: SourceContent = {
        sourceId: version.sourceId,
        sha256: version.sha256,
        mime: 'text/markdown',
        byteLength: new TextEncoder().encode(text).byteLength,
        filename: 'synthetic-studio-turnaround.md',
        disposition: 'inline',
        downloadUrl: null,
        expiresAt: null,
        text,
      }
      return Response.json(content)
    }
  }
  if (
    path.startsWith(`${base}/`) ||
    PILOT_VERSIONS.some((version) => path === `/api/v1/sources/${version.sourceId}/content`)
  ) {
    return Response.json(
      { code: 'not_found', message: 'Fixture source not found', retry: 'never', requestId: PILOT_REPORT },
      { status: 422 },
    )
  }
  return null
}

// Reports and their bytes (contract amendment A11, SMC-M03). Every read is authorized by the API per call. Bytes come
// as text (inline) or a URL that expires within minutes: fetch them when they are needed, never keep the URL.
import type {
  ArtifactVersion,
  DesignEditReceipt,
  DesignEditRequest,
  DesignRetryReceipt,
  DesignRetryRequest,
  ReportList,
  ReportSourceList,
  ReportSummary,
  ReportSummaryEdit,
  SourceContent,
} from '@sophia/contracts'
import {
  parseArtifactVersionList,
  parseDesignEditReceipt,
  parseDesignRetryReceipt,
  parseReportList,
  parseReportSourceList,
  parseReportSummary,
  parseSourceContent,
} from '@sophia/contracts/validate'
import { callApi } from './client.ts'

/** One authorized read of a report's source or rendition; `attachment` makes the URL save the file. */
export const getSourceContent = (
  token: string,
  sourceId: string,
  disposition: SourceContent['disposition'] = 'inline',
): Promise<SourceContent> =>
  callApi(
    `/api/v1/sources/${sourceId}/content?disposition=${disposition}`,
    { token, method: 'GET', doorRead: true },
    parseSourceContent,
  )

/**
 * The text of a project input this published version cites (getCitedReportText, 0090): named by the report, the
 * version and the citation only. Inline text, never a URL; the caller checks it before showing it (cited-text.ts).
 */
export const getCitedReportText = (
  token: string,
  ids: { artifactId: string; versionId: string; sourceId: string },
  signal?: AbortSignal,
): Promise<SourceContent> =>
  callApi(
    `/api/v1/artifacts/${ids.artifactId}/versions/${ids.versionId}/sources/${ids.sourceId}/content`,
    { token, method: 'GET', doorRead: true, ...(signal ? { signal } : {}) },
    parseSourceContent,
  )

export interface ReportFilter {
  /** A project id, or 'all' for every project the reader is in. */
  project: string
  format?: 'any' | 'pdf' | 'markdown_only'
  q?: string
  cursor?: string | null
}

/** Report cards for Knowledge, newest first. */
export function listReports(token: string, filter: ReportFilter): Promise<ReportList> {
  const query = new URLSearchParams({ project: filter.project })
  if (filter.format && filter.format !== 'any') query.set('format', filter.format)
  if (filter.q?.trim()) query.set('q', filter.q.trim())
  if (filter.cursor) query.set('cursor', filter.cursor)
  return callApi(`/api/v1/knowledge/reports?${query.toString()}`, { token, method: 'GET' }, parseReportList)
}

/** Every published version of one report, newest first, with what changed and what was kept. */
export const listArtifactVersions = (
  token: string,
  artifactId: string,
  signal?: AbortSignal,
): Promise<readonly ArtifactVersion[]> =>
  callApi(
    `/api/v1/artifacts/${artifactId}/versions`,
    { token, method: 'GET', doorRead: true, ...(signal ? { signal } : {}) },
    parseArtifactVersionList,
  )

/** The sources one version cites, with how each was retrieved; only those the reader may read. */
export const listReportSources = (
  token: string,
  artifactId: string,
  versionId: string,
  signal?: AbortSignal,
): Promise<ReportSourceList> =>
  callApi(
    `/api/v1/artifacts/${artifactId}/versions/${versionId}/sources`,
    { token, method: 'GET', doorRead: true, ...(signal ? { signal } : {}) },
    parseReportSourceList,
  )

/**
 * A member's edit of a report's description, against the revision they saw. A newer edit wins: the reply is
 * stale_revision and the caller reads the description again. Never repeated on no reply (it may have been saved).
 */
export const editReportSummary = (token: string, artifactId: string, edit: ReportSummaryEdit): Promise<ReportSummary> =>
  callApi(`/api/v1/artifacts/${artifactId}/summary`, { token, method: 'PATCH', body: edit }, parseReportSummary)

/**
 * Asks Sophia to revise sections of a report's designed page (SDD-01 G5). One key per edit, so a retry is the same
 * edit; the next version is Sophia's to publish, and the room hears of it.
 */
export const requestDesignEdit = (
  token: string,
  projectId: string,
  key: string,
  body: DesignEditRequest,
): Promise<DesignEditReceipt> =>
  callApi(`/api/v1/projects/${projectId}/html-edits`, { token, body, key }, parseDesignEditReceipt)

/**
 * Tries a failed HTML design of a report again (A42): one new design attempt on its frozen content package, spending
 * under the owner's current research grant. One key per retry, so a resend is the same retry; refused, with nothing
 * admitted, without that approval.
 */
export const retryFailedDesign = (
  token: string,
  projectId: string,
  taskId: string,
  key: string,
  body: DesignRetryRequest,
): Promise<DesignRetryReceipt> =>
  callApi(
    `/api/v1/projects/${projectId}/native-tasks/${taskId}/html-retry`,
    { token, body, key },
    parseDesignRetryReceipt,
  )

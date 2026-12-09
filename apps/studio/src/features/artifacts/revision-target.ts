// A74 distinguishes a version's checked designed sections from its inspection-only Markdown headings.
import type { WorkspaceRevisionTargetV1 } from '@sophia/contracts'
import type { IndexSection } from './page-index.ts'
import type { PageSection } from './page-sections.ts'

export const MOST_SECTIONS = 16
export const MOST_CHARACTERS = 2000
export const DESIGN_SECTION = /^[a-z][a-z0-9-]{0,63}$/
export type RevisionVersion = Omit<WorkspaceRevisionTargetV1, 'selection'>
export type Selection = WorkspaceRevisionTargetV1['selection']
type Heading = Extract<Selection, { kind: 'markdown' }>['headings'][number]

export type RevisionScope =
  | { kind: 'designed_html'; sections: readonly PageSection[] }
  | { kind: 'markdown'; sections: readonly (PageSection & { heading: Heading })[] }

const headingId = ({ anchor, blockIndex }: Heading) => JSON.stringify([anchor, blockIndex])

export function markdownScope(index: readonly IndexSection[]): RevisionScope {
  const sections = index.map(({ anchor, at, text }) => {
    const heading = { anchor, blockIndex: at }
    return { id: headingId(heading), label: text, heading }
  })
  return { kind: 'markdown', sections }
}

export const emptySelection: Selection = { kind: 'designed_html', sectionIds: [] }

export function selectedIds(selection: Selection): readonly string[] {
  return selection.kind === 'designed_html' ? selection.sectionIds : selection.headings.map(headingId)
}

/** Retain source order and the actual A74 heading identifiers, even for headings with repeated names. */
export function selectSections(scope: RevisionScope | null, ids: readonly string[]): Selection {
  if (!scope) return emptySelection
  if (scope.kind === 'markdown') {
    return {
      kind: scope.kind,
      headings: scope.sections.filter(({ id }) => ids.includes(id)).map(({ heading }) => heading),
    }
  }
  return { kind: scope.kind, sectionIds: scope.sections.map(({ id }) => id).filter((id) => ids.includes(id)) }
}

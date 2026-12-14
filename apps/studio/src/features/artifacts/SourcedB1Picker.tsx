import { useState } from 'react'
import type { ArtifactVersion, ReportSource } from '@sophia/contracts'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { isB1ResearchVersion } from '../explore/sourced-b1-input.ts'
import { SOURCED_B1 } from '../explore/sourced-b1-mode.ts'
import { useProjectResearchHandoff } from '../studio/project-go.tsx'
import { sourceTitle } from './report-view.ts'
import { useDocumentViewer } from './viewer-context.ts'

interface Props {
  identity: Identity
  version: ArtifactVersion
  sources: readonly ReportSource[]
  numbers: ReadonlyMap<string, number>
}

export function SourcedB1Picker({ identity, version, sources, numbers }: Props) {
  const project = useProjectResearchHandoff()
  const viewer = useDocumentViewer()
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  if (!SOURCED_B1 || project?.researchProjectId !== version.projectId || !viewer || !isB1ResearchVersion(version))
    return null
  const choices = sources.flatMap((source) => {
    const number = numbers.get(source.sourceId)
    return number === undefined ? [] : [{ id: source.sourceId, label: `Citation ${number} · ${sourceTitle(source)}` }]
  })
  if (!choices.length) return null
  const citationA = choices.find(({ id }) => id === a)
  const citationB = choices.find(({ id }) => id === b)
  return (
    <fieldset className="sourced-b1-picker">
      <legend>Research for Finch B1</legend>
      <CitationChoice label="Direction A citation" choices={choices} value={a} onChange={setA} />
      <CitationChoice label="Direction B citation" choices={choices} value={b} onChange={setB} />
      <button
        type="button"
        className="pill"
        disabled={!citationA || !citationB}
        onClick={() => {
          if (!citationA || !citationB) return
          viewer.leaveFor(() =>
            project.go({
              view: 'studio',
              brief: true,
              research: {
                account: accountOf(identity),
                projectId: version.projectId,
                artifactId: version.artifactId,
                title: version.title ?? 'Research report',
                versionNumber: version.versionNumber,
                citations: [citationA.label, citationB.label],
                input: {
                  versionId: version.id,
                  sourceId: version.sourceId,
                  sha256: version.sourceHash,
                  citationA: citationA.id,
                  citationB: citationB.id,
                },
              },
            }),
          )
        }}
      >
        Use this Research in B1
      </button>
    </fieldset>
  )
}

function CitationChoice({
  label,
  choices,
  value,
  onChange,
}: {
  label: string
  choices: readonly { id: string; label: string }[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className="field">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Choose a citation</option>
        {choices.map(({ id, label: words }) => (
          <option key={id} value={id}>
            {words}
          </option>
        ))}
      </select>
    </label>
  )
}

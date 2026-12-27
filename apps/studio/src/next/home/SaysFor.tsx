// What a project is for, written in Home's first piece while nobody has said it (docs/plans/where-it-takes-me.md). It is the brief's
// own two steps, proposed and accepted, by whoever may do both: with a key each, so with no reply the same is asked for again.
import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { MissionReceipt, ProjectSummary } from '@sophia/contracts'
import { decideMissionChange, proposeMissionChange } from '../../api/mission.ts'
import { useAdmission } from '../../api/useAdmission.ts'
import { missionKey } from '../../features/mission/mission-view.ts'
import { Press, saidOf } from './Begin.tsx'
import { SAYS_FOR } from './begin.ts'

const MOST = 2000

interface Props {
  token: string
  project: ProjectSummary
  onSaid: (words: string) => void
}

function useSays(token: string, projectId: string) {
  const client = useQueryClient()
  const accepts = useRef({ of: '', key: '' })
  const { state, send } = useAdmission<string, MissionReceipt>(async (key, statement) => {
    if (accepts.current.of !== key) accepts.current = { of: key, key: crypto.randomUUID() }
    const { decisionId, decisionRevision } = await proposeMissionChange(token, projectId, key, {
      kind: 'mission',
      statement,
      supportingEntryIds: [],
    })
    if (decisionId === null || decisionRevision === null) throw new Error('No proposal came of it')
    const decision = { decision: 'accept', expectedRevision: decisionRevision } as const
    return decideMissionChange(token, projectId, decisionId, accepts.current.key, decision)
  })
  const says = async (words: string) => {
    const done = await send(words)
    void client.invalidateQueries({ queryKey: missionKey(projectId) })
    return done !== undefined
  }
  return { state, says }
}

export function SaysFor({ token, project: { projectId, title }, onSaid }: Props) {
  const { state, says } = useSays(token, projectId)
  const [value, setValue] = useState('')
  const [sending, again] = [state.status === 'sending', state.status === 'unknown']
  const words = value.trim()
  return (
    <>
      <p className="hb-where">{title}</p>
      <h2>{SAYS_FOR.title(title)}</h2>
      <p className="hb-teach">{SAYS_FOR.more}</p>
      <form
        className="hb-acts"
        onSubmit={(e) => {
          e.preventDefault()
          if (words !== '' && !sending) void says(words).then((done) => done && onSaid(words))
        }}
      >
        <textarea
          className="hb-field"
          rows={2}
          maxLength={MOST}
          aria-label={SAYS_FOR.title(title)}
          placeholder={SAYS_FOR.field}
          value={value}
          readOnly={sending || again}
          onChange={(e) => setValue(e.target.value)}
        />
        <Press {...{ sending, again }} words={SAYS_FOR} ready={words !== ''} done={null} />
        <p className="hb-said-of" role="status">
          {saidOf(state, SAYS_FOR.unsure)}
        </p>
      </form>
    </>
  )
}

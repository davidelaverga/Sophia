// The first project, made where Home says to: its name and one press, by the action the Studio already has (api/client.ts, one key
// for each asking, so one with no reply is never made twice). Once it is made, one is in it.
import { useState } from 'react'
import type { ProjectCreated } from '@sophia/contracts'
import { createProject } from '../../api/client.ts'
import { useAdmission } from '../../api/useAdmission.ts'

/** As long as a project's name can be (features/personal/name-limit.ts). */
const MOST = 180
const WORDS = {
  field: 'Project name',
  go: 'Create this project',
  going: 'Creating…',
  unknown: 'No reply yet, so it may already exist. Try again: it won’t be created twice.',
  again: 'Try again',
}

export function FirstProject({ token, onCreated }: { token: string; onCreated: (projectId: string) => void }) {
  const [title, setTitle] = useState('')
  const { state, send } = useAdmission<string, ProjectCreated>((key, name) => createProject(token, key, name))
  const { status } = state
  const ready = title.trim() !== '' && status !== 'sending'
  const create = async () => {
    if (!ready) return
    const made = await send(title.trim())
    if (made) onCreated(made.projectId)
  }
  const said = status === 'unknown' ? WORDS.unknown : status === 'rejected' ? state.error.message : ''
  return (
    <form
      className="hb-acts"
      onSubmit={(e) => {
        e.preventDefault()
        void create()
      }}
    >
      <input
        className="hb-field"
        aria-label={WORDS.field}
        placeholder={WORDS.field}
        maxLength={MOST}
        value={title}
        readOnly={status === 'unknown' || status === 'sending'}
        onChange={(e) => setTitle(e.target.value)}
      />
      <button type="submit" className="hb-act" data-primary={ready || undefined} aria-disabled={!ready || undefined}>
        {status === 'sending' ? WORDS.going : status === 'unknown' ? WORDS.again : WORDS.go}
      </button>
      <p className="hb-said-of" role="status">
        {said}
      </p>
    </form>
  )
}

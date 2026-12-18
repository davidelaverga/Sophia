// The composer on the Build stage (02 section 5.3, «Tell Sophia · to the project»): see tell.ts for what it does.
import { useId, useState } from 'react'
import { openChat, tell, TELL_NOTE } from './tell.ts'

interface Props {
  account: string
  projectId: string
  /** The version on screen, «B2». */
  label: string
  inCall: boolean
  /** Why the page must not be loaded again now, in words, or null: something here would be lost with it. */
  held: string | null
}

export function Tell({ account, projectId, label, inCall, held }: Props) {
  const field = useId()
  const note = useId()
  const [words, setWords] = useState('')
  const [why, setWhy] = useState<string | null>(null)
  const send = () => {
    const stays = tell({ account, projectId, words, inCall, held })
    setWhy(stays)
    if (stays === null) openChat()
  }
  return (
    <section className="vt-card vc-tell" aria-label="Tell Sophia">
      <form
        className="vt-form"
        onSubmit={(event) => {
          event.preventDefault()
          send()
        }}
      >
        <label htmlFor={field} className="vt-head">
          Tell Sophia
        </label>
        <textarea
          id={field}
          className="vt-words"
          rows={2}
          placeholder={`About ${label}, to the project`}
          aria-describedby={note}
          value={words}
          onChange={(event) => setWords(event.target.value)}
        />
        <div className="vt-row">
          <button type="submit" className="vn-pill" aria-disabled={words.trim() === ''}>
            Open in the room’s chat
          </button>
        </div>
        <p id={note} className="vt-note">
          {TELL_NOTE}
        </p>
        {why && (
          <p className="vt-note" role="status" data-tell-note>
            {why}
          </p>
        )}
      </form>
    </section>
  )
}

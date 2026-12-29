// All that was said in the person's own space, each its own piece of the stage (Said.tsx): what is served with the rows it has everywhere
// (Conversation.tsx), and what was said aloud.
import { useCallback, useState } from 'react'
import { RowView } from '../../features/personal/Conversation.tsx'
import type { SelfSpaceProps } from '../../features/personal/face/self-props.ts'
import type { Entry } from './said.ts'
import { Said } from './Said.tsx'
import { useSelf } from './store.ts'
import { useFresh } from './use-self.ts'

/** The day's own name opens nothing here: each is gone to by its name, at the side. */
const nothing = () => undefined

interface Props {
  props: SelfSpaceProps
  entries: readonly Entry[]
  page: boolean
}
export function Talked({ props, entries, page }: Props) {
  const { turns, actions, list, earlier } = props
  const waits = props.rows.some((row) => row.kind === 'typing')
  const [noteAt, setNoteAt] = useState<string | null>(null)
  const fresh = useFresh(entries)
  const { fixing } = useSelf()
  const box = useCallback(
    (el: HTMLDivElement | null) => {
      list.current = el
    },
    [list],
  )
  return (
    <div ref={box} id="c-log" className="self-talked" role="group" aria-label="Conversation with Sophia" tabIndex={-1}>
      {page && earlier.more && (
        <button type="button" className="self-earlier" disabled={earlier.reading} onClick={earlier.read}>
          {earlier.reading ? 'Reading…' : 'Show earlier days'}
        </button>
      )}
      {entries.map((entry) => (
        <Said
          key={entry.key}
          {...{ entry, page, waits }}
          fixing={fixing === entry.key}
          fresh={fresh(entry.key)}
          row={entry.row && <RowView row={entry.row} {...{ turns, noteAt, setNoteAt, actions }} onDays={nothing} />}
        />
      ))}
    </div>
  )
}

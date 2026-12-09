// Searching Tasks: one field at the head of the view (`/` reaches it, Escape clears it, then leaves it). It narrows the
// goals' rail to the goals whose title or tasks match, and its words reach each plan's board (SearchQuery), where tasks
// that don't match step back, as a lens does: nothing moves.
import { createContext, useRef } from 'react'
import { Search } from '@sophia/ui'
import { useCommands } from '../../app/useCommands.ts'

/** What Tasks is searched for, as typed; empty when nothing is. */
export const SearchQuery = createContext('')

export { answers } from './task-search.ts'

export function TaskSearch({
  query,
  onChange,
  tasksOnly = false,
}: {
  query: string
  onChange: (query: string) => void
  tasksOnly?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const label = tasksOnly ? 'Search tasks' : 'Search goals and tasks'
  useCommands([
    {
      id: 'search-tasks',
      words: label,
      group: 'view',
      key: '/',
      also: ['find'],
      run: () => input.current?.focus(),
    },
  ])
  return (
    <Search
      ref={input}
      className="resource-search task-search"
      aria-label={label}
      aria-keyshortcuts="/"
      placeholder={tasksOnly ? 'Search tasks…' : 'Search goals, tasks, people…'}
      value={query}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        if (query) onChange('')
        else input.current?.blur()
      }}
      tip={{ label: 'Search', keys: '/', side: 'bottom' }}
    />
  )
}

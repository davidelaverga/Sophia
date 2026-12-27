// What can be asked for by key on the pilot's Home, as in today's places (features/personal/Places.tsx): the palette, the index of keys that the
// account's menu opens, where one can go, and the padlock. A letter alone is written to Sophia here (talk/use-calls.ts), so none of these has one.
import type { ProjectSummary } from '@sophia/contracts'
import { CommandsHost } from '../../app/CommandsHost.tsx'
import type { Place } from '../../app/route.ts'
import { useCommands } from '../../app/useCommands.ts'

interface Props {
  projects: readonly ProjectSummary[]
  locked: boolean
  onGo: (place: Place) => void
  onOpen: (projectId: string) => void
  onLock: () => void
}

export function HomeCommands({ projects, locked, onGo, onOpen, onLock }: Props) {
  useCommands([
    { id: 'personal', words: 'Personal', group: 'go', also: ['sophia', 'companion'], run: () => onGo('personal') },
    { id: 'work', words: 'Your projects', group: 'go', run: () => onGo('work') },
    ...(locked ? [] : [{ id: 'lock', words: 'Lock your space', group: 'do' as const, run: onLock }]),
  ])
  // Offered once what is typed names it.
  useCommands(
    projects.map((p) => ({
      id: `project:${p.projectId}`,
      words: `Open ${p.title}`,
      group: 'go' as const,
      typed: true,
      run: () => onOpen(p.projectId),
    })),
  )
  return <CommandsHost tips={false} />
}

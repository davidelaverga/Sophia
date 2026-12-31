// Offers what there is in every project while the search is open (app/Palette.tsx), and only then: nothing of it is read before one looks for something.
import { useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Everywhere } from '../../app/everywhere.ts'
import { useCommands } from '../../app/useCommands.ts'
import { useAll } from '../map/use-all.ts'
import { projectsQuery } from '../personal/usePersonal.ts'
import { foundIn } from './found.ts'

export interface EverythingProps extends Everywhere {
  /** Whether all of it is here to be found. */
  onRead: (reading: boolean) => void
}

export function Everything({ identity, on, go, all, open, onRead }: EverythingProps) {
  const projects = useQuery(projectsQuery(identity))
  const { each, state } = useAll(projects.data?.projects, identity)
  const found = useMemo(() => foundIn(each, { on, all, open }), [each, on, all, open])
  useCommands(found)
  // In a project there was no way to one's own space but by the bar.
  useCommands(
    [{ id: 'personal', words: 'Personal', group: 'go', also: ['sophia', 'companion'], run: () => go('personal') }],
    on !== null,
  )
  const reading = projects.isPending || state === 'reading'
  useEffect(() => onRead(reading), [reading, onRead])
  return null
}

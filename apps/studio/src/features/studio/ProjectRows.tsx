// What one may do with a project, as its menu has it: by its name in today's Studio (ProjectName.tsx), and under all of them in the pilot's (ProjectPick.tsx).
import { Icon, MenuItem } from '@sophia/ui'
import { grows } from '../../app/panel/worn.ts'

export type Chosen = 'rename' | 'leave' | 'activity' | 'archive'

/** What may be done with the project, by whom. */
export interface RowsProps {
  admin: boolean
  archivable: boolean
  choose: (is: Chosen) => () => void
}
export function ProjectRows({ admin, archivable, choose }: RowsProps) {
  const pages = grows()
  const row = (is: Chosen, today: string, page: string) => (
    <MenuItem onClick={choose(is)}>
      {pages ? <span>{page}</span> : today}
      {pages && <Icon name="forward" />}
    </MenuItem>
  )
  return (
    <>
      {admin && row('rename', 'Rename…', 'Rename')}
      {admin && row('activity', 'Activity', 'Activity')}
      {admin && archivable && row('archive', 'Archive project…', 'Archive')}
      {row('leave', 'Leave project…', 'Leave project')}
    </>
  )
}

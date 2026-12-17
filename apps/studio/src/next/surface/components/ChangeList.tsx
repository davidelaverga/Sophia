// What changed in a version, from component up to page. Each group opens its change when an action is bound to it.
import { Button } from '@sophia/ui'
import { groupName, LEVEL_WORDS, orderedGroups } from './change-view.ts'
import type { ChangeGroup } from './change-view.ts'

export interface ChangeListProps {
  groups: readonly ChangeGroup[]
  onOpenChange?: (() => void) | undefined
}

export function ChangeList({ groups, onOpenChange }: ChangeListProps) {
  return (
    <div className="vs-changes" role="group" aria-label="What changed">
      {orderedGroups(groups).map((group) => (
        <section key={`${group.level}:${group.name}`} className="vs-change-group" data-level={group.level}>
          <h3 className="vs-change-head">
            <span className="vs-change-level">{LEVEL_WORDS[group.level]}</span>
            {onOpenChange ? (
              <Button kind="text" className="vs-change-open" aria-label={groupName(group)} onClick={onOpenChange}>
                {group.name}
              </Button>
            ) : (
              <span>{group.name}</span>
            )}
          </h3>
          <ul>
            {group.changes.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

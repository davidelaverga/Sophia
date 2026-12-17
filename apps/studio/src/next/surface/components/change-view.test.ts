import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { countWords, groupName, orderedGroups } from './change-view.ts'
import type { ChangeGroup } from './change-view.ts'

const group = (level: ChangeGroup['level'], name: string, n = 1): ChangeGroup => ({
  level,
  name,
  changes: Array.from({ length: n }, (_, i) => `change ${i}`),
})

describe('the ChangeList words', () => {
  it('orders groups from component up to page, keeping the given order within a level', () => {
    const ordered = orderedGroups([
      group('page', 'Home'),
      group('section', 'Header'),
      group('component', 'Logo'),
      group('component', 'Title'),
    ])
    assert.deepEqual(
      ordered.map((g) => g.name),
      ['Logo', 'Title', 'Header', 'Home'],
    )
  })

  it('counts changes in words and names a group by level, name and count', () => {
    assert.equal(countWords(1), '1 change')
    assert.equal(countWords(2), '2 changes')
    assert.equal(groupName(group('section', 'Header', 2)), 'Section Header, 2 changes')
  })
})

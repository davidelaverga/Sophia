// Some months of what Mara has had made (`fx=map,self=many`): more than there is room for where it is put away, each of its own and on its paper.
import { adds } from '../src/next/self/acts.ts'
import type { PaperOf } from '../src/next/self/taste.ts'
import { Checklist } from '../src/next/self/things/list.ts'
import type { Space } from '../src/next/self/types.ts'

const MADE: readonly { name: string; paper: PaperOf; day: Date; items: readonly string[] }[] = [
  {
    name: 'Birthday for Papá',
    paper: 'peach',
    day: new Date(2026, 9, 3, 19),
    items: ['A table for eight', 'The good olive oil'],
  },
  {
    name: 'Reading list',
    paper: 'night',
    day: new Date(2026, 9, 11, 22),
    items: ['The one Inés lent me', 'Something short', 'Poems'],
  },
  { name: 'Winter coat', paper: 'sky', day: new Date(2026, 9, 24, 13), items: ['Warm, not heavy', 'Navy, or grey'] },
  {
    name: 'Questions for the doctor',
    paper: 'mint',
    day: new Date(2026, 10, 2, 9),
    items: ['The knee, on stairs', 'How often to run'],
  },
  {
    name: 'What to cook',
    paper: 'peach',
    day: new Date(2026, 10, 9, 18),
    items: ['Lentils', 'Papá’s rice', 'Soup for two days'],
  },
  {
    name: 'Budget',
    paper: 'white',
    day: new Date(2026, 10, 20, 20),
    items: ['Rent', 'The move', 'The sea in January'],
  },
  {
    name: 'Presents',
    paper: 'peach',
    day: new Date(2026, 11, 1, 20),
    items: ['Inés: the blue notebook', 'Papá: slippers'],
  },
  { name: 'The van', paper: 'white', day: new Date(2026, 11, 14, 11), items: ['Ask Luca', 'Boxes', 'Saturday, early'] },
]
export function startMany(space: Space): void {
  for (const [i, { name, paper, day, items }] of MADE.entries()) {
    const list = new Checklist(space, {
      id: `had-${String(i)}`,
      name,
      file: `${name}.txt`,
      what: `What you told her on ${day.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`,
      made: day,
      items: items.map((t) => ({ t, done: false })),
    })
    list.wears({ paper, letters: 'plain' })
    adds(list)
  }
}

// A pill card: one sentence, its scope line and one pill. The lightest weight on Home.
import { bound, element, on, privateScope, words } from './build.ts'
import type { SurfaceSpec } from '../validate.ts'

export function pillCardSpec(): SurfaceSpec {
  return {
    root: 'p1',
    state: { busy: { p1: false } },
    elements: {
      p1: element(
        'Card',
        { candidateId: 'reply:5d21c8a0', weight: 'pill', lead: false, source: 'simulated' },
        { slots: { body: ['p1s', 'p1l'], evidence: [], actions: ['p1b'] }, on: on('open', 'openFocus') },
      ),
      p1s: element('Sentence', {
        icon: 'reply',
        parts: [...words('Mara replied to your note on', 'Finch'), { text: '.' }],
      }),
      p1l: element('ScopeLine', {
        scope: privateScope,
        state: { tone: 'wait', words: 'Waiting on you' },
        due: null,
      }),
      p1b: element(
        'PillButton',
        { label: 'Mark seen', primary: true, busy: bound('/busy/p1') },
        { on: on('press', 'markSeen') },
      ),
    },
  }
}

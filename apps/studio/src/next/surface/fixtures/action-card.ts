// The action card of contract 04 section 2: a version ready for approval, one tile of evidence, two pills.
import { bound, element, finchScope, on, words } from './build.ts'
import type { SurfaceSpec } from '../validate.ts'

export function actionCardSpec(): SurfaceSpec {
  return {
    root: 'c1',
    state: { busy: { c1: false } },
    elements: {
      c1: element(
        'Card',
        { candidateId: 'approval-wanted:7f3a0c1e', weight: 'action', lead: true, source: 'simulated' },
        {
          slots: { body: ['c1s', 'c1l'], evidence: ['c1t'], actions: ['c1b2', 'c1b1'] },
          on: on('open', 'openFocus'),
        },
      ),
      c1s: element('Sentence', {
        icon: 'version',
        parts: [...words('Finch', 'B2'), { text: ' is ready for your approval.' }],
      }),
      c1l: element('ScopeLine', {
        scope: finchScope,
        state: { tone: 'wait', words: 'Waiting on you' },
        due: null,
      }),
      c1t: element(
        'Tile',
        { label: 'Version B2', sub: 'Interactive prototype', kind: 'version' },
        { on: on('open', 'openRecord') },
      ),
      c1b2: element('PillButton', { label: 'Open B2', primary: false, busy: false }, { on: on('press', 'openRecord') }),
      c1b1: element(
        'PillButton',
        { label: 'Review and approve', primary: true, busy: bound('/busy/c1') },
        { on: on('press', 'openApproval') },
      ),
    },
  }
}

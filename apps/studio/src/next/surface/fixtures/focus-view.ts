// A focus view: the approval card expanded in place, with the build stages, what changed and one pinned note.
import { bound, element, finchScope, on, words } from './build.ts'
import type { SurfaceSpec } from '../validate.ts'

export function focusViewSpec(): SurfaceSpec {
  return {
    root: 'f1',
    state: { busy: { f1: false }, resolved: { n1: false } },
    elements: {
      f1: element(
        'FocusView',
        { candidateId: 'approval-wanted:7f3a0c1e', title: 'Approve Finch B2' },
        {
          slots: { body: ['f1l', 'f1s', 'f1g', 'f1c', 'f1n'], evidence: ['f1t'], actions: ['f1b'] },
          on: on('close', 'closeFocus'),
        },
      ),
      f1l: element('ScopeLine', { scope: finchScope, state: { tone: 'wait', words: 'Waiting on you' }, due: null }),
      f1s: element('Sentence', { icon: 'version', parts: words('Approving sends', 'B2') }),
      f1g: element('StageList', {
        stages: [
          { name: 'Designed', state: 'done', at: null },
          { name: 'Reviewed', state: 'now', at: null },
          { name: 'Built', state: 'unknown', at: null },
        ],
      }),
      f1c: element(
        'ChangeList',
        { groups: [{ level: 'section', name: 'Header', changes: ['Shorter title', 'Larger logo'] }] },
        { on: on('openChange', 'openRecord') },
      ),
      f1n: element(
        'PinNote',
        {
          index: 1,
          text: 'Can the logo sit a little lower?',
          author: 'Ines',
          versionLabel: 'B2',
          resolved: bound('/resolved/n1'),
        },
        { on: on('select', 'openRecord') },
      ),
      f1t: element(
        'Tile',
        { label: 'Version B2', sub: 'Interactive prototype', kind: 'version' },
        { on: on('open', 'openRecord') },
      ),
      f1b: element(
        'PillButton',
        { label: 'Approve B2', primary: true, busy: bound('/busy/f1') },
        { on: on('press', 'approveVersion') },
      ),
    },
  }
}

// The notes the person keeps, as one more paper behind the field: put away it has their own words, and open it is the notes themselves
// (NotesPanel.tsx), which React draws in it. They have no versions here, and nothing beside them.
import type { Thing } from './types.ts'

export const NOTES = 'notes'
export interface NotesPaper extends Thing {
  /** Where they are drawn, open. */
  panel: HTMLElement
  /** What they say, put away. */
  says: (texts: readonly string[]) => void
}

export function notesPaper(onOpen: (on: boolean) => void): NotesPaper {
  const [el, seen, panel] = ['article', 'ul', 'div'].map((tag) => document.createElement(tag))
  if (!el || !seen || !panel) throw new Error('No page to draw on')
  el.className = 'self-thing self-notes'
  el.ariaLabel = 'Your notes'
  el.append(seen, panel)
  return {
    id: NOTES,
    name: 'Your notes',
    el,
    wide: 440,
    made: new Date(0),
    versions: [],
    at: -1,
    compares: false,
    comparable: false,
    how: null,
    rests: null,
    stays: () => undefined,
    panel,
    says: (texts) => {
      seen.replaceChildren(
        ...texts.map((text) => {
          const line = document.createElement('li')
          line.textContent = text
          return line
        }),
      )
    },
    open: onOpen,
    show: () => undefined,
    compare: () => undefined,
    keep: () => undefined,
    goBack: () => undefined,
    undo: () => undefined,
    copy: () => Promise.resolve(),
    save: () => undefined,
  }
}

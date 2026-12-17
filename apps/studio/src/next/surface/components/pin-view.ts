// The PinNote's words. Resolved is a word, not only a colour. Pure.
export interface PinFacts {
  readonly index: number
  readonly author: string
  readonly versionLabel: string
  readonly resolved: boolean
}

export const stateWord = (resolved: boolean): string => (resolved ? 'Resolved' : 'Not resolved')

/** The marker's accessible name: which note, whose, on which version, and whether it is resolved. */
export const markerName = ({ index, author, versionLabel, resolved }: PinFacts): string =>
  `Note ${index}, ${author}, ${versionLabel}, ${stateWord(resolved).toLowerCase()}`

/** The marker's tip, which says what pressing does. */
export const markerTip = (selected: boolean): string => (selected ? 'Deselect note' : 'Select note')

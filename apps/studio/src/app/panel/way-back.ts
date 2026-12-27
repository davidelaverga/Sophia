// A panel that gives way to another says how to come back to it, and the one that opens has a Back for it (docs/plans/panels-grow.md): one goes
// on and back in the same panel, whichever part of the app each belongs to. Closing it closes it. Outside React.
/** What opens may still be on its way: later than this, it was opened by something else. */
const LASTS = 1200

let said: { back: () => void; at: number } | null = null

export const comesBack = (back: () => void): void => {
  said = { back, at: performance.now() }
}
/** The one there is, for whoever opens now; it is theirs once they are here (`taken`). */
export const wayBack = (): (() => void) | null => (said && performance.now() - said.at < LASTS ? said.back : null)
export const taken = (): void => {
  said = null
}

/** Whether what opens now is come back to. */
let returns = 0
export const goesBack = (): void => {
  returns = performance.now()
}
export const isReturn = (): boolean => performance.now() - returns < LASTS / 4

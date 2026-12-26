// The arrow keys between Home's cards (07, I-7: every action by the keyboard alone). Tab still walks every control;
// the arrows walk the cards themselves, in the order the document has them, which is the order the rules gave. Pure.
// With Alt held, the same keys carry the card that has the focus to that place instead (the keyboard's way to do what a
// drag does, desk.ts): it changes places with the card that stood there, and keeps the focus.

/** The keys that move between cards, and which way. Home and End go to the first and the last. */
const STEP: Readonly<Record<string, number | 'first' | 'last'>> = {
  ArrowDown: 1,
  ArrowRight: 1,
  ArrowUp: -1,
  ArrowLeft: -1,
  Home: 'first',
  End: 'last',
}

/**
 * The card the focus goes to: `at` is the card that has it now, of `count`. Null when the key is not one of these,
 * when no card has the focus (the arrows keep their own meaning inside a field or a menu), or when there is nowhere
 * further to go: the ends do not wrap, so holding a key stops at the last card.
 */
export function cardAfter(key: string, at: number, count: number): number | null {
  const step = STEP[key]
  if (step === undefined || at < 0 || at >= count) return null
  const to = step === 'first' ? 0 : step === 'last' ? count - 1 : at + step
  return to < 0 || to >= count || to === at ? null : to
}

/** Whether a key press moves the card itself, not the focus: Alt alone with it, so no browser or system chord is taken. */
export const movesCard = (e: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): boolean =>
  e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey

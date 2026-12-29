// Which words put the light out in the page, or on (live-lamps.ts): only where that is all that was said. Pure.
const OUT =
  /^(?:ok(?:ay)?,? |well,? )?(?:good ?night|(?:turn|switch) (?:off|out|down) the lights?|(?:turn|switch) the lights? (?:off|out|down)|lights? (?:off|out)|(?:make it|go|switch to) dark(?: mode)?|dark mode)(?:,? (?:please|sophia))*[.!]*$/iu
const ON =
  /^(?:ok(?:ay)?,? |well,? )?(?:good ?morning|(?:turn|switch) on the lights?|(?:turn|switch) the lights? on|lights? on|(?:make it|go|switch to) light(?: mode)?|light mode)(?:,? (?:please|sophia))*[.!]*$/iu

/** Pure: which of the two is asked for; null where neither is. */
export const lightAsked = (says: string): 'dark' | 'light' | null =>
  OUT.test(says.trim()) ? 'dark' : ON.test(says.trim()) ? 'light' : null

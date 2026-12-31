// The PillButton's words. Pure.
export const SENDING_WORDS = 'Sending…'

export const AGAIN_WORDS = 'Try again'

/**
 * A busy pill says what it is doing in place of its label, and a pill whose press may be made again says that; the
 * width stays the cell's.
 */
export const pillWords = (label: string, busy: boolean, again = false): string => {
  if (busy) return SENDING_WORDS
  return again ? AGAIN_WORDS : label
}

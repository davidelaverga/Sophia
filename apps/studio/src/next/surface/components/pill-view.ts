// The PillButton's words. Pure.
export const SENDING_WORDS = 'Sending…'

/** A busy pill says what it is doing in place of its label; the width stays the cell's. */
export const pillWords = (label: string, busy: boolean): string => (busy ? SENDING_WORDS : label)

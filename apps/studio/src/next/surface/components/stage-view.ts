// The StageList's words (design 02 section 5.4): a stage that is unknown says "not confirmed" and never reads as done.
export type StageState = 'done' | 'now' | 'next' | 'unknown'

export const STAGE_WORDS: Readonly<Record<StageState, string>> = {
  done: 'done',
  now: 'now',
  next: 'next',
  unknown: 'not confirmed',
}

export interface StageFacts {
  readonly name: string
  readonly state: StageState
  readonly at: string | null
}

/** One stage read aloud: its name, its state in words, and when, if known. */
export function stageLabel({ name, state, at }: StageFacts): string {
  return `${name}: ${STAGE_WORDS[state]}${at ? `, ${at}` : ''}`
}

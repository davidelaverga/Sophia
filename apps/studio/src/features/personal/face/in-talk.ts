// What is written in the middle of a talk aloud with Sophia is said to her in it, and isn't sent as a message besides. Told by whoever has the talk
// (next/self/director.ts); in today's app nobody does, and all that is written is sent.
type Takes = (text: string) => boolean

let takes: Takes | null = null
export const saidInTalkBy = (is: Takes | null): void => {
  takes = is
}
/** Whether she has it already. */
export const saidInTalk: Takes = (text) => takes?.(text) ?? false

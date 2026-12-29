// What the board has her told while a page is written (prototypes/board, tell.tsx), as it is here, where the drawing is made before their eyes: she speaks of
// what she draws, and asks for nothing that can't be done yet. Whatever else it says is passed on as it is. Pure.
import type { Drawn } from './live-drawing.ts'
import { saidOf } from './live-easel.ts'

const FOCUS = /^(On their screen now: the section “[^”]*”[^.]*\.)[\s\S]*?(?= This is only for you to know)/u
const FILLS = /still being finished|needs a little longer|drawing is nearly there/u
const ASKS = /ask in one short sentence what they know about this already[^.]*\./u
const NOT_YET =
  'Its drawing is being made this moment, and nothing on it can be used yet: until you are told that it is there, never ask them to try, press, change or watch anything.'
const LATER = 'Ask nothing, invite them to nothing, and do not mention waiting. Your lines follow by themselves.'

const listed = (names: readonly string[]): string => names.flatMap((name) => saidOf(name) ?? []).join(', ')
/** Said by her as she draws: what is there by now, and what she is at. */
export function drawsCue({ has, at }: Drawn): string {
  const [there, next] = [listed(has), at === null ? null : saidOf(at)]
  return `You are drawing it before their eyes this moment.${there ? ` On it so far: ${there}.` : ''}${next ? ` You are at: ${next}.` : ''} Say one short, natural sentence, as one does who draws and talks: name what you are drawing${there || next ? '' : ' in general words'}, and what it is there for. ${LATER}`
}
/** Null where nothing is to be said: she speaks of the drawing by herself (live-board.ts). */
export function asItIs(says: string, drawn: Drawn | null): string | null {
  const cue = says.replace(
    ASKS,
    'say in one short sentence where one meets this in everyday life. That is no question: they would have to wait with their answer.',
  )
  if (drawn === null || drawn.isWhole) return FILLS.test(cue) && drawn?.isWhole ? overCue(drawn) : cue
  // Of a second one she speaks only once she has nothing left to say of the first; and before there is any of it, only where it takes long.
  if (FILLS.test(cue)) return drawn.before > 0 || drawn.isAwaited ? drawsCue(drawn) : null
  // What is there already can be used, whatever is drawn after it.
  return drawn.before > 0 ? cue : cue.replace(FOCUS, `$1 ${NOT_YET}`)
}
const overCue = ({ has }: Drawn): string =>
  `The drawing is there, and you look it over once more. On it: ${listed(has) || 'what you drew'}. Say one short sentence about what one sees on it. ${LATER}`
export const isFocus = (says: string): boolean => FOCUS.test(says)
/** From here on it can be used, and she may say so. */
export const canBeUsed = (focus: string | null): string =>
  `The drawing is there now, and it can be used.${focus ? ` ${focus}` : ' This is only for you to know. Say nothing about it now.'}`

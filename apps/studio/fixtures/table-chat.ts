// What is only talked of, in the evening at the table: she answers, and nothing on the table changes. Simulated: she knows of this evening and of no other, and
// says so rather than making something up.
import { hers, toNow } from '../src/next/self/acts.ts'
import { pause, writes, type Going } from './self-act.ts'

interface Says {
  is: RegExp
  says: string
  /** She looks it up first; where, is said with it. */
  looksUp?: boolean
}
const ALL: readonly Says[] = [
  {
    is: /\b(?:how old|oldest|who invented|where do) .*gears?|\bgears?\b.*\b(?:invented|come from)\b/u,
    says: 'The oldest ones that were found are from China, about 2,400 years old. I have that from Wikipedia.',
    looksUp: true,
  },
  {
    is: /\b(?:what do you think|do you like|is it a good)\b.*\b(?:wood|toys?|by hand|idea|present|gift)/u,
    says: 'I like it. He’ll keep what you made longer than what you bought.',
  },
  {
    is: /\b(?:too (?:young|old|hard|difficult)|can he|will he manage|is seven)\b/u,
    says: 'Seven is a good age for it. Let him find out by himself which way it turns.',
  },
  {
    is: /\b(?:two (?:people|kids|children)|both of (?:them|us)|two at once)\b/u,
    says: 'Then they have to agree. Turned against each other, neither one moves. Turned together, it’s half the work for each.',
  },
  {
    is: /\bhow are you\b/u,
    says: 'Well, thank you. I like it when something turns out of a drawing.',
  },
]
/** Asked, and not asked for: it is a question of anything, and no order. */
const QUESTION = /^(?:what|who|why|how|when|where|which|is|are|do|does|did|can|could|would|should|tell me)\b.*\??$/u
const UNKNOWN =
  'In this simulation I only know of this evening, so I’d be making it up. Ask me about the toy, the letter or the way to Inés.'
export function talkOf(text: string): ((a: Going) => Promise<void>) | null {
  const one = ALL.find(({ is }) => is.test(text))
  if (!one && !QUESTION.test(text)) return null
  return async (a) => {
    toNow()
    if (one?.looksUp) {
      hers('check', 'is looking it up')
      await pause(1700, a)
    }
    await writes(one?.says ?? UNKNOWN, a)
  }
}

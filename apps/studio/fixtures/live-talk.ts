// The same talk over her real voice (`fx=map,self=voice` in the live program, live/server.mjs): the page's own (next/self/talk), with the voice that was tried
// (live-voice.ts) behind its port. She only talks: what she could make in the live program is told her not to be here. It costs what the voice costs.
import { direct } from '../src/next/self/director.ts'
import { set } from '../src/next/self/store.ts'
import { NoTalk, type Opens } from '../src/next/self/talk/port.ts'
import { talksBy } from '../src/next/self/talk/talk.ts'
import { doesAsked } from '../src/next/home/talk/does.ts'
import * as voice from './live-voice.ts'

const ONLY =
  'In this talk you only talk. You can’t write, paint, plan, search, book or send anything here, and you have no list of what you can do. Hand over whatever they ask to be done, and wait to be told what came of it. Speak in the language they speak, briefly.'
const HELLO = 'Greet them warmly in one short sentence, in English, and ask openly what is on their mind. Then wait.'

const opens: Opens = async (hears) => {
  try {
    await voice.begins({
      joined: () => {
        voice.tells('does', ONLY)
        voice.tells('says', HELLO)
        hears.joined()
      },
      words: (who, delta, from, to) => {
        if (who === 'you' || !voice.isCut()) hears.words(who, delta, from, to)
      },
      asked: hears.asked,
      sounds: hears.sounds,
      weak: hears.weak,
      unplugged: hears.unplugged,
      over: (why) => hears.over(why?.includes('limit') ? 'limit' : 'lost'),
    })
  } catch (e) {
    const mic = e instanceof voice.NoTalk ? e.mic : null
    throw new NoTalk(mic === 'blocked' ? 'blocked' : mic === 'none' ? 'noMic' : 'unavailable')
  }
  return {
    mutes: voice.mutes,
    cuts: () => {
      voice.cutsHer()
      voice.tells('knows', 'They cut in: the rest wasn’t heard. Say nothing now, and listen.')
    },
    did: (id, what) =>
      voice.tells(
        'says',
        what
          ? `It was done on their page: ${what} Say so in one short sentence.`
          : 'Nothing was done on their page. If they only wanted to talk, answer them. If they asked for something to be made or done, say in one sentence that you can’t do that here yet.',
        id,
      ),
    puts: ({ text, isLast }) => {
      voice.tells('knows', `You misheard them. What they really said is: “${text}”`)
      if (isLast) voice.tells('says', 'Answer that now, briefly, and don’t dwell on the mistake.')
    },
    wrote: (text, did) =>
      voice.tells(
        'says',
        `They wrote this instead of saying it: “${text}” ${did ? `It was done: ${did} Say so` : 'Answer it aloud'}, briefly.`,
      ),
    micAgain: () =>
      voice.micAgain().catch((e: unknown) => {
        throw new NoTalk(e instanceof voice.NoTalk && e.mic === 'blocked' ? 'blocked' : 'noMic')
      }),
    loud: voice.loudness,
    ends: () => voice.ends(),
  }
}

export function startVoice(): void {
  direct(talksBy(opens, doesAsked))
  // The page asks by itself who is there; told anew, it has Talk.
  set({})
}

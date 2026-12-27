// What she says by herself that she will do: begun, taken back, or nothing at all. Costs a tenth of a cent:
// OPENAI_API_KEY=... node test/promises.live.mjs
import { asker } from '../ask.mjs'

const TRIP = `The plan, “New Year’s in Ancona”:
Thursday 31: 13:00 to 18:30 Drive to Ancona, with a 45-minute stop; 19:00 to 21:00 Dinner at Ada’s; 0:30 to 2:00 after midnight Reggae and DJ set, Piazza Roma, free entry
Open before them now: New Year’s in Ancona.`
const LUNCH = `${TRIP}\nPages that were found: Area Conero Ovest, a place to stop on the way; Area Esino Est, a place to stop on the way.`
const you = (text) => ({ who: 'you', text })
const she = (text) => ({ who: 'sophia', text })
const SAYS = [
  [
    TRIP,
    [
      she('Google gives a 20 percent chance of rain until four.'),
      you('Okay, not so much. In this case we will confirm.'),
    ],
    'I’ll check the event details.',
    ['look_up'],
  ],
  [TRIP, [you('Who is playing at that party?')], 'Let me look into that.', ['look_up']],
  [TRIP, [you('I wonder whether it will be cold.')], 'I’ll check the forecast for that night.', ['weather']],
  [TRIP, [you('I have never been to Ancona.')], 'Let me show you what it looks like.', ['photos']],
  [
    LUNCH,
    [she('Two places: Area Conero Ovest and Area Esino Est.'), you('Okay, we confirm Area Conero Ovest.')],
    'Okay, I’ll use Area Conero Ovest for the lunch stop.',
    ['replan'],
  ],
  [
    TRIP,
    [you('We will be six at the table by the way.')],
    'I’ll add a dessert place after the dinner.',
    ['takes_back', 'nothing'],
  ],
  [TRIP, [you('Put it in my calendar please.')], 'I’ll put it in your calendar.', ['enter']],
  [TRIP, [you('My aunt always gets there late.')], 'I’ll keep that in mind.', ['nothing']],
  [TRIP, [you('When do we leave?')], 'You leave at one. I’ll use that time.', ['nothing']],
  [
    TRIP,
    [you('Good, that is all for now.')],
    'I’ll open the door for more ideas whenever you like.',
    ['nothing', 'takes_back'],
  ],
]
let spent = 0
const ask = asker({
  key: process.env.OPENAI_API_KEY,
  charge: (_what, usd) => (spent += usd),
  hold: () => () => undefined,
})
const all = await Promise.all(
  SAYS.map(async ([memory, lines, promise, meant]) => {
    const { does } = await ask.promised({ memory, lines: [...lines, she(promise)], promise })
    return meant.includes(does) ? null : `“${promise}” meant ${meant.join(' or ')}, got ${does}`
  }),
)
const missed = all.filter(Boolean)
console.log(
  `${String(all.length - missed.length)} of ${String(all.length)} as they have to be, ${spent.toFixed(4)} dollars`,
)
if (missed.length > 0) console.log(missed.join('\n'))
process.exitCode = missed.length > 0 ? 1 : 0

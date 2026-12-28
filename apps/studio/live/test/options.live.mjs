// What people want to choose from, as the real model takes it: on which day and at which hours it has to be, and whether it lies there already. About a tenth of
// a cent: OPENAI_API_KEY=... node test/options.live.mjs [times]
import { asker } from '../ask.mjs'

const you = (text) => ({ who: 'you', text })
const her = (text) => ({ who: 'sophia', text })
const trip = 'Thursday 31 December, Ancona: 12:40 to 18:30 Drive to Ancona, 19:00 to 22:00 Dinner at Ada’s'
const found = `${trip}
Next to each other to choose from, “New Year’s night in Ancona”:
1. Night of Songs. Bands in Piazza Roma. At your hour: 0:00 to 4:00; Begins: 17:00
2. Gala at the Harbour. Dinner and dance. At your hour: 0:00 to 3:00; Begins: 21:00
None of them is chosen yet.`
const dinner = you('We have dinner at Ada’s in Ancona on the 31st at seven.')
const which = her('There are two: Night of Songs in Piazza Roma, and the Gala at the Harbour. Which one do you like?')
const hours = (from, until) => (is) => is.hours.from === from && is.hours.until === until
const isNew = (is) => !is.isThere
const onDay = (is) => is.day === '2026-12-31'
const cases = [
  [[dinner, you('Can you find an event for us after midnight?')], trip, hours(24, null), onDay, isNew],
  [
    [dinner, you('Something to dance to, from half past eleven, until two at most.')],
    trip,
    hours(23.5, 26),
    onDay,
    isNew,
  ],
  [[dinner, you('Are there any nice events that evening?')], trip, isNew, onDay, (is) => is.kind === 'event'],
  [
    [you('Find me three pairs of headphones for running, under a hundred euros.')],
    '',
    hours(null, null),
    isNew,
    (is) => is.day === '',
  ],
  [
    [dinner, you('Find us an event after midnight.'), which, you('Which events did you find?')],
    found,
    (is) => is.isThere,
  ],
  [
    [dinner, you('Find us an event after midnight.'), which, you('We want an event after midnight, as I said.')],
    found,
    (is) => is.isThere,
  ],
  [[dinner, you('Find us an event after midnight.'), which, you('Neither. Do you have others?')], found, onDay, isNew],
  [
    [dinner, you('Find us an event after midnight.'), which, you('Something quieter, a concert in a church maybe.')],
    found,
    isNew,
  ],
  [[dinner, you('Find us an event after midnight.'), which, you('And a hotel near the square, please.')], found, isNew],
]

const times = Number(process.argv[2] ?? 3)
let [right, spent] = [0, 0]
const charge = (_what, usd) => {
  spent += usd
}
const ask = asker({ key: process.env.OPENAI_API_KEY, charge, hold: () => () => undefined })
const all = cases.flatMap((one) => Array.from({ length: times }, () => one))
await Promise.all(
  all.map(async ([lines, memory, ...so]) => {
    const latest = lines.at(-1).text
    const is = await ask.wanted({ lines, latest, memory })
    if (so.every((holds) => holds(is))) right += 1
    else
      console.log(`${latest}: ${JSON.stringify({ kind: is.kind, day: is.day, hours: is.hours, isThere: is.isThere })}`)
  }),
)
console.log(`${String(right)} of ${String(all.length)} as they were meant, ${spent.toFixed(4)} dollars`)

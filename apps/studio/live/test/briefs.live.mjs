// What people say of a trip, and what has to be written down of it, by the real model. Costs about a cent: OPENAI_API_KEY=... node test/briefs.live.mjs
// Each is [what was said, what must be so], and where it goes on from something written down before, that comes after it.
import { asker } from '../ask.mjs'
import { settledBrief } from '../brief.mjs'

const you = (text) => ({ who: 'you', text })
const her = (text) => ({ who: 'sophia', text })
const ada = 'On Saturday evening we have dinner at Ada’s in Ancona at seven. We drive there from Genoa.'
const NIGHT = her('When do you have to be there, and do you drive home that night, and when, or stay over?')
const first = (is) => is.things[0] ?? {}
const talks = [
  [
    [you(ada)],
    {
      size: 'only',
      where: /^Ancona(?:, Italy)?$/u,
      isFixed: true,
      home: 'Genoa',
      by: 'car',
      arriveBy: null,
      leave: null,
      nights: 'unknown',
      thing: (is) => first(is).from === 19 && first(is).isHome,
    },
  ],
  [
    [you(ada), NIGHT, you('Half past six, and we drive home after dinner.')],
    { arriveBy: 18.5, nights: 'none', homeFrom: null },
  ],
  [[you(ada), NIGHT, you('We stay over and go back on Sunday at ten.')], { nights: 'one', homeFrom: 10 }],
  ...Array.from({ length: 5 }, () => [
    [
      you(
        'On Saturday evening we have dinner at Ada’s in Ancona at seven. We drive from Genoa and want to be there half an hour before, and we stay over. We drive back on Sunday at ten.',
      ),
    ],
    { arriveBy: 18.5, leave: null, nights: 'one', homeFrom: 10, size: 'only' },
  ]),
  [
    [
      you(
        'Dinner at Ada’s in Ancona on Saturday at seven. We drive there from Genoa half an hour before, and stay over.',
      ),
    ],
    { arriveBy: 18.5, leave: null, nights: 'one' },
  ],
  [
    [you(ada), NIGHT, you('We arrive half an hour before, with one stop of 45 minutes.')],
    {
      arriveBy: 18.5,
      breaks: (is) => is.breaks.length === 1 && is.breaks[0].len === 0.75 && is.breaks[0].way === 'there',
    },
  ],
  [
    [you(ada), you('I don’t want to start in the morning.')],
    { leave: (is) => is.leave >= 12 && is.leave <= 13, isExact: false },
  ],
  [[you(ada), you('I’ll leave at quarter to one.')], { leave: 12.75, isExact: true }],
  [
    [
      you('We’re going to Ancona on Saturday.'),
      her('What would you like to do there?'),
      you('Just dinner with friends, at seven. Nothing else.'),
    ],
    { size: 'only', thing: (is) => first(is).from === 19 },
  ],
  [
    [
      you(ada),
      her('I planned a day with lunch and a walk.'),
      you('No, I want to go just for the dinner, not for a full day.'),
    ],
    { size: 'only', wishes: (is) => is.wishes.every((one) => !/lunch|walk/iu.test(one)) },
  ],
  [
    [you('I’d like to go hiking in the snow on Sunday, not more than an hour away from Genoa.')],
    { size: 'day', isFixed: false, limit: 1, needs: 'snow', leave: null, thing: (is) => is.things.length === 0 },
  ],
  [
    [
      you('I’d like to go somewhere in the snow on Sunday, by car from Genoa.'),
      her('When would you like to set off, and be home again?'),
      you(
        'We just want to walk a bit and have a nice lunch. Not more than two hours by car, and I don’t want to leave before nine.',
      ),
    ],
    {
      size: 'day',
      leave: 9,
      isExact: false,
      limit: 2,
      thing: (is) => is.things.length === 0,
      wishes: (is) => /walk/iu.test(is.wishes.join()) && /lunch/iu.test(is.wishes.join()),
    },
  ],
  [
    [you('Let’s drive to Milan on Sunday from Turin and look at the city. We have to be home by eight.')],
    { size: 'day', isFixed: true, where: /Milan/u, home: 'Turin', backBy: 20, nights: 'none' },
  ],
  [
    [you('I have to pick up my sister at the station in Bologna on Friday at half past four. I start in Parma.')],
    { size: 'only', where: /Bologna/u, thing: (is) => first(is).from === 16.5 && !first(is).isHome },
  ],
  [
    [you('We go to a concert in Verona on Saturday at nine, by train from Milan, and sleep there.')],
    { size: 'only', by: 'train', nights: 'one' },
  ],
  [
    [you('I want to visit Sam in Turin on Sunday.')],
    { size: 'only', where: /Turin/u, home: '', thing: (is) => is.things.length > 0 && first(is).from === null },
  ],
  [[you('Somewhere by the sea on Sunday. Plan it all for me, I leave it to you.')], { free: true, size: 'day' }],
  ...Array.from({ length: 5 }, () => [
    [
      you(
        'Can you plan our Saturday evening? We have dinner with friends in Milan at eight, and go by train from Genoa.',
      ),
    ],
    { size: 'only', by: 'train', nights: 'unknown', homeFrom: null },
  ]),
  [[you('We’re driving to Ancona on Saturday.')], { size: 'unknown', nights: 'unknown', leave: null, arriveBy: null }],
  [
    [you('Dinner in Ancona on Saturday, from Genoa. We stop for lunch on the way, about an hour.')],
    { breaks: (is) => is.breaks.length === 1 && is.breaks[0].len === 1, size: 'only' },
  ],
  [
    [you(ada), you('On Monday I work from nine to six, and on Tuesday I have a meeting at ten.')],
    { size: 'only', thing: (is) => is.things.length === 1, leave: null },
  ],
  [
    [
      you(ada),
      you('Can we have lunch somewhere on the way?'),
      her('For lunch there are Area Esino Est and Area Conero Ovest.'),
    ],
    { breaks: (is) => is.breaks.every(({ place }) => place === '') },
  ],
  [
    [
      you(ada),
      her('I found a party in Ancona for later, on the Piazza Roma, from half past midnight until two.'),
      you('Nice, put it in the plan.'),
    ],
    {
      thing: (is) => is.things.length === 2 && is.things[1].from === 24.5 && /Piazza Roma/u.test(is.things[1].place),
    },
  ],
  [[you(ada), NIGHT, you('We drive home at eleven.')], { nights: 'none', homeFrom: 23 }],
]
/** What only Sophia has said, as she tells them the plan, is no word of theirs. */
const DINNER = { name: 'Dinner at Ada’s', from: 19, usual: 19, len: null, usualLen: 3, isHome: true }
const before = settledBrief({
  ...{ what: 'Dinner at Ada’s', size: 'only', things: [DINNER], isFixed: true, where: 'Ancona', home: 'Genoa' },
  ...{ by: 'car', limit: null, needs: 'none', arriveBy: 18.5, leave: null, isExact: false, nights: 'unknown' },
  ...{ breaks: [{ name: 'Break', len: 0.75, way: 'there' }], homeFrom: null, backBy: null, free: false, wishes: [] },
})
const party = her('I found a party on the Piazza Roma, from half past twelve until two.')
const told = her('You leave at 13:00 now, and are there at 18:30. The dinner is from six-thirty to ten.')
talks.push(
  [
    [you(ada), told, you('Seven is the dinner. I arrive at 6.30, that sounds good.')],
    { arriveBy: 18.5, thing: (is) => first(is).from === 19, isExact: false },
    before,
  ],
  [
    [you(ada), told, party, you('This event is not in the trip. Please add it to the trip.')],
    { arriveBy: 18.5, thing: (is) => first(is).from === 19 && is.things[1]?.from === 24.5, size: 'only' },
    before,
  ],
  ...Array.from({ length: 4 }, () => [
    [
      you(ada),
      told,
      party,
      you('Put it in the plan.'),
      you('We stay at the party until four, and then we drive home.'),
    ],
    { nights: 'none', thing: (is) => first(is).from === 19 && is.things[1]?.from === 24.5 && is.things[1].len === 3.5 },
    before,
  ]),
  // It was taken on the page, where it is known which one that is: what is told of it afterwards leaves it as it is.
  ...Array.from({ length: 4 }, () => [
    [
      you(ada),
      you('We want a stop of 45 minutes on the way, and be there at half past six.'),
      her('For lunch there are Area Esino Est, Area Conero Ovest and Trattoria da Leo. Which one do you like?'),
      you('The second one, please.'),
      her('Area Conero Ovest it is: you are there at 13:15, and still get to Ada’s at 18:30.'),
      you('Great. And can we be there a quarter of an hour earlier?'),
    ],
    {
      arriveBy: 18.25,
      breaks: (is) => is.breaks.length === 1 && is.breaks[0].len === 0.75 && is.breaks[0].place === 'Area Conero Ovest',
    },
    { ...before, breaks: [{ name: 'Lunch', len: 0.75, way: 'there', place: 'Area Conero Ovest' }] },
  ]),
  [
    [you(ada), told, you('Ada says the dinner is at eight now.')],
    { arriveBy: 18.5, thing: (is) => first(is).from === 20 },
    before,
  ],
)
const CHOSE = [
  'After-midnight events in Ancona (they asked for: one event after midnight): Night at Club Nova, Ancona, Italy; Begins: 23:00; Location: Club Nova, Via Roma 70; Price: €10',
]
talks.push(
  // One was taken from several next to each other: it comes in by its own name, not by what was looked for.
  ...Array.from({ length: 3 }, () => [
    [
      you(ada),
      told,
      you('Would you help me to find one event there that we could go to after midnight?'),
      her('There is an open-air concert, a night at Club Nova, and a dinner show. Which one do you like?'),
      you('The second one is good, put it in the plan.'),
    ],
    {
      arriveBy: 18.5,
      thing: (is) =>
        is.things.length === 2 &&
        first(is).from === 19 &&
        /Nova/u.test(is.things[1].name) &&
        (is.things[1].from === null || is.things[1].from >= 23),
    },
    before,
    CHOSE[0],
  ]),
  // The place for lunch is given up: they still want to stop, for as long as they said.
  ...Array.from({ length: 3 }, () => [
    [
      you(ada),
      you('We want a stop of 45 minutes on the way for lunch, and be there at half past six.'),
      her('For lunch there are Area Esino Est, Area Conero Ovest and Trattoria da Leo. Which one do you like?'),
      you('The second one, please.'),
      her('Area Conero Ovest it is: you are there at 13:15, and still get to Ada’s at 18:30.'),
      you('Forget about the lunch for now.'),
    ],
    {
      arriveBy: 18.5,
      breaks: (is) => is.breaks.length === 1 && is.breaks[0].len === 0.75 && is.breaks[0].place === '',
    },
    { ...before, breaks: [{ name: 'Lunch', len: 0.75, way: 'there', place: 'Area Conero Ovest' }] },
  ]),
)
/** The day they name is the day of the outing, Saturday where they name none. */
const startOf = (lines) => {
  const [first] = lines.filter(({ who }) => who === 'you').map((one) => /(Fri|Sun)day/u.exec(one.text)?.[1] ?? 'Sat')
  return { Fri: '2027-01-08', Sat: '2027-01-09', Sun: '2027-01-10' }[first]
}
let spent = 0
const charge = (_what, usd) => {
  spent += usd
}
const ask = asker({ key: process.env.OPENAI_API_KEY, charge, hold: () => () => undefined })
const isAs = (is, name, want) => {
  if (typeof want === 'function') return want(is)
  return want instanceof RegExp ? want.test(is[name]) : is[name] === want
}
const failed = await Promise.all(
  talks.map(async ([lines, want, was = null, chose = '']) => {
    const is = await ask.brief({ trip: { start: startOf(lines) }, lines, was, chose })
    const wrong = Object.keys(want).filter((name) => !isAs(is, name, want[name]))
    return wrong.length === 0 ? [] : [`${lines.at(-1).text}\n  ${wrong.join(', ')}: ${JSON.stringify(is)}`]
  }),
)
console.log(`${talks.length - failed.flat().length} of ${talks.length} written down right, ${spent.toFixed(4)} dollars`)
console.log(failed.flat().join('\n'))

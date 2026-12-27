// Changes as a person speaks them, to a real letter of a real test, with the real models: a few cents.
// OPENAI_API_KEY=... node test/changes.live.mjs
import { asker } from '../ask.mjs'

let spent = 0
const charge = (_what, usd) => {
  spent += usd
}
const ask = asker({ key: process.env.OPENAI_API_KEY, charge, hold: () => () => undefined, note: console.log })
const brief =
  'for the holidays, for the Christmas holiday, just like to thank them for the good work they’ve been doing, for the effort they’ve been done this year, that they can spend a nice time this holiday with their families and that next year we keep the same spirit and working together towards our vision and our goals'
const turns = [
  { id: 'm1', text: 'Um, I need to write a letter to my work team' },
  { id: 'm2', text: brief },
]
const text = (all) => all.map(([id, t]) => ({ id, idea: false, parts: [{ t }] }))
const early = text([
  ['p1', 'Hi team,'],
  ['p2', 'I wanted to take a moment to write to you all.'],
  ['p3', 'I hope you’re all doing well.'],
  ['p4', 'Best wishes,'],
])
const wrong = text([
  ['p1', 'Hi team,'],
  ['p3', 'I hope you’re all doing well.'],
  ['p7', 'I hope we can keep the same spirit and continue working together toward our vision and goal next year.'],
  ['p6', 'I hope you all have a nice time with your families this Christmas holiday.'],
  ['p5', 'I’d like to thank you all for the good work you’ve been doing and for the effort you’ve put in this year.'],
  ['p4', 'Best wishes,'],
])
/** Where in the text, from the top, something of it stands. */
const at = (all, words) => all.findIndex((p) => words.test(p.parts.map(({ t }) => t).join(' ')))
const inOrder = (all, ...words) => {
  const places = words.map((one) => at(all, one))
  return places.every((place, i) => place >= 0 && (i === 0 || place > places[i - 1]))
}
const [well, thanks, family, spirit] = [/doing well/u, /thank/iu, /famil/u, /spirit/u]
const once = (all) => all.filter((p) => thanks.test(p.parts[0].t)).length === 1
const whole = (all) => inOrder(all, well, thanks, family, spirit) && once(all)

const asked = [
  [
    early,
    'Yeah, but you didn’t follow my directions to write the letter',
    (all) => inOrder(all, thanks, family, spirit),
  ],
  [
    early,
    'toward our vision and goal next year. Yeah. Can you write - can you change the letter based on those',
    (all) => inOrder(all, thanks, family, spirit),
  ],
  [
    wrong,
    'Yeah, you can like just revert, put the I’d like to thank you all like opening line after I hope you’re doing well. And then I hope you all have nice time with your families this Christmas holiday second and then I hope we can keep the same spirit and continue working together toward our vision and goal next year',
    whole,
  ],
  [
    wrong,
    'Uh, no, I’d like to thank you all for the good work you’ve been doing and effort this year, it comes after I hope you’re all doing well',
    (all) => at(all, thanks) === at(all, well) + 1 && once(all),
  ],
  [
    wrong,
    'Um, the last line, I’d like to thank you all for the good work you’ve been doing and the effort you put this year, it goes after I hope you’re doing well. Instead of I hope we can keep the same spirit, blah, blah, blah, blah',
    (all) => at(all, thanks) === at(all, well) + 1 && once(all) && at(all, family) > 0,
  ],
  [
    wrong,
    'Swap the first and the last sentence of the middle',
    (all) => at(all, thanks) < at(all, spirit) && once(all),
  ],
  [
    wrong,
    'Take out the thing about next year and make the rest a bit warmer',
    (all) => at(all, spirit) < 0 && at(all, thanks) > 0,
  ],
]
const results = await Promise.all(
  asked.map(async ([letter, how, isRight]) => {
    const lines = [...turns.map((turn) => ({ who: 'you', text: turn.text })), { who: 'you', text: how }]
    const from = performance.now()
    const is = await ask.change({ turns, lines, letter, part: null, how })
    const right = isRight(is.paragraphs)
    const took = ((performance.now() - from) / 1000).toFixed(1)
    console.log(
      `\n${right ? 'right' : 'WRONG'}, ${took} s, sure ${String(is.done)}: ${how.slice(0, 60)}\n   she says: ${is.said}`,
    )
    for (const p of is.paragraphs) console.log(`   ${p.idea ? '(idea) ' : ''}${p.parts.map(({ t }) => t).join(' ')}`)
    return right
  }),
)
console.log(`\n${results.filter(Boolean).length} of ${results.length} right, ${spent.toFixed(3)} dollars`)

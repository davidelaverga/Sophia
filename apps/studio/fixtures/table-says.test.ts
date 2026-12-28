// What is meant by what is said at the table (table-says.ts): by what is there, and never something else than was asked.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { linkIn } from './table-addresses.ts'
import { wants, type There, type Want } from './table-says.ts'

const HAS = ['toy', 'ways', 'paint', 'letter', 'week', 'ready', 'gears', 'flat', 'brought']
const there = (more: Partial<There> = {}): There => ({
  open: 'toy',
  has: HAS,
  pointed: null,
  last: null,
  speed: 0.6,
  teeth: 10,
  look: { small: null, big: null },
  ...more,
})
/** Each as it is written, so that all of them are read at a glance. */
const short = (want: Want): string => {
  if (want.does === 'paint') {
    const { colour } = want
    const is = colour === null ? 'none' : 'like' in colour ? `like the ${colour.like}` : colour.name
    return `paint ${want.which ?? '?'} ${is}`
  }
  const { does, ...of } = want
  return [does, ...Object.values(of).map((one) => (Array.isArray(one) ? one.join('+') : String(one)))].join(' ')
}
const means = (text: string, more?: Partial<There>) => (wants(text, there(more)) ?? []).map(short).join('; ') || null

describe('what is said of the toy', () => {
  const SAID: readonly (readonly [string, string])[] = [
    ['Make the big one blue', 'paint big blue'],
    ['Paint the small one dark green', 'paint small dark green'],
    ['Make them both yellow', 'paint both yellow'],
    [
      'Make the small one like his kite, and the big one like the sky.',
      'paint small like the thing; paint big like the behind',
    ],
    ['Give the small one twelve teeth', 'teeth 12'],
    ['Eight teeth, please', 'teeth 8'],
    ['Slow it down a bit', 'speed 0.4'],
    ['Now faster.', 'speed 2'],
    ['Make it go at 1.5 turns a second', 'speed 1.5'],
    ['Stop', 'stop'],
    ['Turn it on again', 'turn'],
    ['Undo that', 'undo 1'],
    ['Go back to the wood one', 'made wood'],
    ['Make it in card', 'made card'],
    ['Compare wood and card', 'compare wood+card'],
    ['Take the paint off', 'paint both none'],
    ['Make the big one blue and slow it down', 'paint big blue; speed 0.4'],
  ]
  for (const [text, is] of SAID) it(`«${text}»`, () => assert.equal(means(text), is))
})
describe('«this one» is what the hand is on', () => {
  it('is the one that is pointed at', () => {
    assert.equal(means('Make this one blue', { pointed: 'big' }), 'paint big blue')
    assert.equal(
      means('Make the small one like his kite, and this one like the sky.', { pointed: 'big' }),
      'paint small like the thing; paint big like the behind',
    )
  })
  it('is asked where nothing says which', () => {
    assert.equal(means('Make this one blue'), 'paint ? blue')
    assert.equal(means('Paint it green'), 'paint ? green')
  })
  it('is the other of the one that was spoken of', () => {
    assert.equal(means('And the other one red', { last: 'big' }), 'paint small red')
  })
})
describe('what is asked for in other words', () => {
  const PAINTED = { look: { small: '#d63c30', big: '#468cdc' } }
  const SAID: readonly (readonly [string, string, Partial<There>?])[] = [
    ['Could you turn the little one purple?', 'paint small purple'],
    ['Can the big one be green instead?', 'paint big green'],
    ['No paint on the small one', 'paint small none'],
    ['No, put the other colour back', 'undo 1'],
    ['Take me back to the first version', 'undo null'],
    ['Swap the colours', 'paint small each other’s colour; paint big each other’s colour', PAINTED],
    ['Make it lighter', 'paint small a lighter colour; paint big a lighter colour', PAINTED],
    ['Fewer teeth', 'teeth 8'],
    ['Way too fast', 'speed 0.4'],
    ['It’s too slow', 'speed 2'],
    ['What if it was transparent?', 'made clear'],
    ['Which is stronger, wood or card?', 'compare wood+card'],
    ['Can I do it on Friday instead?', 'move null 1 0 null', { open: 'week' }],
    ['Push the painting to four', 'move paint null 0 16', { open: 'week' }],
    ['It sounds too cold', 'letter warmer', { open: 'letter' }],
    ['What do I need to buy?', 'open ready'],
    ['When am I making it?', 'tell when'],
  ]
  for (const [text, is, more] of SAID) it(`«${text}»`, () => assert.equal(means(text, more), is))
})
describe('what is said of all the rest', () => {
  const SAID: readonly (readonly [string, string | null])[] = [
    ['Open the letter', 'open letter'],
    ['Where’s the one about the paint?', 'open paint'],
    ['Which paint did you find?', 'open paint'],
    ['Put it away', 'close'],
    ['What have we made so far?', 'all'],
    ['Make the letter warmer', 'letter warmer'],
    ['Move the gears to Friday', 'move make 1 0 null'],
    ['Move the painting an hour later', 'move paint null 1 null'],
    ['Move the gears to Sunday', 'move make -1 0 null'],
    ['Why did it stick?', 'tell stuck'],
    ['How big is it?', 'tell size'],
    ['Can you print it?', 'tell print'],
    ['When does the train leave?', 'tell train'],
    ['I don’t like it', 'dislike'],
  ]
  for (const [text, is] of SAID) it(`«${text}»`, () => assert.equal(means(text), is))
  it('is said to be not there yet, and isn’t guessed to be something else', () => {
    const has = ['toy', 'ways']
    assert.equal(means('Open the letter', { has }), 'missing letter')
    assert.equal(means('Make the letter warmer', { has }), 'missing letter')
    assert.equal(means('Move the gears to Sunday', { has }), 'missing week')
    assert.equal(means('Show me the sheets', { has }), 'missing ready')
  })
  it('is nothing where it is about nothing there: she doesn’t do something else', () => {
    for (const text of [
      'Make it for a three-year-old',
      'What do you think of my sister?',
      'Tell me a joke',
      'Order it on the internet',
    ])
      assert.equal(means(text), null, text)
  })
  it('is not done in part: where one of two things isn’t understood, neither is', () => {
    assert.equal(means('Make the big one blue, and call my sister'), null)
  })
})

describe('what is said of what was made, and of what was read', () => {
  const SAID: readonly (readonly [string, string | null])[] = [
    ['Set the speed to 2 and run it.', 'speed 2; turn'],
    ['Show me how it works.', 'show'],
    ['What changed from before?', 'changed'],
    ['Remake the prototype with these learnings.', 'learn'],
    ['Continue with the lesson.', 'next'],
    // A card one sends is no card one cuts, and nothing that is said sends it.
    ['Make the letter a card, with his name on the front.', null],
    ['Send it to Inés.', null],
  ]
  for (const [text, is] of SAID) it(`«${text}»`, () => assert.equal(means(text), is))
})

describe('a day of the week that is there', () => {
  const days = ['Sat 9', 'Sun 10', 'Mon 11', 'Tue 12', 'Wed 13', 'Thu 14', 'Fri 15', 'Sat 16', 'Sun 17']
  const SAID: readonly (readonly [string, string])[] = [
    ['Move the gears to Friday', 'move make 6 0 null'],
    ['Move the gears to Sunday', 'move make 1 0 null'],
    ['Move the gears to the sixteenth', 'move make 7 0 null'],
    ['Move the painting to Sunday the 17th', 'move paint 8 0 null'],
    // It isn’t there, and isn’t guessed to be another.
    ['Move the gears to the 25th', 'move make -1 0 null'],
    ['Move the gears to Monday the 12th', 'move make -1 0 null'],
  ]
  for (const [text, is] of SAID) it(`«${text}»`, () => assert.equal(means(text, { days }), is))
})

describe('an address that is pasted', () => {
  it('is found with or without its beginning, and among other words', () => {
    assert.equal(linkIn('toymakers.example/small-hands Make it like that'), 'toymakers.example/small-hands')
    assert.equal(linkIn('Look at https://github.com/sophia/toy'), 'https://github.com/sophia/toy')
  })
  it('is none where a sentence only ends and another begins', () => {
    assert.equal(linkIn('Make it blue.And turn it'), null)
    assert.equal(linkIn('It leaves at 17.42, doesn’t it?'), null)
  })
})

// A talk by voice, told to the page by whoever is behind the port: every way it can go, and what is said then (docs/plans/talking-alone.md).
import assert from 'node:assert/strict'
import { beforeEach, describe, it, mock } from 'node:test'
import type { Hears, Line, Opens } from './port.ts'

let clock = 0
mock.method(performance, 'now', () => clock)
mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
const page = new EventTarget()
const devices = new EventTarget()
Object.assign(globalThis, { window: page, document: { querySelector: () => null } })
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: devices } })

const { empty, now, set } = await import('../store.ts')
const { fixed } = await import('../acts.ts')
const { NoTalk } = await import('./port.ts')
const { talksBy } = await import('./talk.ts')

/** Everything that was told to the service, in its order. */
let told: string[] = []
let hears: Hears
let asked: string | null = null
const line: Line = {
  mutes: (on) => told.push(on ? 'muted' : 'heard again'),
  cuts: (at) => told.push(`cut at ${String(at)}`),
  did: (id, what) => told.push(`${id}: ${what ?? 'hers'}`),
  puts: ({ from, text, isLast }) => told.push(`right ${String(from)} ${text}${isLast ? ' (last)' : ''}`),
  wrote: (text, did) => told.push(`wrote ${text}${did ? `, done: ${did}` : ''}`),
  micAgain: () => Promise.resolve(),
  loud: () => 0.4,
  ends: () => told.push('ended'),
}
const soon = async () => {
  for (let i = 0; i < 6; i += 1) await Promise.resolve()
}
function passes(ms: number): void {
  for (let i = 0; i < ms; i += 50) {
    clock += 50
    mock.timers.tick(50)
  }
}
const opens: Opens = (is) => {
  hears = is
  return Promise.resolve(line)
}
const does = (text: string) => {
  asked = text
  return text.includes('mark') ? Promise.resolve('It is marked.') : null
}
const talk = talksBy(opens, does)
const said = () => now().live.map(({ who, words, shown }) => `${who}: ${words.slice(0, shown).join(' ')}`)
const her = () => {
  const is = now().her
  return is && [is.is, is.name, is.says, is.short].filter(Boolean).join(' · ')
}
const acts = () => now().her?.acts.map(({ label }) => label) ?? []
async function begins() {
  talk.talks()
  await soon()
  hears.joined()
}
/** Heard as it comes, a word every 100 ms. */
function says(who: 'you' | 'sophia', text: string, from: number): void {
  if (who === 'sophia') hears.sounds(true)
  const words = text.split(' ')
  for (const [i, word] of words.entries()) hears.words(who, `${word} `, from + i * 100, from + i * 100 + 90)
  if (who === 'sophia') hears.sounds(true)
  passes(words.length * 100 + 100)
}

beforeEach(() => {
  talk.ends()
  empty()
  passes(20_000)
  empty()
  told = []
  asked = null
})

describe('a talk that goes well', () => {
  it('is on its way, listens, speaks, and is hung up', async () => {
    talk.talks()
    assert.equal(her(), 'check · Sophia · is on her way')
    await soon()
    hears.joined()
    assert.equal(her(), 'listen · Sophia · is listening')
    says('you', 'I had a long day', 0)
    says('sophia', 'Tell me about it', 1000)
    assert.equal(her(), 'speak · Sophia · is speaking')
    assert.deepEqual(acts(), ['Cut in'])
    assert.deepEqual(said(), ['you: I had a long day', 'sophia: Tell me about it'])
    hears.sounds(false)
    assert.equal(her(), 'listen · Sophia · is listening')
    talk.ends()
    assert.deepEqual([her(), now().talks, told], [null, false, ['ended']])
  })
  it('is one at a time, however often it is pressed', async () => {
    let many = 0
    const once = talksBy((is) => {
      many += 1
      return opens(is)
    })
    once.talks()
    once.talks()
    await soon()
    assert.equal(many, 1)
    once.ends()
  })
  it('hears only what is of the talk that is on', async () => {
    await begins()
    const old = hears
    talk.ends()
    old.words('you', 'late ', 0, 90)
    old.over('lost')
    assert.deepEqual([said(), her()], [[], null])
  })
})

describe('the person goes in on her', () => {
  it('only what was heard was said, and the service knows until when', async () => {
    await begins()
    says('sophia', 'One two three four five six', 0)
    hears.words('sophia', 'seven eight nine ', 5000, 5400)
    talk.cutsIn()
    assert.deepEqual(told, ['cut at 500'])
    assert.equal(her(), 'listen · Sophia · is listening')
    assert.match(said()[0] ?? '', /six…$/)
  })
  it('spoken over, she stops: what she had still to say wasn’t said', async () => {
    await begins()
    says('sophia', 'On a cliff there stood', 0)
    hears.words('sophia', 'a lighthouse, and in it lived ', 9000, 9900)
    says('you', 'Wait, stop', 600)
    hears.sounds(false)
    passes(3000)
    assert.deepEqual(said(), ['sophia: On a cliff there stood…', 'you: Wait, stop'])
    assert.equal(now().did.at(-1)?.what, 'You cut in after “cliff there stood”')
  })
  it('only heard out, with a word meanwhile, all of it was said', async () => {
    await begins()
    says('sophia', 'It was a long way.', 0)
    says('you', 'Yes', 300)
    hears.sounds(false)
    assert.deepEqual(said(), ['sophia: It was a long way.', 'you: Yes'])
  })
  it('does nothing while she says nothing', async () => {
    await begins()
    talk.cutsIn()
    assert.deepEqual(told, [])
  })
})

describe('the microphone', () => {
  it('is muted, before she is there as well', async () => {
    talk.talks()
    talk.mutes(true)
    await soon()
    hears.joined()
    assert.deepEqual(told, ['muted'])
    assert.equal(her(), 'rest · You’re muted. · Sophia can’t hear you')
    talk.mutes(false)
    assert.equal(her(), 'listen · Sophia · is listening')
  })
  it('is unplugged, and works again as it is plugged in', async () => {
    await begins()
    hears.unplugged()
    assert.equal(now().deaf, 'gone')
    assert.deepEqual(acts(), ['Try again', 'Write instead'])
    devices.dispatchEvent(new Event('devicechange'))
    await soon()
    assert.deepEqual([now().deaf, her()], [null, 'listen · Sophia · is listening'])
  })
  it('may be the wrong one, where nothing is heard for long', async () => {
    await begins()
    passes(14_100)
    assert.match(her() ?? '', /hasn’t heard anything yet/)
  })
})

describe('what was heard wrong', () => {
  it('is put right while she hears nothing, and told her as it is', async () => {
    await begins()
    says('you', 'Call my sitter', 300)
    const { key } = now().live[0] ?? { key: '' }
    talk.wrong(key, 2)
    assert.deepEqual([now().deaf, now().fixing, her()], ['waits', key, 'wait · Sophia · is waiting'])
    fixed(key, 'Call my sister')
    talk.corrected(key)
    assert.deepEqual(told, ['muted', 'heard again', 'right 300 Call my sister (last)'])
    assert.equal(her(), 'listen · Sophia · is listening')
  })
  it('left as it was, nothing is told', async () => {
    await begins()
    says('you', 'Call my sister', 0)
    const { key } = now().live[0] ?? { key: '' }
    talk.wrong(key, null)
    fixed(key, 'Call my sister')
    talk.corrected(key)
    assert.deepEqual(told, ['muted', 'heard again'])
  })
})

describe('what is asked for', () => {
  it('is done by the page where it can be, and she says it once it is so', async () => {
    await begins()
    says('you', 'Please mark the contracts', 0)
    hears.asked('d1')
    await soon()
    assert.equal(asked, 'Please mark the contracts')
    assert.deepEqual(told, ['d1: It is marked.'])
  })
  it('is what was said last, whatever was said before it; and never half of a sentence', async () => {
    const all: string[] = []
    const one = talksBy(opens, (text) => {
      all.push(text)
      return null
    })
    one.talks()
    await soon()
    hears.joined()
    says('you', 'Wait, stop there.', 0)
    says('you', 'Show me my day', 4000)
    hears.words('you', ' .', 5400, 5450)
    hears.asked('d3')
    await soon()
    assert.deepEqual(all, ['Wait, stop there. Show me my day.', 'Show me my day.'])
    one.ends()
  })
  it('is hers where it can’t', async () => {
    await begins()
    says('you', 'Tell me a story', 0)
    hears.asked('d2')
    await soon()
    assert.deepEqual([told, her()], [['d2: hers'], 'think · Sophia · is thinking'])
    says('you', 'A short one', 3000)
    assert.equal(her(), 'listen · Sophia · is listening')
  })
  it('in writing it is said to her there, and nowhere else', async () => {
    assert.equal(talk.writes?.('Hello'), false)
    await begins()
    assert.equal(talk.writes?.('Hello'), true)
    assert.equal(talk.writes('mark it'), true)
    await soon()
    assert.deepEqual(told, ['wrote Hello', 'wrote mark it, done: It is marked.'])
    assert.deepEqual(said(), ['you: Hello', 'you: mark it'])
  })
})

describe('what is written down by the service', () => {
  it('is known by its id, all the lines of it, and only in its own talk', async () => {
    await begins()
    says('you', 'First', 0)
    hears.kept({ id: 'a', who: 'you', said: { from: 0, to: 90 } })
    talk.ends()
    await begins()
    says('you', 'Second', 0)
    says('you', 'and more', 3000)
    hears.kept({ id: 'b', who: 'you', said: { from: 0, to: 3300 } })
    assert.deepEqual(
      now().live.map(({ turn }) => turn),
      ['a', 'b', 'b'],
    )
  })
  it('is known as well where it was written, in the order it was', async () => {
    await begins()
    talk.writes?.('One')
    talk.writes?.('Two')
    says('you', 'Three', 0)
    hears.kept({ id: 'a', who: 'you', said: null })
    hears.kept({ id: 'b', who: 'you', said: null })
    assert.deepEqual(
      now().live.map(({ turn }) => turn),
      ['a', 'b', undefined],
    )
  })
})

describe('what can go wrong', () => {
  const cases = [
    ['blocked', /^yours · Your browser is blocking the microphone/, ['Try again', 'Write instead']],
    ['noMic', /can’t hear you/, ['Try again', 'Write instead']],
    ['elsewhere', /in another window · Hang up there/, ['Try again', 'Write instead']],
    ['limit', /^stopped · You’ve used up your time to talk/, ['Write instead']],
    ['unavailable', /can’t talk just now/, ['Try again', 'Write instead']],
  ] as const
  for (const [is, words, ways] of cases)
    it(`there is no talk: ${is}`, async () => {
      const not = talksBy(() => Promise.reject(new NoTalk(is)))
      not.talks()
      await soon()
      assert.match(her() ?? '', words)
      assert.deepEqual([acts(), now().talks], [ways, false])
      assert.notEqual(now().her?.why, '')
    })
  it('something nobody thought of is no program’s error', async () => {
    const not = talksBy(() => Promise.reject(new TypeError('x is undefined')))
    not.talks()
    await soon()
    assert.match(her() ?? '', /can’t talk just now/)
    assert.doesNotMatch(JSON.stringify(now().her), /undefined/)
  })
  for (const [why, words, first] of [
    ['lost', /was cut off · All that was said is here/, 'Talk again'],
    ['unavailable', /was cut off/, 'Talk again'],
    ['silence', /stopped listening · Nobody had said anything/, 'Talk again'],
    ['limit', /used up your time/, 'Write instead'],
  ] as const)
    it(`it is over: ${why}`, async () => {
      await begins()
      says('you', 'And then', 0)
      hears.over(why)
      assert.match(her() ?? '', words)
      assert.deepEqual([acts()[0], now().talks, said()], [first, false, ['you: And then']])
    })
  it('the connection is weak, and good again', async () => {
    await begins()
    hears.weak(true)
    assert.match(her() ?? '', /^offline · The connection is weak/)
    hears.weak(false)
    assert.equal(her(), 'listen · Sophia · is listening')
  })
  it('two minutes are left, and it is said only then', async () => {
    await begins()
    hears.left(5)
    assert.equal(her(), 'listen · Sophia · is listening')
    hears.left(2)
    assert.equal(her(), 'listen · Sophia · is listening · You have two minutes left.')
    hears.left(1)
    assert.equal(her(), 'listen · Sophia · is listening · You have a minute left.')
  })
})

describe('nobody is heard who can’t see it', () => {
  it('hung up before she is there, what comes later is ended', async () => {
    const { promise, resolve: come } = Promise.withResolvers<Line>()
    const late = talksBy(() => promise)
    late.talks()
    late.ends()
    assert.deepEqual([her(), now().talks], [null, false])
    come(line)
    await soon()
    assert.deepEqual(told, ['ended'])
  })
  it('the space is emptied, or the page is left', async () => {
    await begins()
    empty()
    assert.deepEqual([told, now().live], [['ended'], []])
    told = []
    await begins()
    page.dispatchEvent(new Event('pagehide'))
    assert.deepEqual(told, ['ended'])
    set({ talks: false })
  })
  it('erased by the service, nothing is said of it', async () => {
    await begins()
    hears.over('erased')
    assert.deepEqual([her(), now().talks], [null, false])
  })
})

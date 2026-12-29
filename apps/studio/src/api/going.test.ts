// What was asked and how it goes (going.ts), and the door every request goes through (renew.ts), with a page of its own.
import assert from 'node:assert/strict'
import { afterEach, before, beforeEach, describe, it, mock } from 'node:test'

const [page, sheet] = [new EventTarget(), new EventTarget()]
let online = true
before(() => {
  Object.assign(globalThis, { window: page, document: sheet, Element: EventTarget, HTMLElement: EventTarget })
  Object.defineProperty(globalThis, 'navigator', {
    value: {
      get onLine() {
        return online
      },
    },
    configurable: true,
  })
})
const { followsGoing, holds, linkNow, onGoing, SLOW_MS } = await import('./going.ts')
const { apiFetch } = await import('./renew.ts')

const turns = (is: boolean) => {
  online = is
  page.dispatchEvent(new Event(is ? 'online' : 'offline'))
}
const answers = (status: number) =>
  mock.method(globalThis, 'fetch', () => Promise.resolve(new Response(null, { status })))
let told: string[] = []
let ends: (() => void)[] = []
beforeEach(() => {
  online = true
  told = []
  ends = [followsGoing(), onGoing(({ is, long }) => told.push(long ? `${is} long` : is))]
})
afterEach(() => {
  mock.restoreAll()
  mock.timers.reset()
  for (const end of ends) end()
})

describe('what was asked of the server', () => {
  it('is told as it goes and as it ends, and a read isn’t', async () => {
    answers(200)
    await apiFetch('/api/x', { method: 'POST' })
    await apiFetch('/api/x', { method: 'GET' })
    assert.deepEqual(told, ['works', 'done'])
  })
  it('tells a refusal, which is an answer, from one with none', async () => {
    answers(409)
    await apiFetch('/api/x', { method: 'POST' })
    mock.restoreAll()
    answers(503)
    await apiFetch('/api/x', { method: 'POST' })
    assert.deepEqual(told, ['works', 'refused', 'works', 'lost'])
  })
  it('says that it takes long, and then how that ended', async () => {
    mock.timers.enable({ apis: ['setTimeout'] })
    const goesTo: { done?: (r: Response) => void } = {}
    mock.method(globalThis, 'fetch', () => new Promise<Response>((r) => (goesTo.done = r)))
    const goes = apiFetch('/api/x', { method: 'POST' })
    mock.timers.tick(SLOW_MS)
    assert.equal(linkNow().slow, 1)
    goesTo.done?.(new Response(null, { status: 200 }))
    await goes
    assert.deepEqual(told, ['works', 'slow long', 'done long'])
    assert.equal(linkNow().slow, 0)
  })
  it('knows that nobody answers after two in a row, and that somebody does after one', async () => {
    answers(503)
    await apiFetch('/api/x', { method: 'GET' })
    assert.equal(linkNow().is, 'here')
    await apiFetch('/api/x', { method: 'GET' })
    assert.equal(linkNow().is, 'quiet')
    mock.restoreAll()
    answers(404)
    await apiFetch('/api/x', { method: 'GET' })
    assert.equal(linkNow().is, 'here')
  })
  it('that one part of it can’t be reached is the server’s own word, and it answers', async () => {
    mock.method(globalThis, 'fetch', () =>
      Promise.resolve(Response.json({ code: 'dependency_unavailable' }, { status: 503 })),
    )
    for (let i = 0; i < 4; i += 1) await apiFetch('/api/x', { method: 'GET' })
    assert.equal(linkNow().is, 'here')
  })
})

describe('with no connection', () => {
  it('holds what was pressed, says how many, and lets them go as soon as there is one', async () => {
    turns(false)
    let went = 0
    const both = [holds(), holds()].map((one) => one.then(() => (went += 1)))
    assert.deepEqual([linkNow().is, linkNow().held], ['offline', 2])
    await Promise.resolve()
    assert.equal(went, 0)
    turns(true)
    await Promise.all(both)
    assert.deepEqual([went, linkNow().is, linkNow().held], [2, 'here', 0])
  })
  it('stops one whose own page stopped it', async () => {
    turns(false)
    const stop = new AbortController()
    const held = holds(stop.signal)
    stop.abort()
    await assert.rejects(held, { name: 'AbortError' })
    assert.equal(linkNow().held, 0)
  })
  it('holds nothing where nobody would say so: today’s app is as it was', async () => {
    for (const end of ends) end()
    turns(false)
    await holds()
    ends = []
  })
})

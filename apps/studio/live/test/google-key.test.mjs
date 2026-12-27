import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { asksKey, formSaid, triesKey } from '../google-key.mjs'

const good = `AIza${'x'.repeat(35)}`
const all = { Places: 'ok', Routes: 'ok', Weather: 'ok' }
const tried = (services, map = { ok: true, why: '' }) =>
  triesKey(
    good,
    () => Promise.resolve(services),
    () => Promise.resolve(map),
  )

describe('the key for Google', () => {
  it('is known by its form, and nothing of it is repeated', () => {
    assert.equal(formSaid(good), '')
    for (const [pasted, says] of [
      ['', /Nothing was pasted/u],
      ['sk-abcdefgh', /an OpenAI key/u],
      ['re_abcdefgh', /a Resend key/u],
      ['something', /9 characters/u],
      [good.slice(0, 30), /has 30/u],
    ]) {
      assert.match(formSaid(pasted), says)
      if (pasted !== '') assert.ok(!formSaid(pasted).includes(pasted))
    }
  })
  it('is taken, taken in part, or not at all', async () => {
    assert.equal((await tried(all)).takes, 'yes')
    const part = await tried({ ...all, Weather: '403 SERVICE_DISABLED' })
    assert.deepEqual([part.takes, part.says], ['part', 'Weather API is not enabled in your Google project.'])
    assert.equal((await tried({ ...all, Places: '400 API_KEY_INVALID' })).takes, 'no')
  })
  it('is asked for until Google takes it, or they have enough of it', async () => {
    const asked = []
    const pastes = ['sk-1', good]
    const tries = (key) => Promise.resolve({ takes: key === good ? 'yes' : 'no', says: key })
    const is = await asksKey((says) => {
      asked.push(says)
      return Promise.resolve(pastes.shift())
    }, tries)
    assert.deepEqual([is.key, is.takes, asked.length, asked[1]], [good, 'yes', 2, 'sk-1'])
    const none = await asksKey(() => Promise.resolve(null), tries)
    assert.deepEqual([none.key, none.takes], ['', 'no'])
  })
})

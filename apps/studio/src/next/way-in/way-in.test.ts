import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isThere, PULLS, sprung } from './springs.ts'
import { againIn, emailsTo, opening, stepOf, stillOpening, WORDS } from './words.ts'

const run = (from: number, to: number, fps: number) => {
  let [is, most, ms] = [{ at: from, speed: 0 }, from, 0]
  while (!isThere(is, to) && ms < 5000) {
    is = sprung(is, to, 1 / fps, PULLS.goes)
    most = Math.max(most, is.at)
    ms += 1000 / fps
  }
  return { is, most, ms }
}

describe('what the one piece holds', () => {
  it('is the sign-in until they are in, a link’s question if one brought them, and then what opens', () => {
    assert.equal(stepOf('signed_out', false, 'address'), 'address')
    assert.equal(stepOf('signed_out', false, 'sent'), 'sent')
    assert.equal(stepOf('link_offer', false, 'address'), 'offer')
    assert.equal(stepOf('loading', false, 'address'), 'opening')
    assert.equal(stepOf('signed_in', false, 'sent'), 'opening')
    // A guest's session is nobody's account.
    assert.equal(stepOf('signed_in', true, 'address'), 'address')
  })

  it('says what is going on, and where to', () => {
    assert.equal(opening('loading', 'home'), 'Signing you in')
    assert.equal(opening('signed_in', 'home'), 'Opening your Home')
    assert.equal(opening('signed_in', 'project'), 'Opening your project')
    assert.equal(opening('signed_in', 'work'), 'Opening your projects')
    assert.equal(opening('signed_in', 'personal'), 'Opening your space')
    assert.equal(stillOpening('Opening your Home'), 'Still opening your Home')
  })

  it('never shows the whole address of whoever is remembered', () => {
    assert.ok(!emailsTo('mara@company.com').includes('mara@'))
  })

  it('says when a new email can be asked for', () => {
    assert.equal(againIn(41), 'Send a new email in 41 s')
    assert.equal(againIn(0), WORDS.again)
  })
})

describe('how her light goes about', () => {
  it('gets there in about a second, a little past it and back', () => {
    const { is, most, ms } = run(0, 600, 60)
    assert.ok(Math.abs(is.at - 600) < 0.2)
    assert.ok(most > 600 && most < 660, String(most))
    assert.ok(ms > 500 && ms < 1300, String(ms))
  })

  it('goes the same way at any pace the screen has', () => {
    const [slow, fast] = [run(0, 600, 30), run(0, 600, 144)]
    assert.ok(Math.abs(slow.ms - fast.ms) < 120, `${String(slow.ms)} ${String(fast.ms)}`)
    assert.ok(Math.abs(slow.most - fast.most) < 12)
  })

  it('turns from where it is, with the speed it had', () => {
    let is = { at: 0, speed: 0 }
    for (let i = 0; i < 12; i += 1) is = sprung(is, 600, 1 / 60, PULLS.goes)
    const next = sprung(is, 0, 1 / 60, PULLS.goes)
    assert.ok(Math.abs(next.at - is.at) < 25)
  })

  it('isn’t thrown by a frame that came late', () => {
    assert.ok(sprung({ at: 0, speed: 0 }, 600, 4, PULLS.goes).at < 200)
  })
})

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { FELT, feelingOf, gestureOf, type Feeling, type Rgb } from './feels.ts'

const names = Object.keys(FELT).filter((name): name is Feeling => name in FELT)
const line = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
const lum = ([r, g, b]: Rgb) => 0.2126 * line(r) + 0.7152 * line(g) + 0.0722 * line(b)
const apart = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

describe('what she feels', () => {
  it('has colours that can be told apart, one feeling from any other', () => {
    for (const [i, one] of names.entries())
      for (const other of names.slice(i + 1)) {
        const [a, b] = [FELT[one].colors, FELT[other].colors]
        assert.ok(apart(a[1], b[1]) + apart(a[3], b[3]) > 0.13, `${one} looks as ${other}`)
      }
  })
  it('is none louder than another: all are as bright, within a little', () => {
    for (const at of [1, 2] as const) {
      const all = names.map((name) => lum(FELT[name].colors[at]))
      assert.ok(Math.max(...all) / Math.min(...all) < 1.75, `${String(at)}: ${all.map((x) => x.toFixed(2)).join(' ')}`)
    }
  })
  it('breathes slowly, and never as an alarm does', () => {
    for (const name of names) {
      const [seconds, deep] = FELT[name].breath
      assert.ok(seconds >= 3.5 && deep <= 0.02, name)
    }
  })
  it('is that she isn’t reached, or isn’t heard, before what goes on', () => {
    assert.equal(feelingOf('think', 'far', false), 'gone')
    assert.equal(feelingOf('listen', 'weak', true), 'faint')
    assert.equal(feelingOf('listen', 'here', true), 'hushed')
    // Muted, she still speaks.
    assert.equal(feelingOf('speak', 'here', true), 'speaks')
    assert.equal(feelingOf('yours', 'here', false), 'startled')
  })
  it('is a gesture only where something happens to her', () => {
    assert.equal(gestureOf('takesIn', 'startled'), 'startles')
    assert.equal(gestureOf('thinks', 'gone'), 'leaves')
    assert.equal(gestureOf('gone', 'speaks'), 'returns')
    assert.equal(gestureOf('makes', 'troubled'), 'sinks')
    assert.equal(gestureOf('troubled', 'makes'), 'lifts')
    assert.equal(gestureOf('takesIn', 'thinks'), null)
    assert.equal(gestureOf('calm', 'calm'), null)
  })
})

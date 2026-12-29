import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { colorsOf, FELT, feelingOf, gestureOf, type Feeling, type Palette, type Rgb } from './feels.ts'

const names = Object.keys(FELT).filter((name): name is Feeling => name in FELT)
const line = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
const lum = ([r, g, b]: Rgb) => 0.2126 * line(r) + 0.7152 * line(g) + 0.0722 * line(b)
const apart = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** How far apart they are for the eye (OKLab, of a hundred): most by what she is, less by what is deep, lit, or runs through her. */
const lab = (c: Rgb): Rgb => {
  const [r, g, b] = [line(c[0]), line(c[1]), line(c[2])]
  const [l, m, s] = [
    Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b),
  ]
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}
const seen = (a: Palette, b: Palette): number =>
  100 * [0.15, 0.45, 0.2, 0.2].reduce((sum, w, i) => sum + w * apart(lab(a[i] ?? a[0]), lab(b[i] ?? b[0])), 0)

describe('what she feels', () => {
  it('has colours that can be told apart, one feeling from any other', () => {
    for (const [i, one] of names.entries())
      for (const other of names.slice(i + 1)) {
        const [a, b] = [FELT[one].colors, FELT[other].colors]
        assert.ok(apart(a[1], b[1]) + apart(a[3], b[3]) > 0.13, `${one} looks as ${other}`)
      }
  })
  it('changes for the eye with each step of a talk', () => {
    const steps: readonly (readonly [Feeling, Feeling])[] = [
      ['calm', 'takesIn'],
      ['takesIn', 'thinks'],
      ['takesIn', 'looksUp'],
      ['thinks', 'looksUp'],
      ['thinks', 'makes'],
      ['looksUp', 'makes'],
      ['makes', 'speaks'],
      ['calm', 'makes'],
      ['calm', 'thinks'],
      ['looksUp', 'glad'],
      ['makes', 'glad'],
      ['troubled', 'hushed'],
    ]
    for (const [one, other] of steps)
      assert.ok(seen(FELT[one].colors, FELT[other].colors) > 4.8, `${one} looks as ${other}`)
    // After what she says she waits for the answer: less of a change, and one is seen.
    assert.ok(seen(FELT.speaks.colors, FELT.asks.colors) > 4)
  })
  it('is seen at work by its colour, whatever else she does', () => {
    assert.equal(feelingOf('rest', 'here', false, 'makes'), 'makes')
    assert.equal(feelingOf('stopped', 'here', false, 'looksUp'), 'looksUp')
    assert.equal(feelingOf('speak', 'here', false, 'makes'), 'speaks')
    assert.equal(feelingOf('rest', 'far', false, 'makes'), 'gone')
    for (const is of ['takesIn', 'speaks', 'asks'] as const)
      for (const runs of ['makes', 'looksUp'] as const)
        assert.ok(seen(colorsOf(is, null), colorsOf(is, runs)) > 0.9, `${is} looks the same while she ${runs}`)
    // What is wrong stays as it is: nothing of it is told by a colour that is well.
    assert.deepEqual(colorsOf('troubled', 'makes'), FELT.troubled.colors)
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

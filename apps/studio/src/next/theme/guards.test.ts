// Studio's shadow, glow and motion guards (src/app/elevation.test.ts, glow.test.ts, motion.test.ts) leave the pilot's
// sheets out, because the pilot speaks its own tokens. This holds those sheets to the same rule in the pilot's words:
// a hand-written sheet under src/next/ takes every shadow, every glow, every duration and every easing from a --vn-
// token, and writes no colour of its own. Only the generated violet.css holds values.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

const NEXT = new URL('../', import.meta.url)
const GENERATED = 'theme/violet.css'

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')
const sheets = () =>
  readdirSync(NEXT, { recursive: true, encoding: 'utf8' })
    .map((path) => path.replaceAll('\\', '/'))
    .filter((path) => path.endsWith('.css') && path !== GENERATED)
    .map((name) => ({ name, css: strip(readFileSync(new URL(name, NEXT), 'utf8')) }))

/** Every `property: value` of a sheet whose property matches, as `file  property: value` (spaces collapsed). */
const declared = (css: string, name: string, property: RegExp) =>
  [...css.matchAll(/(?<![\w-])([\w-]+)\s*:\s*([^;{}]+)[;}]/g)]
    .filter((m) => property.test(m[1] ?? ''))
    .map((m) => `${name}  ${m[1] ?? ''}: ${(m[2] ?? '').trim().replace(/\s+/g, ' ')}`)

const SHADOW = /^(box-shadow|text-shadow|filter|backdrop-filter|-webkit-backdrop-filter)$/
const MOTION = /^(transition|animation)(-duration|-timing-function)?$/
const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|\b(?:white|black)\b/i

/** A shadow or filter the pilot may write: none, a shadow token, or a blur by a token. */
const shadowOk = (value: string) => /^(none|var\(--vn-shadow-[\w-]+\)|blur\(var\(--vn-blur-[\w-]+\)\))$/.test(value)
const byToken = (w: string) => /^var\(--vn-motion-(duration|easing)-[\w-]+\)$/.test(w) || /^0m?s$/.test(w)
/** One transition or animation item: every time a duration token (or zero), every easing an easing token or linear. */
function motionOk(item: string): boolean {
  const words = item.split(' ')
  const times = words.filter((w) => /^-?[\d.]+m?s$/.test(w) || w.startsWith('calc(') || w.startsWith('var('))
  const eased = words.some((w) =>
    /^(ease(-in|-out|-in-out)?|step-(start|end)|(cubic-bezier|steps|linear)\(.*)$/.test(w),
  )
  return times.every(byToken) && !eased
}
/** The selectors of the rules that set `transform` and one of the properties a minifier folds into it. */
const mixed = (css: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(
      (m) => /(?<![\w-])transform\s*:/.test(m[2] ?? '') && /(?<![\w-])(translate|scale|rotate)\s*:/.test(m[2] ?? ''),
    )
    .map((m) => (m[1] ?? '').trim())
const valueOf = (entry: string) => entry.slice(entry.indexOf(': ') + 2)

describe('the pilot’s sheets read the pilot’s tokens', () => {
  it('finds the hand-written sheets and what they declare', () => {
    const all = sheets()
    assert.ok(all.some((s) => s.name === 'theme/field.css'))
    assert.ok(all.every((s) => s.name !== GENERATED))
    assert.ok(all.flatMap((s) => declared(s.css, s.name, SHADOW)).length >= 3)
    assert.ok(all.flatMap((s) => declared(s.css, s.name, MOTION)).length >= 3)
  })

  it('every shadow, glow and filter is a token', () => {
    const own = sheets()
      .flatMap((s) => declared(s.css, s.name, SHADOW))
      .filter((entry) => !shadowOk(valueOf(entry)))
    assert.deepEqual(own, [])
  })

  it('every transition and animation is timed and eased by a token', () => {
    const own = sheets()
      .flatMap((s) => declared(s.css, s.name, MOTION))
      .filter((entry) => valueOf(entry) !== 'none' && !valueOf(entry).split(/,\s*/).every(motionOk))
    assert.deepEqual(own, [])
  })

  it('no hand-written sheet writes a colour', () => {
    const own = sheets()
      .flatMap((s) => declared(s.css, s.name, /./))
      .filter((entry) => COLOUR.test(valueOf(entry).replace(/url\([^)]*\)/g, '')))
    assert.deepEqual(own, [])
  })

  // The build's minifier (Lightning CSS) keeps only the `transform` of such a rule, so a card centred by `translate` is
  // centred while developing and off centre once built.
  it('no rule sets a transform beside a translate, a scale or a rotate', () => {
    assert.deepEqual(
      sheets().flatMap((s) => mixed(s.css).map((rule) => `${s.name}  ${rule}`)),
      [],
    )
  })

  it('each check can fail', () => {
    assert.deepEqual(mixed('.a { translate: -50% 0; transform: none; } .b { scale: 0.9; }'), ['.a'])
    assert.equal(shadowOk('0 0 28px color-mix(in srgb, var(--vn-color-violet-halo) 40%, transparent)'), false)
    assert.equal(shadowOk('0 12px 36px rgb(0 0 0 / 0.2)'), false)
    assert.equal(shadowOk('var(--elevation-menu)'), false)
    assert.equal(motionOk('opacity 240ms var(--vn-motion-easing-settle)'), false)
    assert.equal(motionOk('opacity var(--motion-fast) var(--ease)'), false)
    assert.equal(motionOk('opacity var(--vn-motion-duration-press) ease-in-out'), false)
    assert.equal(motionOk('vn-card-in var(--vn-motion-duration-enter) var(--vn-motion-easing-settle) both'), true)
    assert.equal(COLOUR.test('1px solid #6d5bd0'), true)
    assert.equal(COLOUR.test('1px solid var(--vn-color-violet-halo)'), false)
  })
})

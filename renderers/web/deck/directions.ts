import assert from 'node:assert/strict'
import { digest, rgb, validate, validateStudies } from './outline.ts'
import type { Snapshot, Page } from './outline.ts'

function signature(page: Page) {
  const l = page.layout
  assert(l, 'expected a full canvas')
  const [x, y, w, h, pt, ink, alignment] = l.title
  return {
    face: l.font,
    alignment,
    pt,
    x: x + w / 2,
    y: y + h / 2,
    width: w,
    background: rgb(l.background),
    ink: rgb(ink),
  }
}
type Signature = ReturnType<typeof signature>
function geometry(a: Signature, b: Signature) {
  return (
    a.alignment !== b.alignment ||
    Math.abs(a.x - b.x) >= 180 ||
    Math.abs(a.y - b.y) >= 125 ||
    Math.abs(a.width - b.width) >= 280
  )
}

// This checks observable differences. Only visual review can judge merit.
export function directions(input: Snapshot) {
  const { slides } = validateStudies(input)
  const pairs = ['A', 'B', 'C'].map((id, i) => {
    const cover = slides[2 * i],
      inside = slides[2 * i + 1]
    assert(cover && inside)
    return { id, cover: signature(cover), inside: signature(inside) }
  })
  for (const [i, a] of pairs.entries())
    for (const b of pairs.slice(i + 1)) {
      assert(a.cover.face !== b.cover.face, 'use different cover families across studies')
      assert(geometry(a.cover, b.cover), 'study covers need different title arrangements')
      assert(geometry(a.inside, b.inside) || a.inside.face !== b.inside.face, 'study interiors repeat')
    }
  return pairs
}

type Evidence = { study: string; panels: string[]; inputImages: string[]; request: string; response: string }
export function selectDirection(input: Snapshot, report: string, proof: Evidence) {
  const options = directions(input)
  assert.equal(proof.study, digest(input), 'stale studies')
  const { panels, inputImages, request, response } = proof
  assert([...panels, request, response].every((h) => /^[a-f0-9]{64}$/.test(h)))
  assert(panels.length === 3 && new Set(panels).size === 3, 'three distinct panels required')
  assert.deepEqual(inputImages.toSorted(), panels.toSorted(), 'choice needs only the current study images')
  const id = /^\s*\**CHOOSE\s+([ABC])\b/i.exec(report)?.[1]?.toUpperCase()
  const chosen = options.find((o) => o.id === id)
  assert(chosen && report.length >= 120 && report.length <= 5000, 'explicit direction and comparison required')
  return { study: proof.study, options, chosen, report: digest(report), request, response, panels, accepted: false }
}

// Measure continuity without dictating the designer's layout or accepting a deck.
export function continuity(input: Snapshot, selection: ReturnType<typeof selectDirection>, deck: Snapshot) {
  assert.equal(digest(input), selection.study, 'stale selection')
  const chosen = directions(input).find((o) => o.id === selection.chosen.id)
  assert(chosen)
  assert.deepEqual(chosen, selection.chosen)
  const { slides, facts } = validate(deck)
  assert.deepEqual(input.facts, facts)
  const first = slides[0]
  assert(first)
  const cover = signature(first)
  return {
    revision: digest(deck),
    direction: chosen.id,
    typography: cover.face === chosen.cover.face,
    layout: !geometry(cover, chosen.cover),
    background: cover.background === chosen.cover.background,
  }
}

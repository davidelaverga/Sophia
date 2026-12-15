import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import type { NativeFinchPrecisionMapping } from '@sophia/persistence'
import { qualifyFinchPrecision } from './finch-precision-mapping.ts'

const stock = await readFile(new URL('../fixtures/finch-explore-source/B2.html.fixture', import.meta.url), 'utf8')
const phoneCss = await readFile(
  new URL('../../../studio/e2e/creative-flow/finch-b2-phone.css', import.meta.url),
  'utf8',
)
const components = ['vessel_response', 'explanation_label']
const viewport = '<meta name="viewport" content="width=device-width,initial-scale=1">'
const selector = 'label[data-component-id="explanation_label"]'
const legacy = stock
  .replace('<section id="vessel-response">', '<section id="vessel-response" data-component-id="vessel_response">')
  .replace('<label for="explanation">', '<label for="explanation" data-component-id="explanation_label">')
  .replace(
    '</style>',
    `${selector}{margin-block-end:24px}${selector}+textarea#explanation{margin-block-start:0}</style>`,
  )
const responsive = legacy
  .replace('<meta charset="utf-8">', '<meta charset="utf-8">' + viewport)
  .replace('<h2>Shore handover</h2>', '<h2>FINCH-HANDOFF-27</h2>')
  .replace('Role simulation · disposable page state', 'Fictional simulation · no real assignments ⚓')
  .replace(
    'Weekly fuel consumption exceeds the planning estimate by an illustrative 8%.',
    'Fuel use is 8% above plan (illustrative).',
  )
  .replace('>Vessel explanation</label>', '>Officer explanation</label>')
  .replace('</style>', phoneCss + '</style>')

const sha = (source: string | Buffer) => createHash('sha256').update(source).digest('hex')

function assertSpan(bytes: Buffer, span: NativeFinchPrecisionMapping['properties']['text'], expected: string) {
  const range = bytes.subarray(span.start, span.end)
  assert.equal(range.toString(), expected)
  assert.equal(sha(range), span.sha256)
}

function checkedSpans(source: string, text: string, spacing: string): string {
  const mapping = qualifyFinchPrecision(source, components)
  assert.ok(mapping)
  assert.equal(mapping.mappingRevision, 'finch-explanation-label.v1')
  const bytes = Buffer.from(source)
  assertSpan(bytes, mapping.properties.text, text)
  assertSpan(bytes, mapping.properties.spacingPx, spacing)
  const script = mapping.script
  assert.equal(sha(bytes.subarray(script.start, script.end)), script.sha256)
  return script.sha256
}

describe('Finch precision source qualification', () => {
  it('pins the exact signed CF-02E responsive fixture while mapping only its two editable fields', () => {
    assert.equal(sha(responsive), 'f9d3396b9bb419c44d99d78aafbde12f15aa3eb9e64204cdaae8185a29f295ae')
    const script = checkedSpans(responsive, 'Officer explanation', '24')
    const edited = responsive
      .replace('>Officer explanation</label>', '>Explain this handoff</label>')
      .replace('margin-block-end:24px', 'margin-block-end:16px')
    assert.equal(sha(edited), '92b8b1c603dc77f0b76163a3c9aa47abdac0bdb302f7192fb887f3b53050a1b1')
    assert.equal(checkedSpans(edited, 'Explain this handoff', '16'), script)
    const unicode = edited.replace('>Explain this handoff</label>', '>Explicación marítima 船</label>')
    assert.equal(checkedSpans(unicode, 'Explicación marítima 船', '16'), script)
  })

  const responsiveVariants: ReadonlyArray<readonly [string, string, string]> = [
    ['viewport omitted', viewport, ''],
    ['nonexact viewport attributes', viewport, viewport.replace('initial-scale=1', 'initial-scale=1.0')],
    ['additional metadata element', viewport, viewport + viewport],
    ['responsive CSS changed', 'max-width: 480px', 'max-width: 481px'],
    ['equivalent CSS reformatted', 'line-height: 1.3;', 'line-height:1.3;'],
    ['CSS override', '</style>', 'label{margin-bottom:0!important}</style>'],
    ['unrelated copy', 'Fuel use is 8% above plan (illustrative).', 'Fuel use is 9% above plan (illustrative).'],
    ['extra markup', '<h2>Vessel response</h2>', '<div><h2>Vessel response</h2></div>'],
    ['additional handler', 'textarea id="explanation"', 'textarea id="explanation" oninput=""'],
    ['different script bytes', 'const role = document', 'const role  = document'],
    ['rendered text separator', '</label>\n<textarea', '</label>\nHelper text\n<textarea'],
    ['nonbreaking separator', '</label>\n<textarea', '</label>\n&nbsp;\n<textarea'],
    ['different inert separator', '</label>\n<textarea', '</label>\n<!-- extra -->\n<textarea'],
    ['label markup', '>Officer explanation</label>', '><span>Officer explanation</span></label>'],
    ['invalid gap', 'margin-block-end:24px', 'margin-block-end:65px'],
  ]
  for (const [name, before, after] of responsiveVariants) {
    it('refuses responsive variants with ' + name, () => {
      const variant = responsive.replace(before, after)
      assert.notEqual(variant, responsive)
      assert.equal(qualifyFinchPrecision(variant, components), null)
    })
  }

  it('keeps the existing cascade, authored copy, and non-rendering separator profiles', () => {
    const script = checkedSpans(legacy, 'Vessel explanation', '24')
    const authored = legacy
      .replace('Role simulation · disposable page state', 'Esercitazione · 🚢 · Spiegazione nave')
      .replace('>Vessel explanation</label>', '>Spiegazione nave</label>')
      .replace('margin-block-end:24px', 'margin-block-end:28px')
      .replace('</label>\n<textarea', '</label>\n<!-- authored comment -->\n<textarea')
    assert.equal(checkedSpans(authored, 'Spiegazione nave', '28'), script)
    const rendered = authored.replace('<!-- authored comment -->', '&nbsp;')
    assert.equal(qualifyFinchPrecision(rendered, components), null)
    const override = authored.replace('</style>', 'label{margin-bottom:0}</style>')
    assert.equal(qualifyFinchPrecision(override, components), null)
  })

  it('keeps the viewport exception isolated from the existing stylesheet', () => {
    const legacyWithViewport = legacy.replace('<meta charset="utf-8">', '<meta charset="utf-8">' + viewport)
    assert.equal(qualifyFinchPrecision(legacyWithViewport, components), null)
    assert.equal(qualifyFinchPrecision(responsive, ['vessel_response']), null)
  })
})

// What the card is given to run (shaders.ts, hall-shader.ts). Here there is no card to compile it, and with one name it doesn't
// know the whole room is gone for the flat plan: so each says every value it uses.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as hall from './hall-shader.ts'
import * as parts from './shaders.ts'

const bare = (text: string) => text.replaceAll(/\/\*[\s\S]*?\*\/|\/\/.*/gu, '')
const all = Object.entries({ ...parts, ...hall }).filter(
  (one): one is [string, string] => typeof one[1] === 'string' && one[1].includes('void main'),
)

describe('what the card runs', () => {
  it('is all here', () => {
    assert.ok(all.length >= 6, String(all.length))
  })
  for (const [name, text] of all)
    it(`says every value it uses: ${name}`, () => {
      const code = bare(text)
      const said = new Set([...code.matchAll(/uniform \w+ (u_\w+)/gu)].map((m) => m[1]))
      const used = new Set(code.match(/\bu_\w+/gu))
      assert.deepEqual(
        [...used].filter((u) => !said.has(u)),
        [],
      )
    })
})

// What a page she built says of itself, and by whose hand it stands as it does (docs/plans/real-results.md); without a browser, over a frame that is made up.
import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { InPage, type ByWhom, type PageModel, type Runs } from './in-page.ts'

const ears: ((e: { data: unknown; source: unknown }) => void)[] = []
Object.assign(globalThis, { window: { addEventListener: (_: string, ear: (typeof ears)[number]) => ears.push(ear) } })

const model = (now: number): PageModel => ({ controls: [{ name: 'Speed', kind: 'value', now }], state: { now } })
interface Post {
  use?: { id: number }
}
let posts: Post[] = []
let told: [now: unknown, was: unknown, by: ByWhom][] = []
let frame = {}
const says = (data: object, source: object = frame): void => {
  for (const ear of ears) ear({ data: { studio: 1, ...data }, source })
}
const nowOf = (is: PageModel | null): unknown => is?.controls[0]?.now ?? null
let page: InPage
beforeEach(() => {
  ;[posts, told, frame] = [[], [], {}]
  page = new InPage({ stands: (is, was, by) => told.push([nowOf(is), nowOf(was), by]) })
  // Each has its own, by which alone it is known.
  const mine = frame
  const runs = { box: {}, post: (is: Post) => posts.push(is), is: (from: unknown) => from === mine }
  page.begins(runs as unknown as Runs)
  page.comes()
})

describe('a page she built', () => {
  it('is heard from its own frame, and from no other', () => {
    says({ model: model(1) }, { is: 'another frame' })
    assert.deepEqual(told, [])
    says({ model: model(1) })
    says({ model: model(2) })
    assert.deepEqual(told, [
      [1, null, 'hand'],
      [2, 1, 'hand'],
    ])
  })
  it('stands by her hand while she is at it, and right after', async () => {
    says({ model: model(1) })
    const done = page.operates([{ name: 'Speed', value: '5' }])
    await new Promise((r) => setTimeout(r, 0))
    says({ model: model(4) })
    says({ used: posts[0]?.use?.id, done: [{ ok: true, controls: model(5).controls, state: null }] })
    assert.deepEqual(await done, [{ ok: true, controls: model(5).controls, state: null }])
    says({ model: model(5) })
    assert.deepEqual(told.slice(1), [
      [4, 1, 'hers'],
      [5, 4, 'came'],
      [5, 5, 'hers'],
    ])
  })
  it('begins anew where it comes back, and that was nobody', () => {
    says({ model: model(7) })
    page.comes()
    says({ model: model(1) })
    assert.deepEqual(told.at(-1), [1, null, 'hand'])
  })
})

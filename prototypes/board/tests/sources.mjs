// Reading what the person brings, and making one decision of the answers. No model is asked.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chosen } from '../room.mjs'
import { cited, excerpt, folders, ranked, untar } from '../sources.mjs'

const entry = (name, body, kind = '0') => { const h = Buffer.alloc(512); h.write(name, 0); h.write(Buffer.byteLength(body).toString(8).padStart(11, '0'), 124); h.write(kind, 156); const b = Buffer.alloc(Math.ceil(Buffer.byteLength(body) / 512) * 512); b.write(body); return Buffer.concat([h, b]) }
test('a packed repository gives its readable files, also those with long names', () => {
  const long = `top/${'deep/'.repeat(30)}file.ts`
  const files = untar(Buffer.concat([entry('top/README.md', 'Hello'), entry('top/node_modules/x/index.js', 'no'), entry('top/logo.png', 'no'), entry('x', `${String(long.length + 9).padStart(3)} path=${long}\n`, 'x'), entry('top/cut', 'export const a = 1'), Buffer.alloc(1024)]))
  assert.deepEqual([...files.keys()], ['README.md', long.slice(4)])
  assert.equal(files.get('README.md'), 'Hello')
})
test('the files that fit the words come first, tests and old plans later', () => {
  const files = new Map([['src/room.ts', 'approval approval waits'], ['tests/room.test.ts', 'approval approval approval waits'], ['src/other.ts', 'nothing'], ['docs/design.md', 'x']])
  assert.deepEqual(ranked(files, ['approval', 'waits'], ['docs/design.md', 'gone.ts']), ['docs/design.md', 'src/room.ts', 'tests/room.test.ts'])
  assert.match(folders(files.keys()), /src\/: room.ts other.ts/)
})
test('of a long file the places around the words are kept, with their lines', () => {
  const t = Array.from({ length: 4000 }, (_, i) => (i === 3000 ? 'the approval gate' : `line ${i}`)).join('\n')
  const e = excerpt(t, ['approval'])
  assert.ok(e.length < 12000)
  assert.match(e, /from line 2993/)
  assert.match(e, /the approval gate/)
})
test('only what was opened counts as read', () => {
  const r = cited('A waits [[src/room.ts]]. B [[made-up.ts]]. C ([docs](https://a.org/p?utm_source=x)).', new Map([['src/room.ts', 'https://g/room.ts']]))
  assert.deepEqual(r.read, [{ title: 'src/room.ts', url: 'https://g/room.ts' }, { title: 'a.org / p', url: 'https://a.org/p' }])
  assert.equal(r.notes, 'A waits. B. C.')
})

const page = (n, more) => ({ key: `piece ${n}`, title: `Page ${n}`, kind: 'page', state: 'three', ...more })
const drawn = { key: 'piece 3', title: 'How it works', kind: 'explain', state: 'an explanation' }
const pick = (name, choice, all) => ({ name, choice, probabilities: Object.entries(all).map(([value, probability]) => ({ value, probability })) })
const none = { paintings: [], left: [], controls: {}, names: [] }
test('an unsure guess never starts something long', () => {
  assert.equal(chosen([pick('action', 'explain', { explain: 0.27, talk: 0.25, show: 0.2 })], { ...none, pieces: [drawn] }).name, 'talk')
  assert.equal(chosen([pick('action', 'make', { make: 0.45, talk: 0.3 })], { ...none, pieces: [] }).name, 'talk')
  assert.equal(chosen([pick('action', 'make', { make: 0.35, ask_back: 0.16 })], { ...none, pieces: [] }).name, 'make', 'a full description is not answered with a question about what it is')
  assert.equal(chosen([pick('action', 'tell_again', { tell_again: 0.4 }), { name: 'about_her', probability: 0.8 }], { ...none, pieces: [drawn] }).name, 'talk')
  assert.equal(chosen([pick('action', 'make', { make: 0.8, talk: 0.1 })], { ...none, pieces: [] }).name, 'make')
})
test('“the designs” are those they had in front of them last, unless a title is named', () => {
  const o = { ...none, pieces: [page(1), page(2), drawn], recent: { page: 'piece 2', explain: 'piece 3' } }
  const a = (p1) => [pick('action', 'show', { show: 0.9 }), pick('piece', 'piece 1', { 'piece 1': p1, 'piece 2': 0.3 }), pick('sort', 'designs', { designs: 0.9 })]
  assert.equal(chosen(a(0.6), { ...o, latest: 'show me the designs again' }).piece, 'piece 2')
  assert.equal(chosen(a(0.6), { ...o, latest: 'show me the designs of page 1' }).piece, 'piece 1')
  assert.equal(chosen([a(0.9)[0], pick('piece', 'piece 1', { 'piece 1': 0.9 }), pick('sort', 'explanation', { explanation: 0.9 })], { ...o, latest: 'the diagram' }).piece, 'piece 3')
})
test('a question about what she did is answered without reading anything', () => {
  const d = chosen([pick('action', 'talk', { talk: 0.9 }), { name: 'about_her', probability: 0.9 }, { name: 'uses', probability: 0.9 }, { name: 'research', probability: 0.8 }, { name: 'needs', probability: 0.8 }], { ...none, pieces: [drawn] })
  assert.deepEqual([d.uses, d.research, d.needs], [false, false, false])
})

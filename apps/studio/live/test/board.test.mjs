import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { formSaid, NEEDS, triesKey } from '../openai-key.mjs'

test('only what is the board’s is asked of it', async () => {
  const { boardPath } = await import('../board.mjs')
  assert.equal(boardPath('GET', '/board/mind.js'), '/mind.js')
  assert.equal(boardPath('GET', '/board/fonts/list.json'), '/fonts/list.json')
  assert.equal(boardPath('GET', '/pictures/0123456789abcdef.jpg'), '/pictures/0123456789abcdef.jpg')
  assert.equal(boardPath('POST', '/board/api/decide'), '/api/decide')
  for (const path of [
    '/board/runs/last.json',
    '/board/../server.mjs',
    '/board/server',
    '/live.html',
    '/pictures/x.jpg',
  ])
    assert.equal(boardPath('GET', path), null, path)
  assert.equal(boardPath('POST', '/board/mind.js'), null)
  assert.equal(boardPath('POST', '/live/decide'), null)
})

test('the board hears its own page, and only where the asking was looked at before', async (t) => {
  const seen = []
  const board = createServer((req, res) => {
    seen.push([req.method, req.url, req.headers.host, req.headers.origin ?? null])
    res.writeHead(200, { 'content-type': 'application/x-ndjson', 'set-cookie': 'a=b' }).end('{"done":1}\n')
  })
  await new Promise((done) => board.listen(0, '127.0.0.1', done))
  process.env.BOARD_PORT = String(board.address().port)
  const { passes } = await import(`../board.mjs?with=${process.env.BOARD_PORT}`)
  const front = createServer((req, res) => passes(req, res, '/api/decide'))
  await new Promise((done) => front.listen(0, '127.0.0.1', done))
  t.after(() => {
    board.close()
    front.close()
  })
  const address = `http://127.0.0.1:${String(front.address().port)}/board/api/decide`
  const r = await fetch(address, { method: 'POST', body: '{}', headers: { cookie: 'secret=1', authorization: 'x' } })
  assert.equal(await r.text(), '{"done":1}\n')
  assert.equal(r.headers.get('set-cookie'), null)
  const at = `localhost:${process.env.BOARD_PORT}`
  assert.deepEqual(seen, [['POST', '/api/decide', at, `http://${at}`]])
  await new Promise((done) => board.close(done))
  const gone = await fetch(address, { method: 'POST', body: '{}' })
  assert.match(JSON.parse(await gone.text()).error, /not running/u)
})

test('a key is told by its form, and by the models that are there for it', async () => {
  assert.equal(formSaid('sk-abc'), '')
  assert.match(formSaid('AIzaabc'), /Google key/u)
  const answers =
    (status, ids = []) =>
    async () => ({ ok: status === 200, status, json: async () => ({ data: ids.map((id) => ({ id })) }) })
  const all = Object.keys(NEEDS)
  assert.equal((await triesKey('sk-a', answers(200, all))).takes, 'yes')
  assert.equal((await triesKey('sk-a', answers(401))).takes, 'no')
  const { takes, says } = await triesKey('sk-secret', answers(200, all.slice(1)))
  assert.equal(takes, 'part')
  assert.match(says, new RegExp(all[0], 'u'))
  assert.doesNotMatch(says, /secret/u)
})

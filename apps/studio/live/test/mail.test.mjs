import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'

const got = []
let status = () => 200
const resend = createServer(async (req, res) => {
  let all = ''
  for await (const part of req) all += part
  got.push({ headers: req.headers, body: JSON.parse(all) })
  res.writeHead(status(JSON.parse(all))).end('{}')
})
let mail
before(async () => {
  await new Promise((r) => resend.listen(0, '127.0.0.1', r))
  process.env.RESEND_URL = `http://127.0.0.1:${resend.address().port}`
  mail = await import('../mail.mjs')
})
after(() => resend.close())
const folder = mkdtempSync(join(tmpdir(), 'mail-'))
const card = {
  to: ['Ana@example.com', 'ben@example.com', 'ana@example.com '],
  subject: 'Merry\r\nBcc: x@example.com',
  name: 'Davide" <evil@example.com>',
  replyTo: 'me@example.com',
  paragraphs: ['Dear <b>Team</b>,', 'Thank you & all the best'],
  picture: 'AAAA',
  says: 'A "snowy" village',
}

test('without a key nothing is sent, and the mail is a file', async () => {
  const is = await mail.mailer({ folder })(card)
  assert.equal(is.sent, 0)
  assert.equal(got.length, 0)
  const html = readFileSync(is.file, 'utf8')
  assert.match(html, /data:image\/jpeg;base64,AAAA/u)
  assert.match(html, /Dear &lt;b&gt;Team&lt;\/b&gt;,/u)
})
test('each address gets its own mail, once, and no header can be slipped in', async () => {
  const sends = mail.mailer({ key: 'k', folder })
  assert.deepEqual(await sends(card), { sent: 2, failed: [], file: null })
  await sends(card)
  assert.deepEqual(
    got.slice(0, 2).map(({ body }) => body.to),
    [['ana@example.com'], ['ben@example.com']],
  )
  const [one, two, again] = got.map(({ headers }) => headers['idempotency-key'])
  assert.notEqual(one, two)
  assert.equal(one, again)
  const [{ body }] = got
  assert.equal(body.subject, 'Merry Bcc: x@example.com')
  assert.equal(body.from, '"Davide evil@example.com via Sophia" <onboarding@resend.dev>')
  assert.equal(body.reply_to, 'me@example.com')
  assert.match(body.html, /src="cid:picture"/u)
  assert.equal(body.attachments[0].content_id, 'picture')
})
test('who could not be reached is told, with why', async () => {
  status = ({ to }) => (to[0].startsWith('ben') ? 403 : 200)
  const is = await mail.mailer({ key: 'k', folder })({ ...card, subject: 'Another' })
  assert.equal(is.sent, 1)
  assert.equal(is.failed[0].address, 'ben@example.com')
  assert.match(is.failed[0].why, /your Resend account/u)
})
test('nothing goes to half an address, or to nobody', async () => {
  const sends = mail.mailer({ key: 'k', folder })
  await assert.rejects(sends({ ...card, to: [] }))
  await assert.rejects(sends({ ...card, to: ['Tom'] }))
  await assert.rejects(sends({ ...card, replyTo: 'me' }))
})
test('only an address they said themselves counts', () => {
  const lines = [
    { who: 'you', text: 'Send it to Davide at example dot com, please' },
    { who: 'sophia', text: 'To tom@example.com?' },
  ]
  assert.deepEqual(mail.saidOf(['davide@example.com', 'tom@example.com', 'ana@example.com'], lines), [
    'davide@example.com',
  ])
})

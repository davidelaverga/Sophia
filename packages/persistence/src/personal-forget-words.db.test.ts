// Forgetting a private note with its words (migration 0210, amendment A115), level: sql-run. Every call runs on the
// non-owner sophia_api login with a transaction-local actor, as the API does; the migration owner only inspects. What
// matters here: after it, the words are in no row of the database that names this person, the companion is no longer
// given them, nothing goes that was not shown first, and undoing a keep is what it was. Every word is synthetic.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, describe, it } from 'node:test'
import type pg from 'pg'
import { DomainError } from '@sophia/domain'
import { createTestDatabase, seedProject, type TestDatabase } from '@sophia/test-support'
import {
  beginCompanionCall,
  carryPersonalNote,
  claimPersonalReply,
  createPool,
  endCompanionCall,
  erasePersonalSpace,
  failPersonalReply,
  forgetPersonalNote,
  forgetPersonalWords,
  keepPersonalNote,
  previewPersonalForget,
  readCompanionContext,
  readPersonalSpace,
  recordPersonalGreeting,
  recordPersonalReply,
  renewPersonalReply,
  sendPersonalTurn,
  takeBackPersonalRelease,
  withActor,
} from './index.ts'

let db: TestDatabase
let pool: pg.Pool
let inspect: pg.Pool

before(async () => {
  db = await createTestDatabase(undefined, { assembler: false })
  pool = createPool(db.apiUrl, { max: 4 })
  inspect = createPool(db.ownerUrl, { max: 2 })
})
after(async () => {
  await Promise.all([pool.end(), inspect.end()])
  await db.drop()
})

const write = <T>(actor: string, fn: (c: pg.PoolClient) => Promise<T>) => withActor(pool, actor, 'write', fn)
const read = <T>(actor: string, fn: (c: pg.PoolClient) => Promise<T>) => withActor(pool, actor, 'read', fn)
const key = () => randomUUID()

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p
    return 'resolved'
  } catch (err) {
    return err instanceof DomainError ? err.code : `raw:${String(err)}`
  }
}

/** The person says something, under `sendKey`; the turn's id. */
async function say(actor: string, text: string, sendKey = key()): Promise<string> {
  const { turnId } = await write(actor, (c) => sendPersonalTurn(c, sendKey, text))
  assert.ok(turnId)
  return turnId
}

async function answer(actor: string, turnId: string, text: string, suggestion: string | null = null) {
  const claim = await write(actor, (c) => claimPersonalReply(c, turnId))
  assert.ok(claim)
  await write(actor, (c) => recordPersonalReply(c, turnId, claim, text, suggestion))
}

const keep = async (actor: string, note: Parameters<typeof keepPersonalNote>[2], under = key()): Promise<string> => {
  const { noteId } = await write(actor, (c) => keepPersonalNote(c, under, note))
  assert.ok(noteId)
  return noteId
}

const preview = (actor: string, noteId: string) => read(actor, (c) => previewPersonalForget(c, noteId))
const forget = (actor: string, noteId: string, reach: string, under = key()) =>
  write(actor, (c) => forgetPersonalWords(c, under, noteId, reach))
const spaceOf = (actor: string) => read(actor, (c) => readPersonalSpace(c))
const said = async (actor: string) => (await spaceOf(actor)).turns.map((t) => t.text)

/** Every table of the schema with a row holding `words` anywhere, in any column, whoever's it is. */
async function tablesHolding(words: string): Promise<string[]> {
  const tables = await inspect.query<{ name: string }>(
    `SELECT c.oid::regclass::text AS name FROM pg_class c
      WHERE c.relnamespace = 'sophia'::regnamespace AND c.relkind IN ('r', 'p') ORDER BY 1`,
  )
  const holding: string[] = []
  for (const { name } of tables.rows) {
    const { rows } = await inspect.query<{ held: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM ${name} t WHERE strpos(lower(t::text), lower($1)) > 0) AS held`,
      [words],
    )
    if (rows[0]?.held) holding.push(name)
  }
  return holding
}

const digestsOf = async (text: string): Promise<number> => {
  const { rows } = await inspect.query<{ n: number }>(
    `SELECT count(*)::integer AS n FROM sophia.personal_requests
      WHERE strpos(semantic_request::text, encode(sha256(convert_to($1, 'UTF8')), 'hex')) > 0`,
    [text],
  )
  return rows[0]?.n ?? 0
}

const NOTE = 'Allergic to brazil nuts since the hospital in Lisbon'
const SOURCE = 'By the way, I have been allergic to brazil nuts since the hospital in Lisbon, two years ago.'

/** A conversation with one note in three exchanges, and one that says something close in other words. */
async function told() {
  const ana = randomUUID()
  const sendKey = key()
  const source = await say(ana, SOURCE, sendKey)
  await answer(ana, source, 'That must have been frightening. I will plan meals without them.', NOTE)
  const suggestionId = (await spaceOf(ana)).turns.find((t) => t.suggestion)?.suggestion?.id
  assert.ok(suggestionId)
  const keepKey = key()
  const noteId = await keep(ana, { text: NOTE, fromTurnId: source, suggestionId }, keepKey)
  const again = await say(ana, 'Remember: allergic to brazil nuts since the hospital in Lisbon. So no pesto?')
  await answer(ana, again, 'Right, no pesto from that shop.')
  const asked = await say(ana, 'What did I tell you about food?')
  await answer(ana, asked, 'You are allergic to brazil nuts since the hospital in Lisbon.')
  const close = await say(ana, 'Dinner on Friday should be nut free.')
  await answer(ana, close, 'I will look for a place.')
  return { ana, source, sendKey, keepKey, noteId, suggestionId }
}

describe('forgetting a private note with its words (0210)', () => {
  it('leaves the words nowhere: not in the conversation, not in what the companion is given, in no table', async () => {
    const { ana, source, noteId } = await told()
    const beside = await keep(ana, { text: 'Ask about the Lisbon insurance', fromTurnId: source })
    assert.deepEqual(await tablesHolding('brazil nuts'), [
      'sophia.personal_notes',
      'sophia.personal_suggestions',
      'sophia.personal_turns',
    ])
    assert.equal(await digestsOf(SOURCE), 1)

    const shown = await preview(ana, noteId)
    assert.deepEqual([shown.messages.length, shown.unseen, shown.writing], [6, 0, false])
    assert.deepEqual(
      shown.messages.map((m) => `${m.author}: ${m.text}`),
      (await spaceOf(ana)).turns.slice(0, 6).map((t) => `${t.author}: ${t.text}`),
      'every message that goes is shown whole, in order',
    )
    const receipt = await forget(ana, noteId, shown.reach)
    assert.deepEqual(
      [receipt.operation, receipt.noteId, receipt.erased],
      ['forget_words', noteId, { turns: 6, notes: 1, suggestions: 1 }],
    )

    assert.deepEqual(await tablesHolding('brazil nuts'), [])
    assert.equal(await digestsOf(SOURCE), 0, 'a digest of a short message could be guessed')
    assert.equal(await digestsOf(NOTE), 0)
    assert.deepEqual(await said(ana), ['Dinner on Friday should be nut free.', 'I will look for a place.'])
    // The other note kept from the same message is hers: it stays, unlinked.
    const { notes } = await spaceOf(ana)
    assert.deepEqual(
      notes.map((n) => [n.id, n.text, n.fromTurnId]),
      [[beside, 'Ask about the Lisbon insurance', null]],
    )
    // What the companion is given for her next message.
    const next = await say(ana, 'Any news?')
    const claim = await write(ana, (c) => claimPersonalReply(c, next))
    assert.ok(claim)
    const context = await write(ana, (c) => readCompanionContext(c, next, claim))
    assert.equal(JSON.stringify(context).includes('brazil'), false)
    assert.deepEqual(
      context?.history.map((h) => h.text),
      ['Dinner on Friday should be nut free.', 'I will look for a place.', 'Any news?'],
    )
  })

  it('undoing a keep is what it was: the message stays, and her suggestion is offered again', async () => {
    const { ana, noteId, suggestionId } = await told()
    const conversation = await said(ana)
    await write(ana, (c) => forgetPersonalNote(c, key(), noteId))
    const space = await spaceOf(ana)
    assert.deepEqual(space.notes, [])
    assert.deepEqual(
      space.turns.map((t) => t.text),
      conversation,
    )
    assert.equal(space.turns.find((t) => t.suggestion?.id === suggestionId)?.suggestion?.state, 'open')
    // Forgotten afterwards by a note of her own, it all goes, the reopened suggestion too.
    const own = await keep(ana, { text: NOTE })
    await forget(ana, own, (await preview(ana, own)).reach)
    assert.equal((await tablesHolding('brazil nuts')).length, 0)
  })

  it('reaches nobody else, and nobody else reaches it: another person and a project admin find no note', async () => {
    const { ana, noteId } = await told()
    const bea = randomUUID()
    const theirs = await say(bea, SOURCE)
    await answer(bea, theirs, 'Understood.')
    const admin = randomUUID()
    await seedProject(db.ownerUrl, { title: 'Shared', admin, editors: [ana] })
    const { reach } = await preview(ana, noteId)
    for (const actor of [bea, admin]) {
      assert.equal(await codeOf(preview(actor, noteId)), 'not_found')
      assert.equal(await codeOf(forget(actor, noteId, reach)), 'not_found')
    }
    await forget(ana, noteId, reach)
    assert.deepEqual(await said(bea), [SOURCE, 'Understood.'])
    // The other tests read every row of the database for these words.
    await write(bea, (c) => erasePersonalSpace(c, key(), 'delete'))
  })

  it('refuses when anything else would go than what was shown, and then nothing goes', async () => {
    const { ana, noteId } = await told()
    const shown = await preview(ana, noteId)
    const later = await say(ana, 'She asked if I am allergic to brazil nuts since the hospital in Lisbon.')
    await answer(ana, later, 'What did you say?')
    const all = await said(ana)
    assert.equal(await codeOf(forget(ana, noteId, shown.reach)), 'stale_revision')
    assert.equal(await codeOf(forget(ana, noteId, 'a'.repeat(64))), 'stale_revision')
    assert.equal(await codeOf(forget(ana, noteId, 'everything')), 'invalid_request')
    assert.deepEqual(await said(ana), all)
    assert.equal((await spaceOf(ana)).notes.length, 1)
    const now = await preview(ana, noteId)
    assert.equal(now.messages.length, 8)
    await forget(ana, noteId, now.reach)
    assert.equal((await said(ana)).length, 2)
  })

  it('waits while Sophia is writing: an answer asked from the old conversation can’t bring the words back', async () => {
    const { ana, noteId } = await told()
    const { reach } = await preview(ana, noteId)
    // A reply waited for.
    const waiting = await say(ana, 'And for Saturday?')
    assert.equal((await preview(ana, noteId)).writing, true)
    assert.equal(await codeOf(forget(ana, noteId, reach)), 'stale_revision')
    const claim = await write(ana, (c) => claimPersonalReply(c, waiting))
    assert.ok(claim)
    // A call in flight, though its turn already reads as failed.
    const call = randomUUID()
    await write(ana, (c) => beginCompanionCall(c, call))
    await write(ana, (c) => failPersonalReply(c, waiting, claim))
    assert.equal((await preview(ana, noteId)).writing, true)
    assert.equal(await codeOf(forget(ana, noteId, reach)), 'stale_revision')
    await write(ana, (c) => endCompanionCall(c, call))
    assert.equal((await preview(ana, noteId)).writing, false)
    await forget(ana, noteId, reach)
    assert.equal((await tablesHolding('brazil nuts')).length, 0)
  })

  it('takes every answer that never reached her, whatever its words, and leaves the messages they were for', async () => {
    const { ana, noteId } = await told()
    const failed = await say(ana, 'Which snack for the train?')
    const claim = await write(ana, (c) => claimPersonalReply(c, failed))
    assert.ok(claim)
    await write(ana, (c) => failPersonalReply(c, failed, claim))
    const first = await preview(ana, noteId)
    await inspect.query(
      `INSERT INTO sophia.personal_settled_answers(owner_id, turn_id, call_id, epoch, body)
       VALUES ($1, $2, gen_random_uuid(), 0, 'Fruit. You can’t eat brazil nuts.')`,
      [ana, failed],
    )
    const shown = await preview(ana, noteId)
    assert.deepEqual([first.unseen, shown.unseen], [0, 1])
    assert.equal(JSON.stringify(shown).includes('Fruit'), false, 'its words stay off the wire')
    assert.equal(await codeOf(forget(ana, noteId, first.reach)), 'stale_revision', 'not what she was told')
    await forget(ana, noteId, shown.reach)
    assert.deepEqual(await tablesHolding('brazil nuts'), [])
    assert.equal((await said(ana)).at(-1), 'Which snack for the train?')
  })

  it('shows a suggestion that goes though the reply above it stays', async () => {
    const { ana, noteId } = await told()
    const asked = await say(ana, 'Anything to write down from today?')
    await answer(ana, asked, 'One thing, if you like.', 'Allergic to brazil nuts since the hospital in Lisbon, 2024')
    const shown = await preview(ana, noteId)
    assert.deepEqual(
      shown.messages.slice(6).map((m) => [m.kind, m.author, m.text]),
      [['suggestion', 'sophia', 'Allergic to brazil nuts since the hospital in Lisbon, 2024']],
    )
    await forget(ana, noteId, shown.reach)
    assert.deepEqual(await tablesHolding('brazil nuts'), [])
    assert.deepEqual((await said(ana)).slice(-2), ['Anything to write down from today?', 'One thing, if you like.'])
  })

  it('shows every message that goes, however many: none is only counted', async () => {
    const ana = randomUUID()
    await say(ana, 'First words')
    await inspect.query(
      `WITH asked AS (INSERT INTO sophia.personal_turns(owner_id, seq, author, body, reply, asked_at)
         SELECT $1, 2 * n, 'person', 'I am so tired today, day ' || n, 'answered', now() FROM generate_series(1, 130) n
         RETURNING id, seq)
       INSERT INTO sophia.personal_turns(owner_id, seq, author, body, reply_to)
         SELECT $1, seq + 1, 'sophia', 'Rest, then. Answer ' || seq, id FROM asked`,
      [ana],
    )
    await inspect.query('UPDATE sophia.personal_spaces SET turn_seq = 261 WHERE owner_id = $1', [ana])
    await inspect.query(`UPDATE sophia.personal_turns SET reply = 'failed' WHERE owner_id = $1 AND seq = 1`, [ana])
    const noteId = await keep(ana, { text: 'I am so tired today' })
    const shown = await preview(ana, noteId)
    assert.equal(shown.messages.length, 260)
    const { erased } = await forget(ana, noteId, shown.reach)
    assert.equal(erased?.turns, 260)
    assert.deepEqual(await said(ana), ['First words'])
  })

  it('answers a retry with its receipt, and a late retry of what wrote the words with its refusal', async () => {
    const { ana, source, sendKey, keepKey, noteId, suggestionId } = await told()
    const { reach } = await preview(ana, noteId)
    const under = key()
    const first = await forget(ana, noteId, reach, under)
    assert.deepEqual(await forget(ana, noteId, reach, under), first)
    assert.equal(await codeOf(forget(ana, noteId, 'b'.repeat(64), under)), 'idempotency_conflict')
    assert.equal(await codeOf(forget(ana, noteId, reach)), 'not_found')
    assert.equal(await codeOf(say(ana, SOURCE, sendKey)), 'request_erased')
    assert.equal(
      await codeOf(keep(ana, { text: NOTE, fromTurnId: source, suggestionId }, keepKey)),
      'stale_revision',
      'the note it kept was forgotten',
    )
    assert.deepEqual(await tablesHolding('brazil nuts'), [])
  })

  it('a carried note is taken back first: the project’s copy never outlives a note said to be forgotten', async () => {
    const { ana, noteId } = await told()
    const { projectId } = await seedProject(db.ownerUrl, { title: 'Offsite', admin: ana })
    const { reach } = await preview(ana, noteId)
    const { releaseId } = await write(ana, (c) => carryPersonalNote(c, key(), noteId, projectId, 'Ana'))
    assert.ok(releaseId)
    assert.equal(await codeOf(preview(ana, noteId)), 'stale_revision')
    assert.equal(await codeOf(forget(ana, noteId, reach)), 'stale_revision')
    await write(ana, (c) => takeBackPersonalRelease(c, key(), releaseId))
    await forget(ana, noteId, reach)
    assert.deepEqual(await tablesHolding('brazil nuts'), [])
  })

  it('finds a note however short it is, however it is typed, and in scripts written without spaces', async () => {
    const cases: [note: string, says: string, other: string][] = [
      ['Pregnant', 'I am pregnant and nobody at work knows.', 'The pregnancy book is on the shelf.'],
      ['PIN 4417', 'My pin: 4417, the same as the bike lock', 'The room is 44170.'],
      ['I’m tired', "Honestly? I'm TIRED.", 'I am never tired of this song.'],
      ['Soy alérgica al marisco', 'Recuerda: soy alergica al marisco', 'El marisco estaba bueno.'],
      ['ピーナッツアレルギー', '私はピーナッツアレルギーです。', 'ピーナッツを買いました。'],
      ['我对花生过敏', '医生说我对花生过敏，要小心。', '花生酱在哪里？'],
      ['🤰', 'So… 🤰!', 'So…'],
    ]
    for (const [note, says, other] of cases) {
      const ana = randomUUID()
      const holds = await say(ana, says)
      await answer(ana, holds, 'I understand.')
      const kept = await say(ana, other)
      await answer(ana, kept, 'Noted.')
      const noteId = await keep(ana, { text: note })
      const shown = await preview(ana, noteId)
      assert.deepEqual(
        shown.messages.map((m) => m.text),
        [says, 'I understand.'],
        note,
      )
      await forget(ana, noteId, shown.reach)
      assert.deepEqual(await said(ana), [other, 'Noted.'], note)
    }
  })

  it('shows nothing for a note no message repeats, and then only the note goes', async () => {
    const ana = randomUUID()
    const source = await say(ana, 'My sister Marta called.')
    await answer(ana, source, 'How is she?')
    const alone = await keep(ana, { text: 'Water the plants every other Sunday' })
    const shown = await preview(ana, alone)
    assert.deepEqual([shown.messages, shown.unseen], [[], 0])
    await forget(ana, alone, shown.reach)
    assert.equal((await said(ana)).length, 2)
    assert.deepEqual((await spaceOf(ana)).notes, [])
  })

  it('a process that stalled past its wait writes nothing when it comes back, a reply or a welcome', async () => {
    const { ana, noteId } = await told()
    const stalled = await say(ana, 'What can I order here?')
    const claim = await write(ana, (c) => claimPersonalReply(c, stalled))
    assert.ok(claim)
    const lapse = `now() - interval '3 minutes'`
    await inspect.query(
      `UPDATE sophia.personal_turns SET asked_at = ${lapse}, answering_since = ${lapse} WHERE id = $1`,
      [stalled],
    )
    const greeting = randomUUID()
    const greetKey = key()
    await inspect.query(
      `INSERT INTO sophia.personal_greeting_claims(owner_id, request_key, semantic, claim, claimed_at)
       VALUES ($1, $2, sophia.personal_greeting_request(NULL), $3, ${lapse})`,
      [ana, greetKey, greeting],
    )
    await forget(ana, noteId, (await preview(ana, noteId)).reach)
    const words = 'No pesto: you are allergic to brazil nuts since the hospital in Lisbon.'
    assert.equal(await write(ana, (c) => renewPersonalReply(c, stalled, claim)), false)
    await write(ana, (c) => recordPersonalReply(c, stalled, claim, words, NOTE))
    // Her last message is hours old, so a welcome is due: only the claim that went stops this one.
    await inspect.query(
      `UPDATE sophia.personal_turns SET created_at = now() - interval '5 hours' WHERE owner_id = $1`,
      [ana],
    )
    await write(ana, (c) => recordPersonalGreeting(c, greetKey, greeting, null, words))
    assert.deepEqual(await tablesHolding('brazil nuts'), [])
    // She can ask again: her message stands as one that got no answer.
    assert.equal((await spaceOf(ana)).turns.find((t) => t.id === stalled)?.reply, 'failed')
  })

  it('at once with another forget and a message: each goes whole or is refused, and nothing hangs', async () => {
    const { ana, noteId } = await told()
    const { reach } = await preview(ana, noteId)
    const under = key()
    const [one, two, sent] = await Promise.all([
      codeOf(forget(ana, noteId, reach, under)),
      codeOf(forget(ana, noteId, reach, under)),
      codeOf(say(ana, 'Are you there?')),
    ])
    assert.equal(sent, 'resolved')
    assert.equal(one, two, 'one key, one outcome, unless the message came between')
    const left = await said(ana)
    assert.equal(left.at(-1), 'Are you there?')
    if (one === 'resolved') assert.equal(left.length, 3)
    else assert.deepEqual([one, left.length], ['stale_revision', 9])
    // The other tests read every row of the database for these words.
    await write(ana, (c) => erasePersonalSpace(c, key(), 'delete'))
  })
})

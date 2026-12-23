import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { onlineManager, QueryClient, QueryObserver } from '@tanstack/react-query'
import type { PersonalReceipt, PersonalSpace } from '@sophia/contracts'
import { ApiError } from '../../api/client.ts'
import { forgetNote, forgottenKey } from './forget-write.ts'
import { personalFailure } from './write-words.ts'

const NAME = 'Ana'
const at = '2026-12-23T10:00:00.000Z'
type Turn = PersonalSpace['turns'][number]
const turn = (seq: number, text: string, over: Partial<Turn> = {}): Turn => ({
  id: `t${String(seq)}`,
  seq,
  author: seq % 2 === 1 ? 'person' : 'sophia',
  text,
  createdAt: at,
  replyTo: null,
  reply: seq % 2 === 1 ? 'answered' : null,
  suggestion: null,
  ...over,
})
const note = (id: string, fromTurnId: string | null) => ({
  id,
  text: `Words of ${id}`,
  keptBy: 'person' as const,
  fromTurnId,
  createdAt: at,
})
const whole = (): PersonalSpace => ({
  companion: 'rehearsal',
  revision: 3,
  epoch: 1,
  days: 1,
  earlier: false,
  releases: [],
  turns: [
    turn(1, 'I am allergic to nuts'),
    turn(2, 'Noted.'),
    turn(3, 'Dinner?'),
    turn(4, 'Friday.', { suggestion: { id: 's1', text: 'Allergic to nuts', state: 'open' } }),
  ],
  notes: [note('n1', 't1'), note('n2', 't2')],
})
const GONE = new Set(['t1', 't2', 's1'])
const left = (): PersonalSpace => ({
  ...whole(),
  revision: 4,
  turns: [turn(3, 'Dinner?'), turn(4, 'Friday.')],
  notes: [note('n2', null)],
})
const receipt = { operation: 'forget_words' } as unknown as PersonalReceipt
const lost = () => new ApiError(0, 'outcome_unknown', 'No reply from Sophia', 'same_admission_key')
const refused = (status: number, code: string) => new ApiError(status, code, code, 'never')

/** What the page says of a forget once it is over. */
const says = (run: Promise<void>) =>
  run.then(
    () => 'forgotten',
    (err: unknown) => personalFailure(err),
  )

/** The page with the space shown; `server` is what a read finds now, or the error it gives. */
function page(server: { space: PersonalSpace | Error }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const queryKey = ['personal', NAME]
  const read = () => (server.space instanceof Error ? Promise.reject(server.space) : Promise.resolve(server.space))
  client.setQueryData(queryKey, whole())
  const seen: (PersonalSpace | undefined)[] = []
  const stop = new QueryObserver<PersonalSpace>(client, {
    queryKey,
    queryFn: read,
    staleTime: Number.POSITIVE_INFINITY,
  }).subscribe((result) => seen.push(result.data))
  client.setQueryData(['personal', NAME, 'waiting', 1], { turns: [turn(2, 'Noted.')], pending: false })
  client.setQueryData(['vision', 'needs', 'x'], { needs: [{ title: 'Noted.' }] })
  client.setQueryData(['mentions', 'needs', 'x'], { needs: [{ title: 'Noted.' }] })
  const forget = (...answers: (PersonalReceipt | Error)[]) => {
    const keys: string[] = []
    const run = forgetNote(client, NAME, { noteId: 'n1', gone: GONE }, (key) => {
      keys.push(key)
      const answer = answers.length > 1 ? answers.shift() : answers[0]
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer ?? receipt)
    })
    return { run, keys }
  }
  return { client, seen, stop, forget, shown: () => client.getQueryData<PersonalSpace>(queryKey) }
}

const texts = (space: PersonalSpace | undefined) => space?.turns.map((t) => t.text)

describe('forgetting a note, on the page', () => {
  it('takes it and what went with it out at once, and the space is never blank meanwhile', async () => {
    const server = { space: left() }
    const p = page(server)
    await p.forget(receipt).run
    assert.deepEqual(p.shown(), left())
    assert.equal(p.seen.includes(undefined), false, 'what is being typed keeps its field')
    assert.equal(
      JSON.stringify(
        p.client
          .getQueryCache()
          .getAll()
          .map((q) => q.state.data),
      ).includes('Noted'),
      false,
    )
    assert.deepEqual(p.client.getQueryData(forgottenKey(NAME)), GONE)
    p.stop()
  })

  it('shows none of it though the space can’t be read again', async () => {
    const p = page({ space: new TypeError('Failed to fetch') })
    await p.forget(receipt).run
    const { turns, notes } = p.shown() ?? whole()
    assert.deepEqual(texts(p.shown()), ['Dinner?', 'Friday.'])
    assert.equal(turns.at(-1)?.suggestion, null)
    assert.deepEqual(
      notes.map((n) => [n.id, n.fromTurnId]),
      [['n2', null]],
    )
    p.stop()
  })

  it('no answer, then its receipt under the same key: it is forgotten', async () => {
    const p = page({ space: left() })
    const { run, keys } = p.forget(lost(), receipt)
    assert.equal(await says(run), 'forgotten')
    assert.equal(new Set(keys).size, 1)
    assert.equal(keys.length, 2)
    p.stop()
  })

  for (const [when, answers] of [
    ['a proxy’s 502', [refused(502, 'http_502')]],
    ['no answer, then a sign-in refused', [lost(), refused(401, 'unauthenticated')]],
    ['no answer twice', [lost(), lost()]],
  ] as const) {
    it(`${when}: the space says whether it went`, async () => {
      const gone = page({ space: left() })
      assert.equal(await says(gone.forget(...answers).run), 'forgotten')
      assert.deepEqual(texts(gone.shown()), ['Dinner?', 'Friday.'])
      gone.stop()
      const kept = page({ space: whole() })
      assert.match(await says(kept.forget(...answers).run), /nothing was forgotten\. Try again\.$/)
      assert.equal(kept.shown()?.turns.length, 4)
      kept.stop()
    })
  }

  it('no answer and nothing to read: it says nobody can tell yet, and leaves the page as it was', async () => {
    const failing = page({ space: new TypeError('Failed to fetch') })
    assert.match(await says(failing.forget(lost()).run), /it may or may not be forgotten/)
    assert.equal(failing.shown()?.turns.length, 4)
    failing.stop()
    // Offline, a read waits instead of failing.
    const offline = page({ space: whole() })
    onlineManager.setOnline(false)
    try {
      assert.match(await says(offline.forget(lost()).run), /it may or may not be forgotten/)
      assert.equal(offline.shown()?.turns.length, 4)
    } finally {
      onlineManager.setOnline(true)
      offline.stop()
    }
  })

  it('refused: says nothing was forgotten, or that the note had gone already', async () => {
    const changed = page({ space: whole() })
    assert.match(await says(changed.forget(refused(409, 'stale_revision')).run), /^What goes with it changed/)
    changed.stop()
    const elsewhere = page({ space: left() })
    assert.equal(await says(elsewhere.forget(refused(404, 'not_found')).run), 'That note was already gone.')
    elsewhere.stop()
    const plain = page({ space: whole() })
    assert.equal(await says(plain.forget(refused(403, 'forbidden')).run), 'That isn’t yours to change here.')
    plain.stop()
  })
})

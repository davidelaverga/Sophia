import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { actionCardSpec } from './fixtures/action-card.ts'
import { NO_CANDIDATE, NOT_SERVED, UNKNOWN_OUTCOME } from './host-view.ts'
import { decideSurface } from './decide-surface.ts'
import { isLocalAction, perform } from './perform.ts'
import type { SurfaceCandidate } from './host-view.ts'
import type { ActionHandler } from './perform.ts'

interface Mine extends SurfaceCandidate {
  recordId: string
}
const MINE: Mine = { id: 'approval-wanted:7f3a0c1e', recordId: 'record-of-the-host' }
const OTHER: Mine = { id: 'approval-wanted:other', recordId: 'record-of-someone-else' }
const CANDIDATES = [OTHER, MINE]

/** A handler that records what it was given. */
const recorder = () => {
  const calls: { input: unknown; candidate: unknown }[] = []
  const handler: ActionHandler<Mine> = (input, candidate) => {
    calls.push({ input, candidate })
    return Promise.resolve({ ok: true, words: 'Done.' })
  }
  return { calls, handler }
}

const refuse: ActionHandler<Mine> = () => Promise.resolve({ ok: false, words: 'You cannot approve this.' })
const throws: ActionHandler<Mine> = () => {
  throw new Error('boom')
}
const rejects: ActionHandler<Mine> = () => Promise.reject(new Error('boom'))

describe('performing an action', () => {
  it('gives the handler the action, the card’s candidate id and the host’s own candidate', async () => {
    const { calls, handler } = recorder()
    const result = await perform({ action: 'markSeen' }, MINE.id, CANDIDATES, { markSeen: handler })
    assert.deepEqual(result, { ok: true, words: 'Done.' })
    assert.equal(calls.length, 1)
    assert.deepEqual(calls[0]?.input, { action: 'markSeen', candidateId: MINE.id })
    assert.equal(calls[0]?.candidate, MINE)
  })

  it('ignores a target a binding carries: params, ids and records written in the spec change nothing', async () => {
    const { calls, handler } = recorder()
    const binding = {
      action: 'markSeen',
      params: { candidateId: OTHER.id, recordId: 'record-of-someone-else' },
      candidateId: OTHER.id,
      target: OTHER,
    }
    await perform(binding, MINE.id, CANDIDATES, { markSeen: handler })
    assert.deepEqual(calls[0]?.input, { action: 'markSeen', candidateId: MINE.id })
    assert.equal(calls[0]?.candidate, MINE)
    assert.notEqual(calls[0]?.candidate, OTHER)
  })

  it('refuses a spec whose handler binding carries extra fields, before anything renders', () => {
    const spec = actionCardSpec()
    const pill = spec.elements['c1b1']
    assert.ok(pill)
    pill.on = { press: { action: 'approveVersion', params: { candidateId: OTHER.id } } as never }
    const decision = decideSurface([spec], CANDIDATES, () => true)
    assert.equal(decision.kind, 'list')
    assert.ok(decision.kind === 'list' && decision.problems[0]?.detail.includes('action_params_not_allowed'))
    pill.on = { press: { action: 'approveVersion', target: OTHER.id } as never }
    const second = decideSurface([spec], CANDIDATES, () => true)
    assert.ok(second.kind === 'list' && second.problems[0]?.detail.includes('action_binding_malformed'))
  })

  it('says so, and calls nothing, when the card’s candidate is not in the host’s list', async () => {
    const { calls, handler } = recorder()
    const result = await perform({ action: 'markSeen' }, 'gone:1', CANDIDATES, { markSeen: handler })
    assert.deepEqual(result, { ok: false, words: NO_CANDIDATE })
    assert.equal(calls.length, 0)
  })

  it('refuses an action the pilot does not serve, in words, without calling a handler', async () => {
    const { calls, handler } = recorder()
    const result = await perform({ action: 'regenerate' }, MINE.id, CANDIDATES, { regenerate: handler })
    assert.deepEqual(result, { ok: false, words: NOT_SERVED })
    assert.equal(calls.length, 0)
  })

  it('refuses an unknown action name and an action with no handler, in words', async () => {
    const { calls, handler } = recorder()
    assert.equal((await perform({ action: 'wipe' }, MINE.id, CANDIDATES, { markSeen: handler })).ok, false)
    assert.equal((await perform(null, MINE.id, CANDIDATES, { markSeen: handler })).ok, false)
    assert.deepEqual(await perform({ action: 'sendToBuild' }, MINE.id, CANDIDATES, { markSeen: handler }), {
      ok: false,
      words: NOT_SERVED,
    })
    assert.equal(calls.length, 0)
  })

  it('does not find a handler on the prototype', async () => {
    const result = await perform(
      { action: 'markSeen' },
      MINE.id,
      CANDIDATES,
      Object.create({ markSeen: recorder().handler }) as never,
    )
    assert.equal(result.ok, false)
  })

  it('passes a refusal through in the handler’s own words', async () => {
    assert.deepEqual(await perform({ action: 'approveVersion' }, MINE.id, CANDIDATES, { approveVersion: refuse }), {
      ok: false,
      words: 'You cannot approve this.',
    })
  })

  it('never reports success for a handler that throws, rejects or answers something else', async () => {
    const strange = (() => Promise.resolve({ ok: 'yes', words: '' })) as unknown as ActionHandler<Mine>
    for (const handler of [throws, rejects, strange]) {
      assert.deepEqual(await perform({ action: 'markSeen' }, MINE.id, CANDIDATES, { markSeen: handler }), {
        ok: false,
        words: UNKNOWN_OUTCOME,
        again: true,
      })
    }
  })

  it('keeps the host’s own actions out of the handlers', () => {
    assert.deepEqual(
      ['openFocus', 'closeFocus', 'openApproval'].map((a) => isLocalAction(a as never)),
      [true, true, true],
    )
    assert.equal(isLocalAction('markSeen'), false)
    assert.equal(isLocalAction('approveVersion'), false)
  })
})

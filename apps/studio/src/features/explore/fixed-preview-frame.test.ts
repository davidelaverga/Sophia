import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fixedPreviewTarget } from './fixed-preview-frame.ts'

const shellNonce = '79276ad1-8c48-4267-874a-8bb41ce071fa'
const target = `sophia-preview-${shellNonce}`

test('only one exact shell acknowledgement may submit the named frame', () => {
  const offers: { nonce: string }[] = []
  const submissions: string[] = []
  const binding = fixedPreviewTarget(
    (offer) => offers.push(offer),
    (name) => {
      submissions.push(name)
      return true
    },
  )
  binding.receive({ kind: 'preview-target', target: '_top', shellNonce })
  binding.receive({ kind: 'preview-bound', target, shellNonce, nonce: crypto.randomUUID() })
  assert.deepEqual(offers, [])
  assert.deepEqual(submissions, [])

  binding.receive({ kind: 'preview-target', target, shellNonce })
  binding.receive({ kind: 'preview-target', target, shellNonce })
  assert.equal(offers.length, 1)
  const [offer] = offers
  assert.ok(offer)
  const { nonce } = offer
  const acknowledgement = { kind: 'preview-bound', target, shellNonce, nonce }
  binding.receive({ ...acknowledgement, target: '_top' })
  binding.receive({ ...acknowledgement, shellNonce: crypto.randomUUID() })
  binding.receive({ ...acknowledgement, nonce: crypto.randomUUID() })
  assert.equal(binding.submitted(), false)
  binding.receive(acknowledgement)
  binding.receive(acknowledgement)
  assert.equal(binding.submitted(), true)
  assert.deepEqual(submissions, [target])
})

test('a failed relay submission stays one shot', () => {
  let nonce = ''
  let submitted = 0
  const binding = fixedPreviewTarget(
    (offer) => {
      nonce = offer.nonce
    },
    () => {
      submitted++
      return false
    },
  )
  binding.receive({ kind: 'preview-target', target, shellNonce })
  const acknowledgement = { kind: 'preview-bound', target, shellNonce, nonce }
  assert.equal(binding.receive(acknowledgement), false)
  binding.receive(acknowledgement)
  assert.equal(submitted, 1)
})

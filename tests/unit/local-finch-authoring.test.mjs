import assert from 'node:assert/strict'
import { test } from 'node:test'
import { prepareLocalFinchAuthoring } from '../support/local-finch-authoring.mjs'

test('the local Finch launcher refuses every origin except explicit loopback HTTP before reading a profile', async () => {
  const bridgeUrl = 'http://127.0.0.1:8080'
  const modelUrl = 'http://127.0.0.1:8081/v1'
  for (const invalid of ['https://127.0.0.1:8080', 'http://localhost:8080', 'http://remote.invalid:8080']) {
    await assert.rejects(prepareLocalFinchAuthoring({ bridgeUrl: invalid, modelUrl }), /literal loopback/)
    await assert.rejects(prepareLocalFinchAuthoring({ bridgeUrl, modelUrl: invalid + '/v1' }), /literal loopback/)
  }
  await assert.rejects(prepareLocalFinchAuthoring({ bridgeUrl, modelUrl: modelUrl + '?extra=true' }), /literal loopback/)
})

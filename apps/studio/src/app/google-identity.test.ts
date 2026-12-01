import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { buttonOptions, googleClientIdOf, nonce, shareOf } from './google-identity.ts'

// Google's own button at the sign-in (docs/plans/google-identity-button.md).
const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8')

describe('google identity', () => {
  it('takes only a Google web client id', () => {
    const id = '73915309885-bfedbnmo9s5s1kl1183aplr5mukffo7m.apps.googleusercontent.com'
    assert.equal(googleClientIdOf(` ${id} `), id)
    assert.equal(googleClientIdOf(undefined), null)
    assert.equal(googleClientIdOf(''), null)
    assert.equal(googleClientIdOf('1'), null)
    assert.equal(googleClientIdOf('x.apps.googleusercontent.com.evil.test'), null)
  })

  it('draws Google’s dark button in the room and its outlined one on paper', () => {
    assert.equal(buttonOptions(false, 204).theme, 'filled_black')
    assert.equal(buttonOptions(true, 204).theme, 'outline')
    assert.deepEqual(
      { ...buttonOptions(false, 204.7), theme: null },
      {
        type: 'standard',
        theme: null,
        shape: 'rectangular',
        size: 'large',
        text: 'continue_with',
        logo_alignment: 'center',
        width: 204,
        locale: 'en',
      },
    )
  })

  it('asks for the tile’s share of the row, within Google’s widest', () => {
    assert.equal(shareOf(416, 8, 2), 204)
    assert.equal(shareOf(358, 8, 2), 175)
    assert.equal(shareOf(300, 8, 1), 300)
    assert.equal(buttonOptions(false, 900).width, 400)
    assert.equal(buttonOptions(false, -3).width, 0)
  })

  it('gives Google the nonce’s SHA-256 and keeps the raw one for the Auth service', async () => {
    const a = await nonce()
    const b = await nonce()
    assert.match(a.raw, /^[0-9a-f]{64}$/)
    assert.equal(a.hashed, createHash('sha256').update(a.raw).digest('hex'))
    assert.notEqual(a.raw, b.raw)
  })

  it('signs in with the token and the raw nonce, forgetting a pending unlock first', () => {
    const auth = read('./auth.ts')
    const body = auth.slice(auth.indexOf('export async function signInWithGoogleToken'))
    assert.match(body, /forgetPendingUnlock\(\)[\s\S]*signInWithIdToken\(\{ provider: 'google', token, nonce \}\)/)
    assert.match(auth, /googleClientId = oauthProviders\.includes\('google'\)\s*\? googleClientIdOf\(/)
  })

  it('is Google’s button only with a client id, and the Studio’s tile when Google’s script does not come', () => {
    assert.match(
      read('./ProviderButtons.tsx'),
      /p === 'google' && googleClientId \?\s*\(?\s*<GoogleButton key=\{p\} fallback=\{tile\(p\)\}/,
    )
    const button = read('./GoogleButton.tsx')
    assert.match(button, /if \(shown === 'failed'\) return props\.fallback/)
    assert.match(button, /nonce: pair\.hashed/)
    assert.match(button, /signInWithGoogleToken\(credential, pair\.raw\)/)
  })

  it('names what Google Identity Services loads in the page’s policy', () => {
    const policy = JSON.stringify(JSON.parse(read('../../public/vercel.json')))
    for (const part of [
      "script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/client;",
      "style-src 'self' https://accounts.google.com/gsi/style;",
      'frame-src https://accounts.google.com/gsi/;',
      "connect-src 'self' https://accounts.google.com/gsi/ ",
    ])
      assert.ok(policy.includes(part), part)
  })
})

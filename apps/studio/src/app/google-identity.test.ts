import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import {
  buttonOptions,
  buttonSize,
  googleAccountOf,
  googleClientIdOf,
  nonce,
  shareOf,
  tokenSubject,
} from './google-identity.ts'

// Google's own button at the sign-in (docs/plans/google-identity-button.md).
const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8')
const encoded = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
/** An ID token's shape, unsigned: only its claims are read. */
const token = (claims: unknown) => `${encoded({ alg: 'RS256' })}.${encoded(claims)}.signature`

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
    const row = read('./ProviderButtons.tsx')
    assert.match(
      row,
      /p === 'google' && googleClientId \?\s*\(?\s*<GoogleButton key=\{p\} place="row" fallback=\{tile\(p\)\}/,
    )
    assert.match(row, /await signInWithGoogleToken\(token, nonce\)\s*return 'done'/)
    const button = read('./GoogleButton.tsx')
    assert.match(button, /if \(shown === 'failed'\) return props\.fallback/)
    assert.match(button, /nonce: pair\.hashed/)
    assert.match(button, /onToken\.current\(credential, pair\.raw\)/)
  })

  it('admits only a current Google callback and allows an accepted retry in the same slot', () => {
    const button = read('./GoogleButton.tsx')
    assert.match(button, /const stillCurrent = \(\) => !gone && slot\.current === place/)
    assert.match(
      button,
      /callback: \(\{ credential \}\) => \{\s*if \(!stillCurrent\(\) \|\| inFlight\.current\) return\s*inFlight\.current = true/,
    )
    assert.match(button, /if \(slot\.current !== place\) return\s*inFlight\.current = false\s*setBusy\(false\)/)
    assert.match(button, /return \(\) => \{\s*gone = true\s*\}/)
  })

  it('stands in a sheet as tall as the sheet’s pills: medium, large for a finger', () => {
    assert.equal(buttonOptions(false, 320).size, 'large')
    assert.equal(buttonOptions(true, 320, 'medium').size, 'medium')
    assert.equal(buttonSize('row', false), 'large')
    assert.equal(buttonSize('sheet', false), 'medium')
    assert.equal(buttonSize('sheet', true), 'large')
    assert.match(read('./GoogleButton.tsx'), /buttonSize\(where, matchMedia\(COARSE_POINTER\)\.matches\)/)
    assert.match(read('./theme.css'), /@media \(pointer: coarse\) \{\s*\.pill,\s*\.round \{\s*min-height: 40px;/)
  })

  it('keeps Google’s personal button free of a white backdrop in the room', () => {
    assert.match(read('./theme.css'), /\.google-own iframe \{\s*color-scheme: light;\s*\}/)
  })

  it('dresses the row’s other tiles in Google’s fill, edge and corners beside Google’s button', () => {
    const css = read('./theme.css')
    const shown = String.raw`\.providers:has\(> \.google-own\[data-shown='shown'\]\)`
    assert.match(css, new RegExp(`${shown} \\{\\s*--google-fill: #202124;\\s*--google-ink: #e8eaed;`))
    assert.match(
      css,
      new RegExp(
        `\\[data-theme='light'\\] ${shown} \\{\\s*--google-fill: #ffffff;\\s*--google-ink: #3c4043;\\s*--google-edge: #dadce0;`,
      ),
    )
    assert.match(
      css,
      new RegExp(
        `${shown} \\.provider \\{\\s*border-radius: var\\(--r-1\\);\\s*border-color: var\\(--google-edge\\);\\s*background: var\\(--google-fill\\);`,
      ),
    )
  })

  it('reads the Google account a token names, and nothing from anything else', () => {
    assert.equal(tokenSubject(token({ sub: '1098', email: 'ana@example.test', name: 'Ána ✓' })), '1098')
    assert.equal(tokenSubject(token({ email: 'ana@example.test' })), null)
    assert.equal(tokenSubject(token({ sub: 1098 })), null)
    assert.equal(tokenSubject(token({ sub: '' })), null)
    assert.equal(tokenSubject('not-a-token'), null)
    assert.equal(tokenSubject('a.%%%.b'), null)
  })

  it('finds the Google account a person signed in with', () => {
    const github = { provider: 'github', id: '77' }
    assert.equal(googleAccountOf([github, { provider: 'google', id: '1098', identity_data: { sub: '1098' } }]), '1098')
    assert.equal(googleAccountOf([{ provider: 'google', id: '1098' }]), '1098')
    assert.equal(googleAccountOf([github]), null)
    assert.equal(googleAccountOf(undefined), null)
  })

  it('checks Google’s token in the Unlock sheet on the checks’ own client, refusing another account before it', () => {
    const reauth = read('./reauth.ts')
    const body = reauth.slice(reauth.indexOf('export function unlockWithGoogle'))
    assert.match(
      body,
      /if \(google && account !== google\) return [^\n]*'other_account'[\s\S]*check\('google', me, \(auth\) => auth\.signInWithIdToken\(\{ provider: 'google', token, nonce \}\)\)/,
    )
    assert.match(reauth, /google: googleAccountOf\(data\.user\.identities\)/)
    const sheet = read('../features/personal/PlaceDialogs.tsx')
    assert.match(sheet, /<GoogleButton key=\{p\} place="sheet" hint=\{ways\.email\} fallback=\{fallback\(p\)\}/)
    // In a call its fallback, which leaves the page, is the note instead (google-in-call.md).
    assert.match(sheet, /inCall \? <p className="muted">\{UNLOCK\.inCall\(PROVIDER_NAME\[p\]\)\}<\/p> : pill\(p\)/)
    assert.match(sheet, /unlockWithGoogle\(me, ways\.google, token, nonce\)/)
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

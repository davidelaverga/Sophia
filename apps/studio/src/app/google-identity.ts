// Google's own «Sign in with Google» button (docs/plans/google-identity-button.md): Google Identity Services draws
// it and hands back Google's ID token, which Supabase Auth exchanges for a session, so no page leaves for Supabase and
// Google's screen names the Studio's own address. What can be decided without a page is here.

/** Where Google Identity Services is served from. */
export const GIS_SCRIPT = 'https://accounts.google.com/gsi/client'

/** What Google hands back once the person chose an account. */
export type GoogleCredential = { credential: string }

declare global {
  interface Window {
    /** Google Identity Services, once its script has run. */
    google?: { accounts?: { id?: GoogleId } }
  }
}

/** The part of `google.accounts.id` the Studio uses. */
export interface GoogleId {
  initialize: (config: {
    client_id: string
    callback: (response: GoogleCredential) => void
    nonce: string
    auto_select: boolean
    /** The address Google offers first in its account chooser. */
    login_hint?: string
  }) => void
  renderButton: (parent: HTMLElement, options: ButtonOptions) => void
}

/** The sign-in row's tiles are 40 px (Google's large button); a sheet's pills are 32 (its medium one). */
export type ButtonSize = 'large' | 'medium'

/** Where pills grow to 40 px for a finger (theme.css), as the sign-in row's tiles are. */
export const COARSE_POINTER = '(pointer: coarse)'

/** Google's button as tall as what stands beside it: the row's tiles, or a sheet's pills (40 px for a finger). */
export const buttonSize = (place: 'row' | 'sheet', coarse: boolean): ButtonSize =>
  place === 'row' || coarse ? 'large' : 'medium'

export type ButtonOptions = {
  type: 'standard'
  theme: 'filled_black' | 'outline'
  shape: 'rectangular'
  size: ButtonSize
  text: 'continue_with'
  logo_alignment: 'center'
  width: number
  locale: 'en'
}

/** A Google OAuth web client id, or null: anything else leaves the Studio's own tile in place. */
export function googleClientIdOf(value: string | undefined): string | null {
  const id = value?.trim() ?? ''
  return /^[\w-]+\.apps\.googleusercontent\.com$/.test(id) ? id : null
}

/** Google's widest button (GIS clamps there). */
const WIDEST = 400

/** Google's button in the room (its dark one) or on paper (its outlined one), as wide as asked. */
export function buttonOptions(paper: boolean, width: number, size: ButtonSize = 'large'): ButtonOptions {
  return {
    type: 'standard',
    theme: paper ? 'outline' : 'filled_black',
    shape: 'rectangular',
    size,
    text: 'continue_with',
    logo_alignment: 'center',
    width: Math.max(0, Math.min(WIDEST, Math.floor(width))),
    locale: 'en',
  }
}

/** One tile's share of the provider row: its width less the gaps, split evenly. */
export const shareOf = (row: number, gap: number, tiles: number): number =>
  tiles > 0 ? (row - gap * (tiles - 1)) / tiles : row

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')

/**
 * A fresh nonce for one button: Google is given its SHA-256 (hex) and puts it in the ID token; Supabase is given the raw
 * value and checks the token's against its hash, so a token taken from elsewhere can't sign in here.
 */
export async function nonce(): Promise<{ raw: string; hashed: string }> {
  const raw = hex(crypto.getRandomValues(new Uint8Array(32)).buffer)
  const hashed = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)))
  return { raw, hashed }
}

/**
 * The Google account an ID token names (its `sub`), read without checking the token: only to refuse another account
 * before its token is sent anywhere. Whether it opens anything is the Auth service's answer, never this.
 */
export function tokenSubject(token: string): string | null {
  const payload = token.split('.')[1]
  if (!payload) return null
  try {
    const json = atob(
      payload
        .replaceAll('-', '+')
        .replaceAll('_', '/')
        .padEnd(Math.ceil(payload.length / 4) * 4, '='),
    )
    const claims: unknown = JSON.parse(json)
    if (typeof claims !== 'object' || claims === null || !('sub' in claims)) return null
    return typeof claims.sub === 'string' && claims.sub ? claims.sub : null
  } catch {
    return null
  }
}

/** The Google account a person signed in with (their Google identity's `sub`), or null when they have none. */
export function googleAccountOf(
  identities: readonly { provider: string; id: string; identity_data?: Record<string, unknown> }[] | undefined,
): string | null {
  const google = identities?.find((identity) => identity.provider === 'google')
  if (!google) return null
  const sub = google.identity_data?.['sub']
  return typeof sub === 'string' && sub ? sub : google.id || null
}

// Who is using the Studio. Supabase Auth when configured (magic link, PKCE, auto-refreshed access
// token); otherwise the dev-only identities written by scripts/dev-stack.ts.
import { createClient, type AuthError, type Session, type SupabaseClient } from '@supabase/supabase-js'
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { renewTokensWith } from '../api/renew.ts'
import { READ_TIMEOUT_MS } from '../api/timeouts.ts'
import {
  LINK_FAILED,
  LINK_UNCHECKED,
  linkDecision,
  offerStands,
  OTHER_ACCOUNT_NOTICE,
  OTHER_BROWSER_NOTICE,
  readAuthCallback,
  tokenSubject,
  UNLOCK_OTHER_ACCOUNT_NOTICE,
  withoutAuthParams,
} from './auth-callback.ts'
import { refusals } from './auth-fetch.ts'
import { sendFailure } from './auth-words.ts'
import { settleWithin } from './deadline.ts'
import { devIdentities, loadIdentity, saveIdentity, type Identity } from './dev-identity.ts'
import { endedAtLoad, endedWhileIn, type Ending } from './ended-notice.ts'
import { accountSessionKept } from './kept-session.ts'
import { linkAcceptance, type LinkAcceptance } from './link-accept.ts'
import { passkeysWorkOn } from './passkey-domain.ts'
import { profileFromMetadata, providerOf } from './profile.ts'
import { forgetPendingUnlock, pendingUnlock, refuseOtherAccount } from './provider-leave.ts'
import { googleClientIdOf } from './google-identity.ts'
import { endSession, signedOutAfter, type Ended } from './sign-out.ts'
import { keepReturnAnchor, returnAnchorAfter } from './return-anchor.ts'
import { tokenRenewal } from './token-renewal.ts'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

// Read before the client starts: its own PKCE exchange rewrites the address when it succeeds.
const callback = readAuthCallback(window.location.href)
// Read before the client starts too: as it starts, it removes a kept session the Auth service no longer knows.
const keptAtLoad = accountSessionKept()

/** The Supabase project the Studio signs in with, when one is configured (the key is the publishable one). */
export const authProject = url && key ? { url, key } : null

export const supabase: SupabaseClient | null = authProject
  ? createClient(authProject.url, authProject.key, {
      auth: {
        flowType: 'pkce',
        // The client only exchanges ?code= itself; invitation tokens in the fragment are handled below.
        detectSessionInUrl: () => false,
        persistSession: true,
        autoRefreshToken: true,
      },
      global: { fetch: refusals.fetch },
    })
  : null

// A token the API refuses (a laptop that woke past its hour) is renewed here once, and the request goes again.
if (supabase) renewTokensWith(tokenRenewal(supabase.auth))

export type AuthMode = 'supabase' | 'dev' | 'none'
export const authMode: AuthMode = supabase ? 'supabase' : devIdentities.length > 0 ? 'dev' : 'none'

/** `notice`: why the last sign-in link did not do what it offered, when it did not. */
type SignedIn = { status: 'signed_in'; identity: Identity; notice?: string }
/** `ended`: how this tab was signed out when it did not sign out itself (signed-out-elsewhere.md). */
type SignedOut = { status: 'signed_out'; notice?: string; ended?: Ending }
/**
 * A link carried a session and nobody is signed in: the person says whether `account` is theirs first. `slow`: they
 * said so, and signing in outlasted the wait; it goes on, and they can start over.
 */
type LinkOffer = { status: 'link_offer'; account: string; slow?: boolean }
export type AuthState = { status: 'loading' } | SignedOut | SignedIn | LinkOffer

type LinkTokens = { accessToken: string; refreshToken: string }

/** A link's session, kept in memory (never in storage) while the person decides whether it is theirs. */
let offered: LinkAcceptance | null = null

/** This tab's own Sign out is under way (useAuth's `leave`): a sign-out the listener hears meanwhile is its own. */
let signingOutHere = false

/** Signing in with a link's session through the Auth client: true once signed in (link-accept.ts). */
const signInWith = (client: SupabaseClient, link: LinkTokens) => async () =>
  !(await client.auth.setSession({ access_token: link.accessToken, refresh_token: link.refreshToken })).error

/** An anonymous session is a guest's (a knock at a room's door), never an account: its role says so. */
const fromSession = (s: Session | null): SignedIn | SignedOut =>
  s
    ? {
        status: 'signed_in',
        identity: {
          name: s.user.email ?? s.user.id,
          role: s.user.is_anonymous ? 'guest' : '',
          token: s.access_token,
          ...profileFromMetadata(s.user.user_metadata, s.user.email),
          provider: providerOf(s.user.app_metadata),
        },
      }
    : { status: 'signed_out' }

/** An account is in: not a guest's session, nor the page still finding out who is, nor a link's offer. */
const accountIn = (state: AuthState) => state.status === 'signed_in' && state.identity.role !== 'guest'

/** As a word came: whether this tab's Sign out was under way, and the refusal of its refresh just before, if any. */
type Heard = { own: boolean; refused: string | null }

/**
 * The state a change the listener heard leaves (`next`, over `now`): signed out by a cause this tab did not start,
 * another tab or a refresh the Auth service refused, it says which (signed-out-elsewhere.md).
 */
function afterHeard(now: AuthState, next: SignedIn | SignedOut, heard: Heard): AuthState {
  if (next.status === 'signed_in') return next
  const ended = endedWhileIn(accountIn(now), heard.own, heard.refused)
  return ended ? { ...next, ended } : next
}

/**
 * The state a page load leaves, a redirect's or none: its notice when it has one; else, signed out where a session this
 * device kept for an account is gone once the client checked it, that it ended while the page was closed.
 */
function settled(session: Session | null, notice: string | null): AuthState {
  const state = fromSession(session)
  if (notice) return { ...state, notice }
  const ended = endedAtLoad({ before: keptAtLoad, after: accountSessionKept() }, session !== null)
  return ended ? { status: 'signed_out', ended } : state
}

/**
 * A link that carries a session (an invitation or a magic link sent from the Auth dashboard) is never used without
 * a word (`linkDecision`). Another account signed in here stays, with a notice. With nobody signed in, the Auth
 * service says whose the token is (a forged one fails there) and the person is asked first, by that address: a
 * name the link's author wrote into the token never reaches the page. Resolves to the offer, or to a notice.
 */
async function linkOutcome(
  client: SupabaseClient,
  link: LinkTokens,
): Promise<{ offer: string } | { notice: string | null }> {
  const { data } = await client.auth.getSession()
  const here = data.session && !data.session.user.is_anonymous ? data.session.user.id : null
  const decision = linkDecision(here, tokenSubject(link.accessToken))
  if (decision === 'refuse') return { notice: OTHER_ACCOUNT_NOTICE }
  if (decision === 'keep') return { notice: null }
  const { data: owner, error } = await client.auth.getUser(link.accessToken)
  if (error || !owner.user.email) return { notice: LINK_FAILED }
  return { offer: owner.user.email }
}

/**
 * The address once a callback is handled: its own parameters gone, and back from a magic link or a provider, the link's
 * place in its view (return-anchor.ts), signed in or ready for another try.
 */
function addressAfter(kind: typeof callback.kind, signedIn: boolean): string {
  return withoutAuthParams(window.location.href) + returnAnchorAfter(kind, signedIn)
}

/**
 * The session after an Auth redirect, with a notice when the redirect did not sign in: an expired link, a link for
 * another account than the one signed in here, or a magic link opened in a browser other than the one that asked.
 */
async function sessionAfterRedirect(client: SupabaseClient): Promise<AuthState> {
  let notice: string | null = callback.kind === 'error' ? callback.message : null
  if (callback.kind === 'tokens') {
    // The tokens leave the address bar before anything is asked: what they carry is a live session.
    window.history.replaceState(null, '', withoutAuthParams(window.location.href))
    // Whose they are is asked with an end, so a silent Auth service leaves a sign-in screen, not a loading one.
    const outcome = await settleWithin(linkOutcome(client, callback), READ_TIMEOUT_MS, { notice: LINK_UNCHECKED })
    if ('offer' in outcome) {
      offered = linkAcceptance(signInWith(client, callback), READ_TIMEOUT_MS)
      return { status: 'link_offer', account: outcome.offer }
    }
    notice = outcome.notice
  }
  const { data } = await client.auth.getSession() // waits for the client's own ?code= exchange
  if (callback.kind === 'code' && !data.session) notice = OTHER_BROWSER_NOTICE
  if (callback.kind !== 'none')
    window.history.replaceState(null, '', addressAfter(callback.kind, data.session !== null))
  // Back from a provider an unlock left for, as another account: nobody is signed in, and nothing of it opens.
  if (await refuseOtherAccount(client.auth, data.session?.user.id ?? null)) {
    return { status: 'signed_out', notice: UNLOCK_OTHER_ACCOUNT_NOTICE }
  }
  return settled(data.session, notice)
}

/** Current session now and on every change (including TOKEN_REFRESHED). Returns the unsubscribe. */
function subscribeToSession(client: SupabaseClient, onState: Dispatch<SetStateAction<AuthState>>): () => void {
  let alive = true
  // Back from a provider an unlock left for, nothing the client says is adopted before the redirect's state: the
  // account it signed in may be another, which never opens (its SIGNED_IN comes on its own, a moment later).
  let returning = pendingUnlock() !== null
  void sessionAfterRedirect(client).then((state) => {
    returning = false
    if (alive) onState(state)
  })
  // The first state is the redirect's (above), which may be a link's offer: the initial event must not replace it,
  // and neither may a guest's session or none (offerStands). An account that signs in ends the offer.
  const { data } = client.auth.onAuthStateChange((event, session) => {
    // A refusal belongs to the next word alone, whatever it is: a refresh that went through makes it old.
    const refused = refusals.take()
    if (event === 'INITIAL_SESSION' || returning || offerStands(offered !== null, session)) return
    if (session && !session.user.is_anonymous) offered = null
    // Whose sign-out it is, read as the word comes, not when React applies the change.
    const own = signingOutHere
    onState((now) => afterHeard(now, fromSession(session), { own, refused }))
  })
  return () => {
    alive = false
    data.subscription.unsubscribe()
  }
}

interface Auth {
  state: AuthState
  chooseDev: (i: Identity | null) => void
  /** This device's session ends; the account stays signed in elsewhere (sign-out-scope.md). */
  signOut: () => Promise<void>
  /** Every device the account is signed in on is signed out, this one too. */
  signOutEverywhere: () => Promise<void>
  /** The person said the offered account is theirs: sign in with the link's session. */
  acceptLink: () => Promise<void>
  /** Not theirs: the link's session is dropped, and nothing was signed in. */
  declineLink: () => void
}

/**
 * Sign in with the session a link offered, once the person said the account is theirs. An Auth service that doesn't
 * answer in time leaves the offer saying so, with a way to start over, while the attempt goes on (link-accept.ts). Its
 * result still reaches the press: signed in, the auth listener says so; refused, `later` gets it.
 */
async function acceptOffered(account: string, later: (state: AuthState) => void): Promise<AuthState | null> {
  const offer = offered
  if (!offer) return { status: 'signed_out' }
  const outcome = await offer.accept()
  if (outcome === 'late') {
    void offer.outcome().then((result) => {
      if (offered !== offer || result === 'in') return // started over, declined, or in: said elsewhere
      offered = null
      later({ status: 'signed_out', notice: LINK_FAILED })
    })
    return { status: 'link_offer', account, slow: true }
  }
  offered = null
  return outcome === 'in' ? null : { status: 'signed_out', notice: LINK_FAILED } // in: the auth listener says so
}

export function useAuth(): Auth {
  const [state, setState] = useState<AuthState>(() => {
    if (authMode === 'supabase') return { status: 'loading' }
    const dev = loadIdentity()
    return dev ? { status: 'signed_in', identity: dev } : { status: 'signed_out' }
  })

  useEffect(() => (supabase ? subscribeToSession(supabase, setState) : undefined), [])

  // Signing out: this device's session, or every device's when asked (sign-out-scope.md); the sign-in says so when
  // only this device's could end (Codex P1 on #410). The sign-out the listener hears meanwhile is this tab's own, which
  // the sign-in never calls a sign-out from elsewhere.
  const leave = async (everywhere: boolean) => {
    let ended: Ended = 'ended'
    signingOutHere = true
    try {
      if (supabase) ended = await endSession(supabase.auth, everywhere)
      else saveIdentity(null)
    } finally {
      signingOutHere = false
    }
    setState(signedOutAfter(ended))
  }

  return {
    state,
    chooseDev: (i) => {
      saveIdentity(i)
      setState(i ? { status: 'signed_in', identity: i } : { status: 'signed_out' })
    },
    signOut: () => leave(false),
    signOutEverywhere: () => leave(true),
    acceptLink: async () => {
      if (state.status !== 'link_offer') return
      const { account } = state
      // Only over the same offer: an account signed in meanwhile (another tab) stays.
      const over = (next: AuthState) =>
        setState((now) => (now.status === 'link_offer' && now.account === account ? next : now))
      const next = await acceptOffered(account, over)
      if (next) over(next)
    },
    declineLink: () => {
      offered = null
      setState({ status: 'signed_out' })
    },
  }
}

/** What stopped a sign-in email, in words a person can act on (auth-words.ts). */
const sendError = (error: AuthError, email: string) => new Error(sendFailure(error, email))

/** Magic link to the current page; locally the email lands in Mailpit. A new email gets an account. */
export async function sendMagicLink(email: string): Promise<void> {
  if (!supabase) throw new Error('Supabase Auth is not configured')
  keepReturnAnchor() // the link comes back to this path only: its place in the view waits here (return-anchor.ts)
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: `${window.location.origin}${window.location.pathname}`,
      shouldCreateUser: true,
    },
  })
  if (error) throw sendError(error, email)
}

/** Supabase provider ids ("azure" is Microsoft), in the order the sign-in row shows them. */
export type OAuthProvider = 'google' | 'github' | 'azure'
/** How a provider is named on screen. */
export const PROVIDER_NAME: Record<OAuthProvider, string> = { google: 'Google', github: 'GitHub', azure: 'Microsoft' }
const KNOWN_PROVIDERS: readonly OAuthProvider[] = ['google', 'github', 'azure']

/**
 * The account providers this build offers (VITE_AUTH_PROVIDERS="google,github,azure"). A provider appears only
 * once it is enabled in Supabase Auth, so no button leads to "provider is not enabled".
 */
const OFFERED = (import.meta.env.VITE_AUTH_PROVIDERS ?? '').split(',').map((s) => s.trim())
export const oauthProviders: readonly OAuthProvider[] = KNOWN_PROVIDERS.filter((p) => OFFERED.includes(p))

/**
 * Passkeys are bound to one domain, Supabase Auth's Relying Party ID (VITE_PASSKEY_RP_ID="sophia-ei.com"). The
 * same build is served on other hosts too (the vercel.app address), where a passkey can't work, so passkeys are
 * offered only on that domain and its subdomains, and only when "passkey" is in VITE_AUTH_PROVIDERS.
 */
export const passkeysOffered =
  OFFERED.includes('passkey') && passkeysWorkOn(window.location.hostname, import.meta.env.VITE_PASSKEY_RP_ID)

/** The browser closed the passkey prompt: the person cancelled or timed out, which needs no message. */
const cancelled = (error: Error) => error.name === 'NotAllowedError' || error.name === 'AbortError'

export type PasskeyOutcome = 'signed_in' | 'dismissed' | 'expired'

/**
 * Sign in with a passkey saved for this site: the browser's picker, or its autofill list when `autofill` is set
 * (the email field carries autocomplete="username webauthn"). `signal` closes either. An autofill offer can outlive
 * its challenge (5 minutes): "expired" then asks the caller to offer again.
 */
export async function signInWithPasskey(ask: { signal: AbortSignal; autofill?: boolean }): Promise<PasskeyOutcome> {
  if (!supabase) throw new Error('Supabase Auth is not configured')
  const { error } = await supabase.auth.signInWithPasskey({
    options: { signal: ask.signal, ...(ask.autofill ? { mediation: 'conditional' as const } : {}) },
  })
  if (!error) return 'signed_in'
  if (cancelled(error) || ask.signal.aborted) return 'dismissed'
  if ('code' in error && error.code === 'webauthn_challenge_expired') return 'expired'
  throw new Error('That passkey didn’t work here. Sign in another way, then add a passkey from your account.')
}

/** Whether this browser can offer passkeys in the email field's autofill list. */
export async function passkeyAutofillAvailable(): Promise<boolean> {
  if (!passkeysOffered || typeof PublicKeyCredential === 'undefined') return false
  // Older browsers have passkeys but not this probe.
  if (!('isConditionalMediationAvailable' in PublicKeyCredential)) return false
  return PublicKeyCredential.isConditionalMediationAvailable()
}

export type SavedPasskey = { id: string; name: string; createdAt: string; lastUsedAt: string | null }

function auth(): SupabaseClient['auth'] {
  if (!supabase) throw new Error('Supabase Auth is not configured')
  return supabase.auth
}

/** The passkeys on the signed-in account, newest first. */
export async function listPasskeys(): Promise<SavedPasskey[]> {
  const { data, error } = await auth().passkey.list()
  if (error) throw error
  return data
    .map((p) => ({
      id: p.id,
      name: p.friendly_name ?? 'Passkey',
      createdAt: p.created_at,
      lastUsedAt: p.last_used_at ?? null,
    }))
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/** Save a passkey for this account on this device (or a phone, a security key). False when dismissed. */
export async function addPasskey(): Promise<boolean> {
  const { error } = await auth().registerPasskey()
  if (!error) return true
  if (cancelled(error)) return false
  throw error
}

export async function removePasskey(id: string): Promise<void> {
  const { error } = await auth().passkey.delete({ passkeyId: id })
  if (error) throw error
}

/**
 * Google's own button signs in on the page (VITE_GOOGLE_CLIENT_ID, google-identity-button.md): Google's screen then names
 * the Studio's address, not the Auth service's. Only where Google is offered and the client id is one.
 */
export const googleClientId = oauthProviders.includes('google')
  ? googleClientIdOf(import.meta.env.VITE_GOOGLE_CLIENT_ID)
  : null

/**
 * Google's button handed back its ID token: the Auth service checks it (Google's signature, this client, the nonce's
 * hash) and signs in, and the auth listener says so. `nonce` is the raw value whose SHA-256 Google was given.
 */
export async function signInWithGoogleToken(token: string, nonce: string): Promise<void> {
  if (!supabase) throw new Error('Supabase Auth is not configured')
  forgetPendingUnlock() // a sign-in of the person's own, as for the redirect
  const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token, nonce })
  if (error) throw error
}

/** Leaves for the provider and comes back here with ?code=, which the client exchanges (PKCE). */
export async function signInWithProvider(provider: OAuthProvider): Promise<void> {
  if (!supabase) throw new Error('Supabase Auth is not configured')
  forgetPendingUnlock() // a sign-in of the person's own: no unlock's check refuses the account it brings back
  keepReturnAnchor() // the provider comes back to this path only: its place in the view waits here
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: `${window.location.origin}${window.location.pathname}`,
      // Microsoft sends no email unless asked; Supabase needs it to create the account.
      ...(provider === 'azure' ? { scopes: 'email' } : {}),
    },
  })
  if (error) throw error
}

/**
 * A token to knock with: the signed-in person's own, else a guest's. A guest is a Supabase anonymous sign-in
 * (the project must allow anonymous sign-ins) or, locally, the dev guest. The API lets a guest only knock,
 * wait and join the call they were admitted to.
 */
export async function guestAccessToken(current: Identity | null): Promise<string> {
  if (current) return current.token
  if (authMode === 'dev') {
    const guest = devIdentities.find((i) => i.role === 'guest')
    if (!guest) throw new Error('No dev guest identity: restart the dev stack')
    return guest.token
  }
  if (!supabase) throw new Error('Sign-in is not configured')
  const { data, error } = await supabase.auth.signInAnonymously()
  if (error) throw new Error('Guest access is not turned on for this Sophia yet')
  if (!data.session) throw new Error('Could not start a guest session')
  return data.session.access_token
}

/** The session's token now: Supabase refreshes it in the background, so a long wait never ends on an expired one. */
export async function currentToken(fallback: string): Promise<string> {
  if (!supabase) return fallback
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? fallback
}

/** A guest leaving the call leaves no session behind on a shared device. */
export async function endGuestSession(): Promise<void> {
  if (supabase) await supabase.auth.signOut()
}

/** An invited member may not have an account yet: this sign-in may create it. They type the emailed code. */
export async function sendInvitedSignIn(email: string): Promise<void> {
  if (!supabase) throw new Error('Supabase Auth is not configured')
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${window.location.origin}/join`, shouldCreateUser: true },
  })
  if (error) throw sendError(error, email)
}

/** The code in the sign-in email: works on any device, unlike the link, which needs this browser. */
export async function verifyEmailCode(email: string, code: string): Promise<void> {
  if (!supabase) throw new Error('Supabase Auth is not configured')
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' })
  if (error) throw new Error('That code didn’t work, or it has expired. Check it, or ask for a new email.')
}

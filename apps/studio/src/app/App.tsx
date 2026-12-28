// First: the ear for a new version, before the eager imports below can ask for a part that is gone (new-version.md).
import { newVersion } from './new-version-early.ts'
import { QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useState } from 'react'
import type { ComponentProps, ComponentType, ReactNode } from 'react'
import { draftsOnlyOf, forgetDrafts } from '../features/personal/draft.ts'
import { cacheFor, cacheOf } from './account-cache.ts'
import { accountOf } from './auth-callback.ts'
import { watchRevisionAccess } from './revision-retention.ts'
import { forgetKept } from '../features/conversations/talk-store.ts'
import { forgetHeld, heldOnlyOf, putTabDraftsBack, tabDraftsOnlyOf, takeTabDrafts } from './held-in-tab.ts'
import { forgetProposals, proposalsKeptFor, proposalsOnlyOf } from '../features/work/planning/review-proposal.ts'
import { setSignedIn } from './signed-in.ts'
import { authMode, useAuth, type AuthState } from './auth.ts'
import type { Identity } from './dev-identity.ts'
import { endedNotice } from './ended-notice.ts'
import { forgetRecent, recentFor } from './palette-recent.ts'
import { forgetPendingUnlock } from './provider-leave.ts'
import { opensJoinPage, type BuildReviewAddress } from './route.ts'
import { legalDoc } from './legal.ts'
import { forgetViewerDrafts } from '../features/studio/viewer-state.ts'
import { LegalPage, Plain } from './Legal.tsx'
import { signOutForgetting } from './sign-out.ts'
import { Centered, HomeLink, LinkOffer, Quiet, SignIn } from './SignIn.tsx'
import { useOpening } from './useOpening.ts'
import { useProjectRoute } from './useProjectRoute.ts'
import { LoadFailed } from './LoadFailed.tsx'
import { NewVersion } from './NewVersion.tsx'
import { NEXT } from './next.ts'
import { ownedBy, wordsOnlyOf } from './own-things.ts'
import { loadSignedIn, warmSignedIn } from './signed-in-load.ts'
import { leaveFirstGround, Stands, WAY, type CenteredProps, type PaperProps, type WayInProps } from './way.ts'

// Invitation links are a separate door: their page loads only when someone opens one.
const JoinFlow = lazy(() => import('../features/access/JoinFlow.tsx').then((m) => ({ default: m.JoinFlow })))
// Build review checks its pilot scope on its own signed-in route.
const ScopedBuildReview =
  import.meta.env.VITE_SOPHIA_MANAGED_EXPLORE === '1'
    ? lazy(() => import('../features/explore/ScopedBuildReview.tsx').then((m) => ({ default: m.ScopedBuildReview })))
    : null
// The Violet pilot's look for the pages before and beside the signed-in app (sign-in, an invitation, the terms, a load
// that failed): with the pilot on, a person came in through a dark door to a light Home. Its own small chunk, asked for
// only where the build makes the pilot available and this browser keeps it on (app/next.ts); it draws nothing. A look
// that cannot be fetched is no look.
const PilotLook =
  import.meta.env.VITE_SOPHIA_NEXT === '1'
    ? lazy(() => import('../next/room-look/RoomLook.tsx').catch(() => ({ default: () => null })))
    : null
// The pilot's way in (docs/plans/one-moment.md): the sign-in, what loads and Home as one moment, over whatever opens under it.
// One that can't be fetched is none: today's own screens are here for that.
const NoWay = ({ onNone }: WayInProps) => {
  useEffect(onNone, [onNone])
  return null
}
const WayIn =
  import.meta.env.VITE_SOPHIA_NEXT === '1'
    ? lazy<ComponentType<WayInProps>>(() => import('../next/way-in/WayIn.tsx').catch(() => ({ default: NoWay })))
    : null
// And what every page beside it stands on (docs/plans/old-look.md): an invitation, a door that is closed, a load that failed; and the terms, a paper
// to read. One that can't be fetched is today's page.
const Standing =
  import.meta.env.VITE_SOPHIA_NEXT === '1'
    ? lazy<ComponentType<CenteredProps>>(() => import('../next/way-in/Standing.tsx').catch(() => ({ default: Quiet })))
    : null
const LegalPaper =
  import.meta.env.VITE_SOPHIA_NEXT === '1'
    ? lazy<ComponentType<PaperProps>>(() => import('../next/way-in/Paper.tsx').catch(() => ({ default: Plain })))
    : null
/** Where the pilot is on and has its way in, and not on a build that only could. */
const BESIDE = NEXT && WAY
// The signed-in Studio is its own chunk (docs/plans/signed-in-later.md): a sign-in page never downloads it.
const Studio = lazy(() => loadSignedIn().then((m) => ({ default: m.Studio })))

/** Whose draft the device keeps: the account signed in's; nobody's once signed out; not decided while loading. */
function draftsKeptFor(state: AuthState): string | null | undefined {
  if (state.status === 'signed_in') return accountOf(state.identity)
  return state.status === 'signed_out' ? null : undefined
}

/**
 * The device keeps only the draft of the account signed in: once the app knows who that is, anyone else's goes, and
 * all go once it knows nobody is (signed out here or in another tab, a session that ended, also while the page was
 * closed, a provider's return refused). While it is still finding out, nothing goes. Once nobody is in and the
 * clearing has run, returns whether unsent words went (signed-out-elsewhere.md); undefined until then.
 */
function useDraftsOnlyOfWhoIsIn(state: AuthState): boolean | undefined {
  const who = draftsKeptFor(state)
  const [went, setWent] = useState<{ who: string | null | undefined; words: boolean }>({ who: undefined, words: false })
  useEffect(() => {
    if (who === undefined) return
    const drafts = draftsOnlyOf(who)
    // Signed out, here or in another tab: the views' unsent words go too (Codex P1 on #366).
    const views = who === null && forgetViewerDrafts()
    // And what the pilot keeps of a meeting that was, or of a design (own-things.ts).
    wordsOnlyOf(who)
    // The tab's composers' words, anyone else's (drafts-survive-reload.md).
    const tab = tabDraftsOnlyOf(who)
    // Run again for the same person (React's strict check), it finds nothing left: what went the first time still went.
    setWent((was) => ({ who, words: (was.who === who && was.words) || drafts || views || tab }))
  }, [who])
  return who === null && went.who === null ? went.words : undefined
}

/**
 * The device keeps only the unanswered review proposals of the viewer signed in (review-proposal.ts): once the app knows
 * who that is, anyone else's go, and all go once it knows nobody is; while it is still finding out, as every page load
 * starts, none go. Decided as who is in changes, never in an effect's cleanup, which also runs as a load signs in.
 */
/**
 * «Recent» is one person's: kept with whose it is, it is forgotten whenever another account is signed in, however the
 * last one left (this tab, another tab, a session that expired while the Studio was closed; Codex on #283).
 */
function useRecentOnlyOf(signedInAs: string | null) {
  useEffect(() => {
    if (signedInAs !== null) recentFor(signedInAs)
  }, [signedInAs])
}

function useProposalsOnlyOfWhoIsIn(state: AuthState) {
  const who = proposalsKeptFor(state)
  useEffect(() => proposalsOnlyOf(who), [who])
}

/**
 * The tab keeps only the held writes (sent with no reply, held-in-tab.ts) of the account signed in, as it keeps its
 * proposals: anyone else's go once the app knows who is in, all once it knows nobody is, none while it finds out.
 */
function useHeldOnlyOfWhoIsIn(state: AuthState) {
  const who = proposalsKeptFor(state)
  useEffect(() => heldOnlyOf(who), [who])
}

/**
 * What a person had under way on this device: a project's conversations (talk-store.ts) and the writes the tab holds
 * with no reply (held-in-tab.ts), unanswered proposals, and the palette's «Recent» (palette-recent.ts).
 */
function forgetUnderWay() {
  forgetKept()
  forgetHeld()
  forgetProposals()
  forgetRecent()
}

/**
 * Cached server state belongs to one account (accountOf: its token's subject, which an email change keeps). Another
 * account, even at the same address (Codex's review of 1581b4f0), has its own cache from its first render
 * (account-cache.ts): set while rendering, as React has state follow a value, so the render that saw the change is not
 * committed and the next is already on the new cache. Nothing is cleared while rendering: the last account's cache goes
 * once it has been replaced, also when another tab signs in or out, and with it what was under way in a project's
 * conversations.
 */
function useAccountCache(signedInAs: string | null) {
  const [cache, setCache] = useState(() => cacheOf(signedInAs))
  const current = cacheFor(cache, signedInAs)
  if (current !== cache) setCache(current)
  const { client } = current
  useEffect(() => {
    const unwatch = watchRevisionAccess(client, signedInAs)
    return () => {
      unwatch()
      client.clear()
      forgetKept()
    }
  }, [client, signedInAs])
  return client
}

/**
 * The signed-in Studio's chunk, fetched ahead (signed-in-load.ts) so it is here by the time the person is in: as the
 * page loads when a session is likely (one kept, a sign-in's return), so it goes with the session's check, never after
 * it; a link offered; or on the sign-in page once they start (a key, a press, caught before any field keeps it); never
 * at rest. On a room's door, for a member, whom the door hands to the Studio (and, as the page loads, for an account's
 * session kept there); never for a guest.
 */
function useSignedInAhead(state: AuthState, door: boolean) {
  const { status } = state
  const member = status === 'signed_in' && state.identity.role !== 'guest'
  useEffect(() => {
    if (door) {
      if (member) warmSignedIn()
      return undefined
    }
    // While who is in is found out, a likely session's chunk is already on its way (signed-in-load.ts, as it loads).
    if (status === 'loading' || status === 'signed_in') return undefined
    if (status === 'link_offer') {
      warmSignedIn()
      return undefined
    }
    const start = () => warmSignedIn()
    window.addEventListener('keydown', start, { once: true, capture: true })
    window.addEventListener('pointerdown', start, { once: true, capture: true })
    return () => {
      window.removeEventListener('keydown', start, { capture: true })
      window.removeEventListener('pointerdown', start, { capture: true })
    }
  }, [status, member, door])
}

/**
 * The pages that are their own: the join page, and the terms and the privacy notice, which anyone reads, signed in or
 * not (terms-privacy.md), and the scoped Build review after sign-in. None prepares the Studio.
 */
function useOwnPage(state: AuthState, buildReview: boolean) {
  const joinPage = opensJoinPage(window.location.pathname, state.status)
  const legal = legalDoc(window.location.pathname)
  const ownPage = joinPage || legal !== null || buildReview
  useSignedInAhead(state, ownPage)
  // The opening hands off once all is ready: the Studio's once it has prepared what the person opens first.
  useOpening(state.status, state.status === 'signed_in' && state.identity.role !== 'guest' && !ownPage)
  return { joinPage, legal }
}

/**
 * Every unsent word this device keeps: Personal's, each project view's (terms-privacy.md), and this tab's composers',
 * these taken into `taken` as they last stood, so a sign-out that fails keeps them again (drafts-survive-reload.md).
 */
const forgetAllDrafts = (taken: Record<string, string>) => () => {
  forgetDrafts()
  forgetViewerDrafts()
  wordsOnlyOf(null)
  Object.assign(taken, takeTabDrafts())
}

/**
 * Signing out leaves nothing personal on this device: the cache, every message being written to Sophia, what was under
 * way in a project's conversations (talk-store.ts) and any review proposal still unanswered. `end` is this device's
 * sign-out or every device's (sign-out-scope.md); what stays here goes either way. One callback each, never a
 * parameter: a Sign out handed straight to a button would read its click as «everywhere».
 */
const leaving =
  (queryClient: ReturnType<typeof useAccountCache>, signedInAs: string | null) =>
  (end: () => Promise<void>) =>
  async (): Promise<boolean> => {
    setSignedIn(null)
    queryClient.clear()
    forgetUnderWay()
    forgetPendingUnlock()
    // A sign-out that fails leaves the person in: their writes are theirs again, and SignedIn says so (false).
    const taken: Record<string, string> = {}
    try {
      await signOutForgetting(end, forgetAllDrafts(taken))
      return true
    } catch {
      putTabDraftsBack(taken)
      setSignedIn(signedInAs)
      return false
    }
  }

/** An invitation's page, which handles its own sign-in (JoinFlow), with the app's reads and its failure guard. */
function JoinPage(props: {
  queryClient: ReturnType<typeof useAccountCache>
  join: Omit<ComponentProps<typeof JoinFlow>, 'onSignOut'>
  onSignOut: () => Promise<boolean>
}) {
  return (
    <QueryClientProvider client={props.queryClient}>
      <LoadFailed>
        <Suspense fallback={<Centered title="Opening the room…" busy />}>
          <JoinFlow {...props.join} onSignOut={props.onSignOut} />
        </Suspense>
      </LoadFailed>
    </QueryClientProvider>
  )
}

function BuildReviewPage({
  queryClient,
  address,
  ...entry
}: {
  queryClient: ReturnType<typeof useAccountCache>
  address: BuildReviewAddress | null
  identity: Identity
  onSignOut: () => Promise<boolean>
}) {
  const unavailable = (
    <Centered title="Build review is unavailable">
      <HomeLink />
    </Centered>
  )
  if (!ScopedBuildReview || !address) return unavailable
  return (
    <QueryClientProvider client={queryClient}>
      <LoadFailed>
        <Suspense fallback={<Centered title="Opening Build review…" busy />}>
          <ScopedBuildReview
            key={JSON.stringify([accountOf(entry.identity), address])}
            address={address}
            unavailable={unavailable}
            {...entry}
          />
        </Suspense>
      </LoadFailed>
    </QueryClientProvider>
  )
}

function StudioPage({
  queryClient,
  wayIn,
  ...studio
}: ComponentProps<typeof Studio> & { queryClient: ReturnType<typeof useAccountCache>; wayIn: boolean }) {
  return (
    <QueryClientProvider client={queryClient}>
      {/* The opening hands off once Studio mounts Home. */}
      <LoadFailed>
        <Suspense fallback={wayIn ? null : <Centered title="Sophia" busy />}>
          <Studio {...studio} />
        </Suspense>
      </LoadFailed>
    </QueryClientProvider>
  )
}

/** Who is in with an account: a guest's session left over from a room's door is none, and the Studio asks them to sign in. */
const accountIn = (state: AuthState): Identity | null =>
  state.status === 'signed_in' && state.identity.role !== 'guest' ? state.identity : null

/** Signed out by a cause this tab did not start: said once, with the unsent words that went (ended-notice.ts). */
const endedOf = (state: AuthState, wordsWent: boolean | undefined) =>
  state.status === 'signed_out' ? state.ended && endedNotice(state.ended, wordsWent) : undefined
const noticeOf = (state: AuthState) =>
  state.status === 'signed_in' || state.status === 'signed_out' ? state.notice : undefined

/** The pages that are their own, and a build with no Auth to ask, keep their own doors. */
function useWay(ownPage: boolean) {
  const [stands, setStands] = useState<'coming' | 'here' | 'none'>('coming')
  const onHere = useCallback(() => setStands('here'), [])
  const onNone = useCallback(() => setStands('none'), [])
  const on = WAY && WayIn !== null && stands !== 'none' && !ownPage && authMode === 'supabase'
  // A page of its own that stands on that same ground takes it away once it is there (next/way-in/Standing.tsx, Paper.tsx).
  const goesOn = ownPage && BESIDE
  useLayoutEffect(() => {
    if (!on && !goesOn) leaveFirstGround()
  }, [on, goesOn])
  return { on, here: stands === 'here', onHere, onNone }
}

interface DoorProps {
  state: AuthState
  ended: string | null | undefined
  onChooseDev: (identity: Identity) => void
  onAccept: () => Promise<void>
  onDecline: () => void
}

/** Before anyone is in: finding out who is, a link's question, or the sign-in. */
function Door({ state, ended, onChooseDev, onAccept, onDecline }: DoorProps) {
  if (state.status === 'loading') return <Centered title="Sophia" busy />
  if (state.status === 'link_offer')
    return <LinkOffer account={state.account} slow={state.slow} {...{ onAccept, onDecline }} />
  return <SignIn onChooseDev={onChooseDev} notice={noticeOf(state)} ended={ended} />
}

/**
 * The pilot's way in, over what it leads to: the same one from before anyone is in until they are there. That opens once this
 * is up, so it is taken from here and never comes before it.
 */
function WayInto(
  props: Omit<DoorProps, 'onChooseDev'> & {
    routing: ReturnType<typeof useProjectRoute>
    way: ReturnType<typeof useWay>
    children?: ReactNode
  },
) {
  const { state, ended, onAccept, onDecline, routing, way, children } = props
  const { projectId, place } = routing.route
  return (
    <>
      {WayIn && (
        <Suspense fallback={null}>
          <WayIn
            {...{ ended, onAccept, onDecline }}
            auth={state}
            home={projectId === null && place === 'home'}
            onHere={way.onHere}
            onNone={way.onNone}
          />
        </Suspense>
      )}
      {way.here && children}
    </>
  )
}

function AppBody() {
  const { state, chooseDev, signOut, signOutEverywhere, acceptLink, declineLink } = useAuth()
  const routing = useProjectRoute()
  const signedInAs = state.status === 'signed_in' ? accountOf(state.identity) : null
  // Before anything of theirs is drawn: what the page has of whoever was in is nobody else's (own-things.ts).
  ownedBy(signedInAs)
  const queryClient = useAccountCache(signedInAs)
  useRecentOnlyOf(signedInAs)
  useProposalsOnlyOfWhoIsIn(state)
  useHeldOnlyOfWhoIsIn(state)
  // Who is in, for writes that outlive their part (signed-in.ts): set as it changes, cleared at once on leaving.
  useEffect(() => setSignedIn(signedInAs), [signedInAs])
  const wordsWent = useDraftsOnlyOfWhoIsIn(state)
  const { buildReview } = routing.route
  const { joinPage, legal } = useOwnPage(state, buildReview !== undefined)
  const way = useWay(legal !== null || joinPage || buildReview !== undefined)

  // Cached server state belongs to one identity; drop it whenever the identity changes.
  const switchIdentity = (identity: Identity | null) => {
    setSignedIn(null)
    queryClient.clear()
    forgetUnderWay()
    chooseDev(identity)
    // The same identity again is no change App's effect would see: it is in, as it was.
    setSignedIn(identity ? accountOf(identity) : null)
  }
  const leave = leaving(queryClient, signedInAs)
  const leaveSession = leave(signOut)
  const leaveEverywhere = leave(signOutEverywhere)

  if (legal) return <LegalPage doc={legal} On={BESIDE && LegalPaper ? LegalPaper : undefined} />
  // An invitation link works before, during and after sign-in: it handles its own. A sign-in link's question
  // ("Continue as …?") still comes first there, so the session it carries is accepted or declined, never lost.
  if (joinPage) {
    const join = { auth: state, onChooseDev: switchIdentity, onOpenProject: routing.open }
    return <JoinPage queryClient={queryClient} join={join} onSignOut={leaveSession} />
  }
  const door = {
    state,
    ended: endedOf(state, wordsWent),
    onChooseDev: switchIdentity,
    onAccept: acceptLink,
    onDecline: declineLink,
  }
  const identity = accountIn(state)
  if (!identity) return way.on ? <WayInto {...door} {...{ routing, way }} /> : <Door {...door} />
  if (buildReview !== undefined)
    return <BuildReviewPage {...{ queryClient, identity }} address={buildReview} onSignOut={leaveSession} />
  const studio = (
    <StudioPage
      {...{ queryClient, routing, identity }}
      wayIn={way.on}
      notice={noticeOf(state)}
      onChooseDev={switchIdentity}
      onSignOut={leaveSession}
      onSignOutEverywhere={leaveEverywhere}
    />
  )
  return way.on ? (
    <WayInto {...door} {...{ routing, way }}>
      {studio}
    </WayInto>
  ) : (
    studio
  )
}

/** The Studio, and over whatever it shows, a new version said (new-version.md). */
export function App() {
  return (
    <>
      {PilotLook && NEXT && (
        <Suspense fallback={null}>
          <PilotLook />
        </Suspense>
      )}
      <Stands value={BESIDE ? Standing : null}>
        <AppBody />
      </Stands>
      <NewVersion signal={newVersion} />
    </>
  )
}

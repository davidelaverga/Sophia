// Google's own button in the provider row (docs/plans/google-identity-button.md). Google draws it and hands back its ID
// token, which signs in here; no page leaves. Until Google's script comes the place is held; if it doesn't, the
// Studio's own tile (`fallback`) is back and leaves for Google as before.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { googleClientId, signInWithGoogleToken } from './auth.ts'
import { endsWithin } from './deadline.ts'
import { buttonOptions, GIS_SCRIPT, nonce, shareOf, type GoogleId } from './google-identity.ts'
import { usePaper } from './theme.ts'

/** How long Google's script may take before the Studio's own tile is back. */
const LOAD_MS = 6000

const loaded = (): GoogleId | undefined => window.google?.accounts?.id

let loading: Promise<GoogleId> | null = null

/** Google Identity Services, added to the page once; a failed load may be tried again by the next button. */
function googleIdentity(): Promise<GoogleId> {
  const ready = loaded()
  if (ready) return Promise.resolve(ready)
  loading ??= new Promise<GoogleId>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = GIS_SCRIPT
    script.async = true
    script.addEventListener('load', () => {
      const id = loaded()
      if (id) resolve(id)
      else reject(new Error('Google Identity Services did not start'))
    })
    script.addEventListener('error', () => {
      script.remove()
      reject(new Error('Google Identity Services did not load'))
    })
    document.head.append(script)
  }).catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}

/** The tile's share of the row it stands in, for Google's button to fill. */
function shareIn(slot: HTMLElement): number {
  const row = slot.parentElement
  if (!row) return slot.clientWidth
  return shareOf(row.clientWidth, Number.parseFloat(getComputedStyle(row).columnGap) || 0, row.children.length)
}

type Shown = 'waiting' | 'shown' | 'failed'

export function GoogleButton(props: { fallback: ReactNode; onError: (message: string | null) => void }) {
  const { onError } = props
  const slot = useRef<HTMLDivElement>(null)
  const paper = usePaper()
  const [shown, setShown] = useState<Shown>('waiting')
  const [busy, setBusy] = useState(false)
  // Each try gets a fresh nonce: after a refusal the button is drawn again.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let gone = false
    const place = slot.current
    const clientId = googleClientId
    if (place && clientId)
      void Promise.all([endsWithin(googleIdentity(), LOAD_MS, 'late'), nonce()]).then(
        ([google, pair]) => {
          if (gone) return
          google.initialize({
            client_id: clientId,
            nonce: pair.hashed,
            auto_select: false,
            callback: ({ credential }) => {
              setBusy(true)
              onError(null)
              // Signed in, the auth listener moves the screen on; refused, the button comes back for another try.
              signInWithGoogleToken(credential, pair.raw).catch((error: unknown) => {
                setBusy(false)
                onError(error instanceof Error ? error.message : 'Couldn’t open Google.')
                setAttempt((n) => n + 1)
              })
            },
          })
          place.replaceChildren()
          google.renderButton(place, buttonOptions(paper, shareIn(place)))
          setShown('shown')
        },
        () => {
          if (!gone) setShown('failed')
        },
      )
    return () => {
      gone = true
    }
  }, [paper, attempt, onError])

  if (shown === 'failed') return props.fallback
  return <div ref={slot} className="google-own" data-shown={shown} aria-busy={busy} />
}

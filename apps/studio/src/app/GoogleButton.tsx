// Google's own button, in the sign-in row (google-identity-button.md) or in a sheet (google-identity-unlock.md).
// Google draws it and hands back its ID token, which `onToken` uses here; no page leaves. Until Google's script comes
// the place is held; if it doesn't, the Studio's own control (`fallback`) is back and leaves for Google as before.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { googleClientId } from './auth.ts'
import { endsWithin } from './deadline.ts'
import {
  buttonOptions,
  buttonSize,
  COARSE_POINTER,
  GIS_SCRIPT,
  nonce,
  shareOf,
  type GoogleId,
} from './google-identity.ts'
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

/**
 * What became of a token: `done` keeps the button waiting (signed in, the screen moves on); `again` draws it again with
 * a fresh nonce, for another try.
 */
export type TokenUsed = 'done' | 'again'

interface GoogleButtonProps {
  /** The sign-in row (Google's large button, the tile's share of the row) or a sheet (as tall as its pills, full width). */
  place: 'row' | 'sheet'
  /** The address Google offers first, where the person is known. */
  hint?: string | null
  fallback: ReactNode
  /** Google's ID token and the raw nonce whose hash Google was given. */
  onToken: (token: string, nonce: string) => Promise<TokenUsed>
}

export function GoogleButton(props: GoogleButtonProps) {
  const { place: where, hint = null } = props
  const slot = useRef<HTMLDivElement>(null)
  const paper = usePaper()
  const [shown, setShown] = useState<Shown>('waiting')
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  // Each try gets a fresh nonce: after a refusal the button is drawn again.
  const [attempt, setAttempt] = useState(0)
  // The latest `onToken`, so a new one each render doesn't draw Google's button again.
  const onToken = useRef(props.onToken)
  useEffect(() => {
    onToken.current = props.onToken
  })

  useEffect(() => {
    let gone = false
    const place = slot.current
    const clientId = googleClientId
    const stillCurrent = () => !gone && slot.current === place
    const again = () => {
      // A refused request can retry in the same slot after a redraw, even if its SDK callback is retired.
      if (slot.current !== place) return
      inFlight.current = false
      setBusy(false)
      setAttempt((n) => n + 1)
    }
    if (place && clientId)
      void Promise.all([endsWithin(googleIdentity(), LOAD_MS, 'late'), nonce()]).then(
        ([google, pair]) => {
          if (!stillCurrent()) return
          google.initialize({
            client_id: clientId,
            nonce: pair.hashed,
            auto_select: false,
            ...(hint ? { login_hint: hint } : {}),
            callback: ({ credential }) => {
              if (!stillCurrent() || inFlight.current) return
              inFlight.current = true
              setBusy(true)
              void onToken.current(credential, pair.raw).then((used) => used === 'again' && again(), again)
            },
          })
          const width = where === 'row' ? shareIn(place) : place.clientWidth
          place.replaceChildren()
          google.renderButton(place, buttonOptions(paper, width, buttonSize(where, matchMedia(COARSE_POINTER).matches)))
          setShown('shown')
        },
        () => {
          if (stillCurrent()) setShown('failed')
        },
      )
    return () => {
      gone = true
    }
  }, [paper, attempt, where, hint])

  if (shown === 'failed') return props.fallback
  return <div ref={slot} className="google-own" data-place={where} data-shown={shown} aria-busy={busy} />
}

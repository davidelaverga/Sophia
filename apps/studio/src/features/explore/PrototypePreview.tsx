import { useEffect, useRef, useState } from 'react'
import { API_BASE } from '../../api/base.ts'
import { ApiError } from '../../api/client.ts'
import { READ_TIMEOUT_MS } from '../../api/timeouts.ts'
import { boundedFetch } from '../../app/bounded-fetch.ts'
import { bindPreviewFrame, type CheckDisplayedPreview } from './preview-frame-proof.ts'
import { parsePreviewUrl, previewAddress, type PreviewPermit } from './preview-address.ts'

export interface DisplayedExploreView {
  check: CheckDisplayedPreview
  checkApproval: CheckDisplayedPreview
  viewId: string | undefined
}

interface Props {
  version: Pick<PreviewPermit, 'entrySha256' | 'manifestSha256'> & { id: string; number: number }
  mint: (signal: AbortSignal) => Promise<PreviewPermit & { versionId: string }>
  contentOrigin: string
  onFrame: (proof: DisplayedExploreView | null) => void
  onPermitAccess: (allowed: boolean) => void
}

const MAX_VIEW_MS = 10 * 60_000
const headFetch = boundedFetch(READ_TIMEOUT_MS)

interface OpenPreview {
  status: 'ready'
  url: URL
  showUntil: number
  viewId: string | undefined
  signal: AbortSignal
}

type Preview = { status: 'loading' | 'expired' | 'unavailable' } | OpenPreview

const permitMatches = (permit: PreviewPermit & { versionId: string }, version: Props['version']) =>
  permit.versionId === version.id &&
  permit.entrySha256 === version.entrySha256 &&
  permit.manifestSha256 === version.manifestSha256

function usePreview({ version, mint, contentOrigin, onFrame, onPermitAccess }: Props, attempt: number) {
  const [state, setState] = useState<{ mint: Props['mint']; preview: Preview }>()
  useEffect(() => {
    const controller = new AbortController()
    const active = () => !controller.signal.aborted
    const show = (preview: Preview) => setState({ mint, preview })
    let expiry: ReturnType<typeof setTimeout> | undefined
    show({ status: 'loading' })
    onFrame(null)
    void mint(controller.signal).then(
      async (permit) => {
        const apiOrigin = parsePreviewUrl(API_BASE || '/', location.origin)?.origin ?? ''
        const matches = permitMatches(permit, version)
        const url = matches
          ? previewAddress(permit, version, { contentOrigin, studioOrigin: location.origin, apiOrigin })
          : null
        if (!active()) return
        if (!url) {
          if (!matches) onPermitAccess(false)
          show({ status: 'unavailable' })
          return
        }
        onPermitAccess(true)
        const confirmed = await confirmEntry(url, version.entrySha256, controller.signal)
        if (!active()) return
        if (!confirmed) {
          show({ status: 'unavailable' })
          return
        }
        // The content host checks expiry. Bound local display without comparing the browser's wall clock to the server's.
        show({
          status: 'ready',
          url,
          viewId: permit.viewId,
          showUntil: performance.now() + MAX_VIEW_MS,
          signal: controller.signal,
        })
        expiry = setTimeout(() => {
          controller.abort()
          onFrame(null)
          show({ status: 'expired' })
        }, MAX_VIEW_MS)
      },
      (error: unknown) => {
        if (!active()) return
        if (error instanceof ApiError && [401, 403, 404].includes(error.status)) onPermitAccess(false)
        show({ status: 'unavailable' })
      },
    )
    return () => {
      controller.abort()
      clearTimeout(expiry)
    }
  }, [attempt, contentOrigin, mint, onFrame, onPermitAccess, version])
  const preview: Preview = state?.mint === mint ? state.preview : { status: 'loading' }
  return { preview, reject: () => setState({ mint, preview: { status: 'unavailable' } }) }
}

async function confirmEntry(url: URL, expected: string, signal: AbortSignal): Promise<boolean> {
  try {
    const response = await headFetch(url, {
      method: 'HEAD',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal,
    })
    return response.status === 200 && response.headers.get('X-Sophia-Preview-Entry-SHA256') === expected
  } catch {
    return false
  }
}

async function checkApprovalView(preview: OpenPreview, entrySha256: string, check: CheckDisplayedPreview) {
  const token = preview.url.pathname.split('/')[3]
  if (!preview.viewId || !token || preview.signal.aborted) return false
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))
  const viewId = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('')
  if (viewId !== preview.viewId || !(await confirmEntry(preview.url, entrySha256, preview.signal))) return false
  return check()
}

function ConfirmedFrame({
  preview,
  version,
  onFrame,
  onUnavailable,
}: Pick<Props, 'version' | 'onFrame'> & { preview: OpenPreview; onUnavailable: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const shellLoaded = useRef<(() => void) | null>(null)
  const [listening, setListening] = useState(false)
  const unavailable = useRef(onUnavailable)
  useEffect(() => {
    unavailable.current = onUnavailable
  }, [onUnavailable])

  useEffect(() => {
    const binding = bindPreviewFrame(preview, {
      shellWindow: () => frame.current?.contentWindow,
      onFrame: (check) =>
        onFrame(
          check
            ? {
                check,
                checkApproval: () => checkApprovalView(preview, version.entrySha256, check),
                viewId: preview.viewId,
              }
            : null,
        ),
      onUnavailable: () => unavailable.current(),
    })
    shellLoaded.current = binding.load
    setListening(true)
    return () => {
      shellLoaded.current = null
      binding.disconnect()
    }
  }, [preview, onFrame, version.entrySha256])

  if (!listening)
    return (
      <div className="managed-prototype-message" aria-live="polite">
        Opening prototype…
      </div>
    )
  const shell = new URL('shell.html', preview.url)
  return (
    <iframe
      className="managed-prototype-frame"
      ref={frame}
      src={shell.href}
      title={`Interactive prototype, version ${String(version.number)}`}
      // oxlint-disable-next-line react/iframe-missing-sandbox -- The trusted cross-origin shell needs its authenticated origin. The generated child is opaque.
      sandbox="allow-scripts allow-same-origin"
      referrerPolicy="no-referrer"
      onLoad={() => shellLoaded.current?.()}
      allow="camera 'none'; microphone 'none'; display-capture 'none'; geolocation 'none'; payment 'none'; clipboard-read 'none'; clipboard-write 'none'"
    />
  )
}

/** Preview grants stay in memory and the frame exists only for one exact version and grant. */
export function PrototypePreview(props: Props) {
  const [attempt, retry] = useState(0)
  const { preview, reject } = usePreview(props, attempt)
  if (preview.status === 'ready')
    return (
      <ConfirmedFrame
        key={attempt}
        preview={preview}
        version={props.version}
        onFrame={props.onFrame}
        onUnavailable={reject}
      />
    )
  return (
    <div className="managed-prototype-message" aria-live="polite">
      {preview.status === 'loading' ? 'Opening prototype…' : null}
      {preview.status === 'expired' ? 'The preview expired.' : null}
      {preview.status === 'unavailable' ? 'This version’s preview couldn’t be opened.' : null}
      {preview.status !== 'loading' && (
        <button className="pill" type="button" onClick={() => retry((n) => n + 1)}>
          Reopen this version
        </button>
      )}
    </div>
  )
}

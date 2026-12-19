import { useEffect, useRef, useState, type RefObject } from 'react'
import { API_BASE } from '../../api/base.ts'
import { ApiError } from '../../api/client.ts'
import { READ_TIMEOUT_MS } from '../../api/timeouts.ts'
import { boundedFetch } from '../../app/bounded-fetch.ts'
import { sha256Hex, utf8 } from '../artifacts/download.ts'
import { bindPreviewFrame, type CheckDisplayedPreview } from './preview-frame-proof.ts'
import { previewRelayDocument, submitPreviewForm } from './fixed-preview-frame.ts'
import {
  fixedPreviewAddresses,
  parsePreviewUrl,
  PREVIEW_RELAY_PATH,
  previewAddress,
  type FixedPreviewPermit,
  type PreviewPermit,
} from './preview-address.ts'

export interface DisplayedExploreView {
  check: CheckDisplayedPreview
  checkApproval: CheckDisplayedPreview
  viewId: string | undefined
}

interface Props {
  version: Pick<PreviewPermit, 'entrySha256' | 'manifestSha256'> & { id: string; number: number }
  mint: (signal: AbortSignal) => Promise<(PreviewPermit | FixedPreviewPermit) & { versionId: string }>
  contentOrigin: string
  onFrame: (proof: DisplayedExploreView | null) => void
  onPermitAccess: (allowed: boolean) => void
}

const MAX_VIEW_MS = 10 * 60_000
const headFetch = boundedFetch(READ_TIMEOUT_MS)

interface PreviewTransport {
  entry: URL
  shell: URL
  fixed?: { document: URL; capability: string }
}

interface OpenPreview extends PreviewTransport {
  status: 'ready'
  showUntil: number
  viewId: string | undefined
  signal: AbortSignal
  stop: () => void
}

type Preview = { status: 'loading' | 'expired' | 'unavailable' } | OpenPreview

const permitMatches = (permit: PreviewPermit & { versionId: string }, version: Props['version']) =>
  permit.versionId === version.id &&
  permit.entrySha256 === version.entrySha256 &&
  permit.manifestSha256 === version.manifestSha256

async function previewTransport(
  permit: PreviewPermit | FixedPreviewPermit,
  version: Props['version'],
  contentOrigin: string,
): Promise<PreviewTransport | null> {
  const apiOrigin = parsePreviewUrl(API_BASE || '/', location.origin)?.origin ?? ''
  const boundary = { contentOrigin, studioOrigin: location.origin, apiOrigin }
  if ('capability' in permit) {
    const addresses = fixedPreviewAddresses(permit, boundary)
    if (!addresses || !(await matchesView(permit.capability, permit.viewId))) return null
    const { entry, shell, document } = addresses
    return { entry, shell, fixed: { document, capability: permit.capability } }
  }
  const entry = previewAddress(permit, version, boundary)
  return entry && { entry, shell: new URL('shell.html', entry) }
}

function usePreview({ version, mint, contentOrigin, onFrame, onPermitAccess }: Props, attempt: number) {
  const [state, setState] = useState<{ mint: Props['mint']; preview: Preview }>()
  useEffect(() => {
    const controller = new AbortController()
    const active = () => !controller.signal.aborted
    const show = (preview: Preview) => setState({ mint, preview })
    let expiry: ReturnType<typeof setTimeout> | undefined
    const stop = () => {
      controller.abort()
      clearTimeout(expiry)
    }
    show({ status: 'loading' })
    onFrame(null)
    void mint(controller.signal).then(
      async (permit) => {
        const matches = permitMatches(permit, version)
        const transport = matches ? await previewTransport(permit, version, contentOrigin) : null
        if (!active()) return
        if (!transport) {
          if (!matches) onPermitAccess(false)
          show({ status: 'unavailable' })
          return
        }
        onPermitAccess(true)
        const confirmed = await confirmEntry(transport, version.entrySha256, controller.signal)
        if (!active()) return
        if (!confirmed) {
          show({ status: 'unavailable' })
          return
        }
        // The content host checks expiry. Bound local display without comparing the browser's wall clock to the server's.
        show({
          status: 'ready',
          ...transport,
          viewId: permit.viewId,
          showUntil: performance.now() + MAX_VIEW_MS,
          signal: controller.signal,
          stop,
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
    return stop
  }, [attempt, contentOrigin, mint, onFrame, onPermitAccess, version])
  const preview: Preview = state?.mint === mint ? state.preview : { status: 'loading' }
  return { preview, reject: () => setState({ mint, preview: { status: 'unavailable' } }) }
}

async function confirmEntry(
  { entry, fixed }: PreviewTransport,
  expected: string,
  signal: AbortSignal,
): Promise<boolean> {
  try {
    const response = await headFetch(entry, {
      method: 'HEAD',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      ...(fixed && { headers: { 'X-Sophia-Preview-Permit': fixed.capability } }),
      signal,
    })
    return response.status === 200 && response.headers.get('X-Sophia-Preview-Entry-SHA256') === expected
  } catch {
    return false
  }
}

async function matchesView(token: string, viewId: string): Promise<boolean> {
  try {
    return (await sha256Hex(utf8(token))) === viewId
  } catch {
    return false
  }
}

async function checkApprovalView(preview: OpenPreview, entrySha256: string, check: CheckDisplayedPreview) {
  const token = preview.entry.pathname.split('/')[3]
  if (!preview.viewId || !token || preview.signal.aborted) return false
  if (!(await matchesView(token, preview.viewId)) || !(await confirmEntry(preview, entrySha256, preview.signal)))
    return false
  return check()
}

function displayedView(
  preview: OpenPreview,
  entrySha256: string,
  check: CheckDisplayedPreview,
  onUnavailable: () => void,
): DisplayedExploreView {
  const { signal, viewId } = preview
  if (!preview.fixed) return { viewId, check, checkApproval: () => checkApprovalView(preview, entrySha256, check) }
  const current = () => !signal.aborted
  const recheck = async () => {
    if (!current()) return false
    if (await confirmEntry(preview, entrySha256, signal)) return check()
    if (current()) onUnavailable()
    return false
  }
  return { viewId, check: recheck, checkApproval: recheck }
}

function PreviewRelay({
  relay,
  onReady,
  onUnavailable,
}: {
  relay: RefObject<HTMLIFrameElement | null>
  onReady: () => void
  onUnavailable: () => void
}) {
  const loaded = useRef(false)
  return (
    // oxlint-disable-next-line react/iframe-missing-sandbox -- This exact scriptless same-origin relay targets the shell's named child. A sandbox blocks that navigation.
    <iframe
      ref={relay}
      src={PREVIEW_RELAY_PATH}
      title="Prototype form relay"
      hidden
      onLoad={() => {
        if (loaded.current || !previewRelayDocument(relay.current)) return onUnavailable()
        loaded.current = true
        onReady()
      }}
    />
  )
}

function PreviewOpening() {
  return (
    <div className="managed-prototype-message" aria-live="polite">
      Opening prototype…
    </div>
  )
}

function ConfirmedFrame({
  preview,
  version,
  onFrame,
  onUnavailable,
}: Pick<Props, 'version' | 'onFrame'> & { preview: OpenPreview; onUnavailable: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const relay = useRef<HTMLIFrameElement>(null)
  const shellLoaded = useRef<(() => void) | null>(null)
  const [listening, setListening] = useState(false)
  const [relayReady, setRelayReady] = useState(false)
  const unavailable = useRef(onUnavailable)
  useEffect(() => {
    unavailable.current = onUnavailable
  }, [onUnavailable])

  useEffect(() => {
    const { fixed } = preview
    const binding = bindPreviewFrame(
      { ...preview, url: preview.shell },
      {
        shellWindow: () => frame.current?.contentWindow,
        onFrame: (check) =>
          onFrame(check ? displayedView(preview, version.entrySha256, check, () => unavailable.current()) : null),
        onUnavailable: () => unavailable.current(),
        ...(fixed && {
          submitFixed: (target: string) =>
            submitPreviewForm(previewRelayDocument(relay.current), fixed.document, target, fixed.capability),
        }),
      },
    )
    shellLoaded.current = binding.load
    setListening(true)
    return () => {
      shellLoaded.current = null
      binding.disconnect()
    }
  }, [preview, onFrame, version.entrySha256])

  return (
    <>
      {preview.fixed && (
        <PreviewRelay relay={relay} onReady={() => setRelayReady(true)} onUnavailable={() => unavailable.current()} />
      )}
      {!listening || (preview.fixed && !relayReady) ? (
        <PreviewOpening />
      ) : (
        <iframe
          className="managed-prototype-frame"
          ref={frame}
          src={preview.shell.href}
          title={`Interactive prototype, version ${String(version.number)}`}
          // oxlint-disable-next-line react/iframe-missing-sandbox -- The trusted cross-origin shell needs its authenticated origin. The generated child is opaque.
          sandbox="allow-scripts allow-same-origin"
          referrerPolicy="no-referrer"
          onLoad={() => shellLoaded.current?.()}
          allow="camera 'none'; microphone 'none'; display-capture 'none'; geolocation 'none'; payment 'none'; clipboard-read 'none'; clipboard-write 'none'"
        />
      )}
    </>
  )
}

/** Preview grants stay in memory and the frame exists only for one exact version and grant. */
export function PrototypePreview(props: Props) {
  const [attempt, retry] = useState(0)
  const { preview, reject } = usePreview(props, attempt)
  if (preview.status === 'loading') return <PreviewOpening />
  if (preview.status === 'ready')
    return (
      <ConfirmedFrame
        key={attempt}
        preview={preview}
        version={props.version}
        onFrame={props.onFrame}
        onUnavailable={() => {
          if (preview.fixed) {
            preview.stop()
            props.onFrame(null)
          }
          reject()
        }}
      />
    )
  return (
    <div className="managed-prototype-message" aria-live="polite">
      {preview.status === 'expired' ? 'The preview expired.' : null}
      {preview.status === 'unavailable' ? 'This version’s preview couldn’t be opened.' : null}
      <button className="pill" type="button" onClick={() => retry((n) => n + 1)}>
        Reopen this version
      </button>
    </div>
  )
}

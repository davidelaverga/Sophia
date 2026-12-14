import { PREVIEW_RELAY_PATH } from './preview-address.ts'

const shellUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u

function readTarget(value: unknown) {
  if (typeof value !== 'object' || value === null || !('kind' in value)) return null
  if (!('shellNonce' in value) || !('target' in value)) return null
  const { kind, target, shellNonce } = value
  if (typeof shellNonce !== 'string' || !shellUuid.test(shellNonce) || target !== `sophia-preview-${shellNonce}`)
    return null
  return { kind, target, shellNonce, nonce: 'nonce' in value ? value.nonce : undefined }
}

/** The outer listener has already checked the exact shell origin and WindowProxy. */
export function fixedPreviewTarget(
  bind: (message: { kind: 'preview-bind'; shellNonce: string; nonce: string }) => void,
  submit: (target: string) => boolean,
) {
  const nonce = crypto.randomUUID()
  let assigned: { shellNonce: string; target: string } | undefined
  let submitted = false
  return {
    submitted: () => submitted,
    receive(value: unknown): boolean {
      const message = readTarget(value)
      if (!message) return true
      const { kind, shellNonce, target } = message
      if (kind === 'preview-target' && !assigned) {
        assigned = { shellNonce, target }
        bind({ kind: 'preview-bind', shellNonce, nonce })
      }
      if (
        kind === 'preview-bound' &&
        assigned &&
        !submitted &&
        shellNonce === assigned.shellNonce &&
        target === assigned.target &&
        message.nonce === nonce
      ) {
        submitted = true
        return submit(assigned.target)
      }
      return true
    },
  }
}

export function previewRelayDocument(frame: HTMLIFrameElement | null): Document | null {
  const relay = frame?.contentDocument
  return relay?.URL === new URL(PREVIEW_RELAY_PATH, location.origin).href &&
    relay.querySelector('meta[name="sophia-preview-relay"][content="fixed-v1"]')
    ? relay
    : null
}

export function submitPreviewForm(
  relay: Document | null,
  destination: URL,
  target: string,
  capability: string,
): boolean {
  if (!relay) return false
  const form = relay.createElement('form')
  form.hidden = true
  form.method = 'POST'
  form.action = destination.href
  form.target = target
  const field = relay.createElement('input')
  field.type = 'hidden'
  field.name = 'permit'
  field.value = capability
  form.append(field)
  relay.body.append(form)
  try {
    form.submit()
    return true
  } catch {
    return false
  } finally {
    form.remove()
  }
}

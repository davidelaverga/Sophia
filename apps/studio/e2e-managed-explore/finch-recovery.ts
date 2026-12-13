import { randomUUID } from 'node:crypto'
import type { Locator, Page, Request } from '@playwright/test'

interface Probe {
  token: string
  proofHeader: string
  controlMarker: string
  endpoint: string
}

function installRecoveryWitness({ token, proofHeader, controlMarker, endpoint }: Probe) {
  if (window !== window.top) return
  let clicked: HTMLButtonElement | undefined
  let submitting: SubmitEvent | undefined
  let requestedSubmit = false
  const original: unknown = Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, 'requestSubmit')?.value
  if (typeof original !== 'function') throw new Error('Finch recovery requires native form submission')
  HTMLFormElement.prototype.requestSubmit = function (submitter) {
    requestedSubmit = true
    try {
      Reflect.apply(original, this, [submitter])
    } finally {
      requestedSubmit = false
    }
  }
  window.addEventListener(
    'click',
    (event) => {
      if (!event.isTrusted) return
      clicked = event
        .composedPath()
        .find(
          (element): element is HTMLButtonElement =>
            element instanceof HTMLButtonElement && element.getAttribute(controlMarker) === token,
        )
      // Retire a click that did not have a native submit. The fetch still needs a live submit event.
      window.setTimeout(() => {
        clicked = undefined
      }, 0)
    },
    true,
  )
  window.addEventListener(
    'submit',
    (event) => {
      submitting = event.isTrusted && !requestedSubmit && clicked && event.submitter === clicked ? event : undefined
      clicked = undefined
    },
    true,
  )

  const matches = (input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
    const url = new URL(input instanceof Request ? input.url : input, location.href)
    return method.toUpperCase() === 'POST' && url.origin === location.origin && url.pathname === endpoint
  }
  const send = window.fetch.bind(window)
  window.fetch = (input, init) => {
    if (!matches(input, init)) return send(input, init)
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    headers.delete(proofHeader)
    if (submitting && submitting.eventPhase !== Event.NONE) {
      headers.set(proofHeader, token)
      submitting = undefined
    }
    return send(input, { ...init, headers })
  }
}

/** Test instrumentation for the pinned client, which starts its retry fetch inside the submit handler. */
export async function watchFeedbackRecovery(page: Page, endpoint: string) {
  const probe = {
    token: randomUUID(),
    proofHeader: 'x-finch-test-recovery',
    controlMarker: 'data-finch-test-recovery',
    endpoint,
  }
  await page.addInitScript(installRecoveryWitness, probe)
  return {
    arm: (control: Locator) =>
      control.evaluate((button, attrs) => button.setAttribute(attrs.controlMarker, attrs.token), probe),
    attests: (request: Request) => request.headers()[probe.proofHeader] === probe.token,
  }
}

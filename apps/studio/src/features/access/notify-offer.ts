// The offer to be told of a knock in another tab (docs/plans/knock-alert.md), wherever who is at the door is said: made once, while the browser was never
// asked for it.
import { useState } from 'react'

/** Where a dismissed prompt is remembered on this device: the browser's choice stays «default», and the offer away. */
const NOTIFY_ASKED = 'sophia.knock.notify.asked'

const askedBefore = () => {
  try {
    return localStorage.getItem(NOTIFY_ASKED) === '1'
  } catch {
    return false
  }
}

const rememberAsked = () => {
  try {
    localStorage.setItem(NOTIFY_ASKED, '1')
  } catch {
    // Storage refused: the offer may come back after a reload, nothing worse.
  }
}

export function useNotifyOffer() {
  const [asked, setAsked] = useState(
    () => typeof Notification === 'undefined' || Notification.permission !== 'default' || askedBefore(),
  )
  const [blocked, setBlocked] = useState(false)
  const ask = () => {
    setAsked(true)
    // Asked once, the browser's answer is final here, even a prompt closed with no choice (Codex P2 on #362).
    rememberAsked()
    // An old browser's callback form answers nothing here, and one that fails says nothing either.
    void Promise.resolve(Notification.requestPermission())
      .then((answer) => setBlocked(answer === 'denied'))
      .catch(() => undefined)
  }
  return { offered: !asked, blocked, ask }
}

// What one press sends (VP-08). After no reply, the open intent goes again under its own key (useAdmission), with its
// own words, element, version and view: so what is sent and what is then pinned or named is that first intent, never
// what the form has come to hold since. Pure.
import type { AdmissionState } from '../../api/useAdmission.ts'

/** The intent a press carries: the open one while its outcome is unknown, else what is said now. */
export const pressed = <A>(state: AdmissionState<A, unknown>, said: A): A =>
  state.status === 'unknown' ? state.args : said

/** One comment as it is sent: its words, the element, the exact render, and the view it is saved against. */
export interface Said {
  words: string
  elementId: string
  version: { id: string; number: number; entrySha256: string; manifestSha256: string }
  /** Null where feedback is not served for this version: the comment is then this device's alone. */
  viewId: string | null
}

/** Whether two presses say the same comment about the same element of the same render. */
export const sameSaid = (a: Said, b: Said): boolean =>
  a.words.trim() === b.words.trim() &&
  a.elementId === b.elementId &&
  a.version.id === b.version.id &&
  a.version.entrySha256 === b.version.entrySha256

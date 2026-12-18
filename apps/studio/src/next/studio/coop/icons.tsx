// The small signs of the live stage (VP-08 candidate): open the whole of something beside the design and put it back,
// type and send, and one sign for each kind of thing Sophia does in the background and for how an edit ended. Drawn
// for the pilot in one line, in the ink of what they sit in.
import type { ReactNode } from 'react'
import type { NowKind } from './talk.ts'
const SIGN = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
} as const

/** Two corners pulled apart: show all of it. */
export function ExpandSign() {
  return (
    <svg {...SIGN}>
      <path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" />
    </svg>
  )
}

/** Two corners drawn together: back to the one line. */
export function CollapseSign() {
  return (
    <svg {...SIGN}>
      <path d="M20 10h-6V4M14 10l7-7M4 14h6v6M10 14l-7 7" />
    </svg>
  )
}

/** A keyboard: type instead of speaking. */
export function KeysSign() {
  return (
    <svg {...SIGN}>
      <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
      <path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M8 14h8" />
    </svg>
  )
}

/** An arrow up: send what is in the box. */
export function SendSign() {
  return (
    <svg {...SIGN}>
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  )
}

/** A smaller sign, for a round mark. */
const MARK = { ...SIGN, width: 16, height: 16 } as const

/** What each kind of step, and each way an edit ends, is drawn as. */
const STEP: Record<NowKind, ReactNode> = {
  // An eye: she is reading.
  reading: (
    <>
      <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  // A pencil: she is changing something.
  editing: <path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 3L8 18.5 4 20ZM14.5 6l3 3" />,
  // A list being ticked: she is checking.
  checking: <path d="M3.5 7l2 2L9 5M3.5 16l2 2L9 14M13 7h7.5M13 16h7.5" />,
  // A spark: what she made is there.
  ready: <path d="M11 4l1.9 5.1L18 11l-5.1 1.9L11 18l-1.9-5.1L4 11l5.1-1.9L11 4ZM19 15.5v4M17 17.5h4" />,
  // A square in a ring: she stopped.
  stopped: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <rect x="9" y="9" width="6" height="6" rx="1" />
    </>
  ),
  // A ring struck through: it could not be made, or could not be read.
  unavailable: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M6 6l12 12" />
    </>
  ),
}

export function StepSign({ kind }: { kind: NowKind }) {
  return <svg {...MARK}>{STEP[kind]}</svg>
}

/** A tick: a step she has finished. */
export function DoneSign() {
  return (
    <svg {...MARK}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}

/** A chevron down: there is more under this. */
export function MoreSign() {
  return (
    <svg {...MARK}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  )
}

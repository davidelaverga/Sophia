// The two small signs of the live stage (VP-08 candidate): open the whole of something beside the design, and put it
// back. Drawn in the ink of the control they sit in.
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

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

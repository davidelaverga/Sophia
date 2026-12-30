// Line icons drawn for the Studio: one stroke weight, round ends, 24-unit grid. Decorative only: the
// control that shows an icon always carries its own accessible name.
import type { ReactNode } from 'react'

export type IconName =
  | 'mic'
  | 'micOff'
  | 'camera'
  | 'cameraOff'
  | 'screen'
  | 'show'
  | 'leave'
  | 'link'
  | 'copy'
  | 'quote'
  | 'invite'
  | 'chevron'
  | 'react'
  | 'close'
  | 'calendar'
  | 'chat'
  | 'brief'
  | 'send'
  | 'download'
  | 'expand'
  | 'collapse'
  | 'plus'
  | 'minus'
  | 'lock'
  | 'unlock'
  | 'home'
  | 'forward'
  | 'back'
  | 'edit'
  | 'reply'
  | 'stop'
  | 'search'
  | 'hand'
  | 'floor'
  | 'sophia'
  | 'sophiaOff'
  | 'ear'
  | 'earOff'
  | 'eye'
  | 'eyeOff'
  | 'speaker'
  | 'speakerOff'
  | 'play'
  | 'keyboard'
  | 'pass'
  | 'decide'
  | 'people'
  | 'bell'
  | 'more'
  | 'flip'
  | 'pip'
  | 'handRaise'
  | 'panel'
  | 'office'
  | 'plain'
  | 'faces'
  | 'notes'
  | 'notesOff'

const slash = <path d="M4 4l16 16" />
const ear = (
  <>
    <path d="M7 9.2a5.6 5.6 0 0 1 11.2 0c0 4.7-4.7 5.1-4.7 9.1a2.9 2.9 0 0 1-5.6.9" />
    <path d="M10.1 9.6a2.5 2.5 0 0 1 5 0c0 1.9-2.3 2-2.3 3.9" />
  </>
)
const mic = (
  <>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
  </>
)
const camera = (
  <>
    <rect x="3" y="6.5" width="12.5" height="11" rx="2.5" />
    <path d="M15.5 10.5l5-2.8v8.6l-5-2.8" />
  </>
)

const padlock = <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
const eye = (
  <>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="3" />
  </>
)
const speaker = <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />

const PATHS: Record<IconName, ReactNode> = {
  mic,
  micOff: (
    <>
      {mic}
      {slash}
    </>
  ),
  camera,
  cameraOff: (
    <>
      {camera}
      {slash}
    </>
  ),
  /* Switch camera: a camera's body with a turn inside it, two arrows going round (camera-flip.md). */
  flip: (
    <>
      <path d="M3 9.5A2.5 2.5 0 0 1 5.5 7h2L9 5h6l1.5 2h2A2.5 2.5 0 0 1 21 9.5v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z" />
      <path d="M8.8 12.6a3.2 3.2 0 0 1 5.6-1.9M14.6 9v1.9h-1.9M15.2 13.4a3.2 3.2 0 0 1-5.6 1.9M9.4 17v-1.9h1.9" />
    </>
  ),
  // Picture in picture: a screen with a small view in its corner (call-picture-in-picture.md).
  pip: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <rect x="12" y="11.5" width="6" height="4.5" rx="1" fill="currentColor" />
    </>
  ),
  screen: (
    <>
      <rect x="3" y="4.5" width="18" height="12" rx="2" />
      <path d="M8.5 20h7M12 16.5V20" />
    </>
  ),
  // Show everyone: what Sophia made, and the room it goes out to (made-fits.md); never Share your screen's glyph.
  show: (
    <>
      <rect x="9" y="5" width="6" height="14" rx="1.6" />
      <path d="M6 8.5a5 5 0 0 0 0 7M3.2 6a8.5 8.5 0 0 0 0 12M18 8.5a5 5 0 0 1 0 7M20.8 6a8.5 8.5 0 0 1 0 12" />
    </>
  ),
  // The way out: the door behind, the arrow leaving it (room-dock-people.md).
  leave: <path d="M9.5 4.5h-3a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h3M15.5 7.5 20 12l-4.5 4.5M20 12H9.5" />,
  link: (
    <path d="M10.5 13.5a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1 1M13.5 10.5a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1-1" />
  ),
  invite: (
    <>
      <circle cx="9.5" cy="8" r="3.5" />
      <path d="M3.5 19.5a6 6 0 0 1 12 0M19 8v6M16 11h6" />
    </>
  ),
  chevron: <path d="M6.5 9.5l5.5 5.5 5.5-5.5" />,
  react: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.5 14a4 4 0 0 0 7 0M9.5 9.5h.01M14.5 9.5h.01" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  chat: <path d="M5.5 5h13a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H11l-4.5 3.5V17h-1a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />,
  brief: (
    <>
      <rect x="5" y="3.5" width="14" height="17" rx="2.5" />
      <path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4" />
    </>
  ),
  send: <path d="M12 19V5M6 11l6-6 6 6" />,
  download: <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14" />,
  // A pane at the side: a frame and the side pane's edge (conversations-kit-icons.md).
  panel: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M14.5 4.5v15" />
    </>
  ),
  expand: <path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5" />,
  collapse: <path d="M10 4v6H4M14 20v-6h6M10 10L4 4M14 14l6 6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  // What Sophia keeps in writing, and that she keeps none.
  notes: (
    <path d="M12.5 5H7a1.8 1.8 0 0 0-1.8 1.8v10.4A1.8 1.8 0 0 0 7 19h10.2a1.8 1.8 0 0 0 1.8-1.8V12M17.6 4.6l1.9 1.9-6.6 6.6-2.6.7.7-2.6z" />
  ),
  notesOff: (
    <>
      <path d="M12.5 5H7a1.8 1.8 0 0 0-1.8 1.8v10.4A1.8 1.8 0 0 0 7 19h10.2a1.8 1.8 0 0 0 1.8-1.8V12M17.6 4.6l1.9 1.9-6.6 6.6-2.6.7.7-2.6z" />
      {slash}
    </>
  ),
  // How the room looks: with its furniture, without it, and everyone's faces.
  office: (
    <path d="M7.2 11V7.6A2.6 2.6 0 0 1 9.8 5h4.4a2.6 2.6 0 0 1 2.6 2.6V11M4 12.6a1.8 1.8 0 0 1 3.6 0v1.6h8.8v-1.6a1.8 1.8 0 0 1 3.6 0V17H4zM6.5 17v2M17.5 17v2" />
  ),
  plain: <rect x="4.5" y="6" width="15" height="12" rx="3" />,
  faces: (
    <>
      <circle cx="8" cy="8" r="3.2" />
      <circle cx="16" cy="8" r="3.2" />
      <circle cx="8" cy="16" r="3.2" />
      <circle cx="16" cy="16" r="3.2" />
    </>
  ),
  lock: (
    <>
      {padlock}
      <path d="M8 10.5v-3a4 4 0 0 1 8 0v3" />
    </>
  ),
  unlock: (
    <>
      {padlock}
      <path d="M8 10.5v-3a4 4 0 0 1 7.6-1.8" />
    </>
  ),
  home: <path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" />,
  forward: <path d="M9.5 6.5 15 12l-5.5 5.5" />,
  back: <path d="M14.5 6.5 9 12l5.5 5.5" />,
  edit: <path d="m14.6 6 3.4 3.4L8.6 18.8l-4 .6.6-4z" />,
  reply: <path d="M10 6 5 11l5 5M5 11h9a5 5 0 0 1 5 5v2" />,
  stop: <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 5 5" />
    </>
  ),
  hand: (
    <path d="M8 12V5.5a1.5 1.5 0 0 1 3 0V11M11 10V4a1.5 1.5 0 0 1 3 0v6M14 10V5.5a1.5 1.5 0 0 1 3 0V13c0 4-2.5 7-6 7s-5-2-6.5-5l-1.6-3a1.4 1.4 0 0 1 2.4-1.4L8 13" />
  ),
  // Take the floor: a person on a lit spot, the room's turn to speak to Sophia; the hand stays Raise hand's alone
  // (five-decisions.md, 22).
  floor: (
    <>
      <circle cx="12" cy="6.5" r="2.6" />
      <path d="M7.5 16c0-2.8 2-4.8 4.5-4.8s4.5 2 4.5 4.8" />
      <ellipse cx="12" cy="19" rx="7.5" ry="2" />
    </>
  ),
  // Raise hand: the hand, and a wave above it, asking for a turn (raise-hand.md).
  handRaise: (
    <>
      <path d="M8 13V7.5a1.5 1.5 0 0 1 3 0V12M11 11V6a1.5 1.5 0 0 1 3 0v5M14 11V7.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 7-6 7s-5-2-6.5-5l-1.6-3a1.4 1.4 0 0 1 2.4-1.4L8 14" />
      <path d="M18.5 3.5c1 .6 1.7 1.6 2 2.8M4.5 4.5c.4-.8 1-1.4 1.8-1.8" />
    </>
  ),
  // Sophia's light: a point that shines.
  ear,
  earOff: (
    <>
      {ear}
      {slash}
    </>
  ),
  sophia: (
    <>
      <circle cx="12" cy="12" r="3.5" fill="currentColor" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" />
    </>
  ),
  // Sophia out of the conversation: her light struck through, as the dock strikes the camera and the speaker
  // (docs/plans/dock-end-icon.md).
  sophiaOff: (
    <>
      <circle cx="12" cy="12" r="3.5" fill="currentColor" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
      {slash}
    </>
  ),
  eye,
  eyeOff: (
    <>
      {eye}
      {slash}
    </>
  ),
  speaker: (
    <>
      {speaker}
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
    </>
  ),
  speakerOff: (
    <>
      {speaker}
      <path d="M16 9.5l5 5M21 9.5l-5 5" />
    </>
  ),
  play: <path d="M8 5.5v13l10-6.5z" fill="currentColor" />,
  // The floor handed on: an arrow from one to the next.
  pass: (
    <>
      <circle cx="5.5" cy="12" r="2" />
      <path d="M9.5 12h10M15 7.5l4.5 4.5-4.5 4.5" />
    </>
  ),
  keyboard: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" />
    </>
  ),
  // A decision: a check in a ring (a message proposed as one, C7).
  copy: (
    <>
      <rect x="9" y="9" width="10.5" height="10.5" rx="2" />
      <path d="M6 15h-.5A1.5 1.5 0 0 1 4 13.5v-8A1.5 1.5 0 0 1 5.5 4h8A1.5 1.5 0 0 1 15 5.5V6" />
    </>
  ),
  quote: (
    <path d="M9.5 7.5H6A1.5 1.5 0 0 0 4.5 9v3A1.5 1.5 0 0 0 6 13.5h2a1.5 1.5 0 0 1 1.5 1.5a2.5 2.5 0 0 1-2.5 2.5M19.5 7.5H16a1.5 1.5 0 0 0-1.5 1.5v3a1.5 1.5 0 0 0 1.5 1.5h2a1.5 1.5 0 0 1 1.5 1.5a2.5 2.5 0 0 1-2.5 2.5" />
  ),
  decide: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.5 12.2l2.4 2.4 4.6-4.9" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3.5 19.5a5.5 5.5 0 0 1 11 0M15.5 5.6a3.2 3.2 0 0 1 0 5.8M17.5 14.3a5.5 5.5 0 0 1 3 5.2" />
    </>
  ),
  bell: (
    <>
      <path d="M6.5 16.5v-5.2a5.5 5.5 0 0 1 11 0v5.2l1.5 1.5H5z" />
      <path d="M10.2 20.6a2 2 0 0 0 3.6 0" />
    </>
  ),
  more: (
    <>
      <circle cx="6" cy="12" r="1.2" />
      <circle cx="12" cy="12" r="1.2" />
      <circle cx="18" cy="12" r="1.2" />
    </>
  ),
}

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  )
}

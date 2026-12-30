// Mounted by app/SignedIn.tsx at every signed-in place while the pilot is on: it wears the look, and has what is said for a moment come out of the page.
import { useLayoutEffect, type ReactNode } from 'react'
import { BrowserPlace } from '../browser/Browser.tsx'
import { Goes } from './Goes.tsx'
import { Rise } from './Rise.tsx'
import { wearRoomLook } from './wear.ts'
import '../theme/violet.css'
import './room-look.css'
import './bar.css'
import '../theme/board.css'
import './face.css'
import '../theme/panel.css'
import './panel.css'
import './beside.css'
import './palette.css'
import './full.css'
import './notice.css'
import './one-take.css'
import '../theme/night.css'

/** `inside`: someone is in, and what they press goes to the server. */
export default function RoomLook({ inside = false }: { inside?: boolean }): ReactNode {
  useLayoutEffect(() => wearRoomLook(), [])
  return (
    <>
      <Rise />
      {inside && <Goes />}
      {inside && <BrowserPlace />}
    </>
  )
}

// Mounted by app/SignedIn.tsx at every signed-in place while the pilot is on: it wears the look, and has what is said for a moment come out of the page.
import { useLayoutEffect, type ReactNode } from 'react'
import { Rise } from './Rise.tsx'
import { wearRoomLook } from './wear.ts'
import '../theme/violet.css'
import './room-look.css'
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

export default function RoomLook(): ReactNode {
  useLayoutEffect(() => wearRoomLook(), [])
  return <Rise />
}

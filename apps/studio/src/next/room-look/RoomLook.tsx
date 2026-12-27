// Mounted by app/SignedIn.tsx at every signed-in place while the pilot is on: it draws nothing, it wears the look.
import { useLayoutEffect } from 'react'
import { wearRoomLook } from './wear.ts'
import '../theme/violet.css'
import './room-look.css'
import '../theme/board.css'
import './face.css'
import '../theme/panel.css'
import './panel.css'

export default function RoomLook(): null {
  useLayoutEffect(() => wearRoomLook(), [])
  return null
}

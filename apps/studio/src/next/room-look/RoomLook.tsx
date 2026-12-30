// Mounted by app/SignedIn.tsx while a project is on screen and the pilot is on: it draws nothing, it wears the look.
import { useLayoutEffect } from 'react'
import { wearRoomLook } from './wear.ts'
import '../theme/violet.css'
import './room-look.css'

export default function RoomLook(): null {
  useLayoutEffect(() => wearRoomLook(), [])
  return null
}

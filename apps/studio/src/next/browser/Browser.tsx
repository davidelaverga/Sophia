// Mounted at every signed-in place of the pilot (room-look/RoomLook.tsx): the browser is there where somebody drives it (driver.ts), on whichever page one is.
import { useEffect } from 'react'
import { begins } from './browser.ts'
import { useDriver } from './driver.ts'
import '../theme/browser.css'
import './browser.css'
import './under.css'
import './many.css'

export function BrowserPlace() {
  const driver = useDriver()
  useEffect(() => (driver ? begins() : undefined), [driver])
  return null
}

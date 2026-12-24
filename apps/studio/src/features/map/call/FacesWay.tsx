// Has everyone go from the table to the faces and back (faces-way.ts), as this person goes from the one to the other.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { beforeFaces } from '../../voice/table.ts'
import { comes, leaving } from './faces-way.ts'
import './faces.css'

export function FacesWay({ stage, faces }: { stage: RefObject<HTMLElement | null>; faces: boolean }): null {
  const left = useRef<ReturnType<typeof leaving> | null>(null)
  const stops = useRef<(() => void) | null>(null)
  useEffect(
    () =>
      beforeFaces(() => {
        left.current = stage.current && leaving(stage.current)
      }),
    [stage],
  )
  useLayoutEffect(() => {
    const [el, from] = [stage.current, left.current]
    left.current = null
    if (!el || !from) return
    stops.current?.()
    stops.current = comes(el, from)
  }, [stage, faces])
  useEffect(() => () => stops.current?.(), [])
  return null
}

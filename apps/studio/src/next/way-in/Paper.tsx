// A paper to read before anyone is in (app/Legal.tsx), on the way in's own ground; the ways on from it are under it.
import { useLayoutEffect, useRef } from 'react'
import { useNight } from '../../app/night.ts'
import { leaveFirstGround, type PaperProps } from '../../app/way.ts'
import { Ground } from './Ground.tsx'
import './standing.css'

export default function Paper({ children, ways }: PaperProps) {
  const page = useRef<HTMLElement>(null)
  useLayoutEffect(leaveFirstGround, [])
  const evening = useNight()
  return (
    <Ground {...{ page, evening }}>
      <article className="wi-paper">{children}</article>
      <nav className="wi-goes">{ways}</nav>
    </Ground>
  )
}

// A paper to read before anyone is in (app/Legal.tsx), on the way in's own ground; the ways on from it are under it.
import { useLayoutEffect, useRef } from 'react'
import { leaveFirstGround, type PaperProps } from '../../app/way.ts'
import { Ground } from './Ground.tsx'
import './standing.css'

export default function Paper({ children, ways }: PaperProps) {
  const page = useRef<HTMLElement>(null)
  useLayoutEffect(leaveFirstGround, [])
  return (
    <Ground {...{ page }} evening={false}>
      <article className="wi-paper">{children}</article>
      <nav className="wi-goes">{ways}</nav>
    </Ground>
  )
}

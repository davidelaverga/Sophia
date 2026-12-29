// A phone's bar is one line (docs/plans/room-on-a-phone.md): what a call is held by, each as its mark alone; and behind this press, in the same line and
// at the same height, the rest of the room: the chat, who is in it, the brief, and how it looks. The bar never grows for what it has.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '@sophia/ui'
import { useMedia } from '../../app/useMedia.ts'
import { DOCK } from './dock-words.ts'
import './foot-more.css'

const PHONE = '(max-width: 600px)'
/** What of it takes one somewhere: the bar is as it was behind that. */
const GOES = '.panel-toggles button'

export function FootMore() {
  const phone = useMedia(PHONE) && DOCK.said
  const [open, setOpen] = useState(false)
  const press = useRef<HTMLButtonElement>(null)
  const more = phone && open
  useLayoutEffect(() => {
    const stage = press.current?.closest('.room-stage')
    stage?.toggleAttribute('data-more', more)
    return () => stage?.removeAttribute('data-more')
  }, [more])
  useEffect(() => {
    if (!more) return undefined
    const stage = press.current?.closest('.room-stage')
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      setOpen(false)
      press.current?.focus()
    }
    const goes = (e: Event) => {
      if (e.target instanceof Element && e.target.closest(GOES)) setOpen(false)
    }
    window.addEventListener('keydown', key)
    stage?.addEventListener('click', goes)
    return () => {
      window.removeEventListener('keydown', key)
      stage?.removeEventListener('click', goes)
    }
  }, [more])
  if (!phone) return null
  return (
    <button
      ref={press}
      type="button"
      className="round foot-more"
      aria-label={more ? 'Back to the call’s controls' : 'More of the room'}
      aria-expanded={more}
      onClick={() => setOpen(!open)}
    >
      <Icon name={more ? 'close' : 'more'} />
    </button>
  )
}

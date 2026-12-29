// What stays of what one says to Sophia, opened from beside her name (docs/plans/what-stays.md): that no sound does, whether she
// takes notes, changed with a press, and the ones she took in this call, each with the way to forget it.
import { useLayoutEffect } from 'react'
import { Icon, Tip, usePopover, type Popover } from '@sophia/ui'
import { Forget } from '../mission/MissionNotes.tsx'
import { STAYS, staysLabel } from './stays.ts'
import type { StaysHere } from './use-stays.ts'
import './stays.css'

function NotesSwitch({ stays: { notes, busy, failed, choose } }: { stays: StaysHere }) {
  if (notes === 'never') return null
  const on = notes === 'on'
  return (
    <>
      <button
        type="button"
        className="stays-switch"
        aria-pressed={on}
        aria-label={STAYS.notes}
        aria-disabled={busy || undefined}
        onClick={() => void choose(on ? 'declined' : 'accepted')}
      >
        {staysLabel(notes, 0)}
      </button>
      {failed && <small role="alert">{STAYS.unsure}</small>}
    </>
  )
}

function TheNotes({ stays }: { stays: StaysHere }) {
  const { notes, noted, heard, projectId, identity } = stays
  return (
    <section>
      <header>
        <strong>{STAYS.notes}</strong>
        <NotesSwitch stays={stays} />
      </header>
      <small>{notes === 'never' ? STAYS.never : STAYS.notesAre}</small>
      {noted.length > 0 ? (
        <ul>
          {noted.map((entry) => (
            <li key={entry.id}>
              <span>{entry.text}</span>
              <Forget {...{ entry, projectId, identity }} />
            </li>
          ))}
        </ul>
      ) : (
        heard.exchanges.length > 0 && notes !== 'never' && <small>{STAYS.none}</small>
      )}
    </section>
  )
}

const GAP = 12
/** The card is never over the dock: as much of it as has no room under her name goes up over it. */
function useOverDock({ wrap, panel }: Popover, open: boolean) {
  useLayoutEffect(() => {
    const [card, name] = [panel.current, wrap.current?.parentElement]
    const dock = name?.parentElement?.querySelector('.dock-wrap')
    if (!open || !card || !name || !dock) return undefined
    const place = () => {
      const [top, under] = [dock.getBoundingClientRect().top, name.getBoundingClientRect().bottom]
      const stage = name.parentElement?.getBoundingClientRect().top ?? 0
      card.style.setProperty('--stays-tall', `${String(Math.round(top - stage - 2 * GAP))}px`)
      card.style.setProperty(
        '--stays-up',
        `${String(Math.max(0, Math.round(under + card.offsetHeight + 2 * GAP - top)))}px`,
      )
    }
    const watch = new ResizeObserver(place)
    watch.observe(card)
    place()
    return () => watch.disconnect()
  }, [open, panel, wrap])
}

function TheSound() {
  return (
    <section>
      <strong>{STAYS.sound}</strong>
      <small>{STAYS.google}</small>
    </section>
  )
}

export function WhatStays({ stays }: { stays: StaysHere }) {
  const { open, setOpen, notes, noted } = stays
  const popover = usePopover(open, () => setOpen(false))
  useOverDock(popover, open)
  return (
    <div ref={popover.wrap} className="stays">
      <button
        ref={popover.opener}
        type="button"
        className="stays-open has-tip"
        aria-label={staysLabel(notes, noted.length)}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name={notes === 'on' ? 'notes' : 'notesOff'} size={16} />
        {noted.length > 0 && <span aria-hidden>{noted.length}</span>}
        <Tip label={staysLabel(notes, noted.length)} />
      </button>
      {open && (
        <div
          ref={popover.panel}
          className="stays-card"
          data-noted={noted.length > 0 || undefined}
          role="dialog"
          aria-label={STAYS.title}
          onKeyDown={popover.onKeyDown}
        >
          <h2>{STAYS.title}</h2>
          <TheSound />
          <TheNotes stays={stays} />
          <section>
            <strong>{STAYS.written}</strong>
            <small>{STAYS.writtenIs}</small>
          </section>
        </div>
      )}
    </div>
  )
}

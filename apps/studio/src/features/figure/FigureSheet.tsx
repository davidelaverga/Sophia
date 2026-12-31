// «Your figure» (docs/plans/your-figure.md): a person makes the figure they sit at the table as. They stand in the middle, large
// and alive, and beside them is who they would be with each other thing there is of one part: a hand goes along that line and
// they are each of them in turn. It begins as someone by chance, so nobody is told what they look like, and nothing is kept
// until they say so. It stays on this device until the profile has a place for it, and says so.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { SheetCall } from '../../app/call-in-reach.tsx'
import { useNight } from '../../app/night.ts'
import { useDialog } from '../../app/useDialog.ts'
import type { Gesture } from './gestures.ts'
import { figureOf, keepFigure, useFigures } from './kept.ts'
import { oneAt } from './lineup.ts'
import { lining, type Line } from './lining.ts'
import { anyLook, TOP_COLOURS, type Look } from './look.ts'
import { coloursOf, onOf, optionsOf, PART_NAMES, PARTS, type Part } from './parts.ts'
import { figuresComing, figureStudio, type Studio } from './studio.ts'
import './figure.css'

/** How long one sees that it was kept. */
const SAVES = 1050
const OPENS = 460

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** It opens out of what was pressed, where that is one of the page's pieces, and goes back to it. */
function useOpens(panel: RefObject<HTMLElement | null>) {
  const from = useRef<Element | null>(null)
  const cut = () => {
    const [el, at] = [panel.current, from.current?.isConnected ? from.current.getBoundingClientRect() : null]
    if (!el || !at || at.width === 0) return null
    const { innerWidth: w, innerHeight: h } = window
    return `inset(${String(at.top)}px ${String(w - at.right)}px ${String(h - at.bottom)}px ${String(at.left)}px round 34px)`
  }
  const moves = (back: boolean) => {
    const small = cut()
    const ways = small
      ? [{ clipPath: small }, { clipPath: 'inset(0px 0px 0px 0px round 0px)' }]
      : [{ opacity: 0 }, { opacity: 1 }]
    return panel.current?.animate(back ? ways.toReversed() : ways, {
      duration: back ? OPENS * 0.7 : OPENS,
      easing: 'cubic-bezier(0.3, 0.8, 0.2, 1)',
      fill: back ? 'both' : 'none',
    })
  }
  useLayoutEffect(() => {
    from.current = document.activeElement?.closest('[data-opens]') ?? null
    if (!calm()) moves(false)
    // It opens once.
  }, []) // oxlint-disable-line react-hooks/exhaustive-deps
  return (then: () => void) => {
    const goes = calm() ? undefined : moves(true)
    if (goes) goes.onfinish = then
    else then()
  }
}

interface LineProps {
  studio: Studio
  part: Part
  look: Look
  wear: (part: Partial<Look>) => void
  line: RefObject<Line | null>
}

const STEPS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/** Everyone they could be by this part of them. */
function Everyone({ studio, part, look, wear, line }: LineProps) {
  const box = useRef<HTMLDivElement>(null)
  const options = optionsOf(part)
  const at = onOf(part, look)
  const looks = useMemo(() => options.map(({ wears }) => ({ ...look, ...wears })), [options, look])
  const now = useRef({ looks, at, wear, options })
  useLayoutEffect(() => {
    now.current = { looks, at, wear, options }
    line.current?.be(looks, at)
  })
  useLayoutEffect(() => {
    if (!box.current) return undefined
    const is = lining(box.current, now.current, {
      studio,
      onNear: (i) => now.current.wear(now.current.options[i]?.wears ?? {}),
    })
    line.current = is
    return () => {
      is.stop()
      line.current = null
    }
  }, [studio, line])
  const key = (e: KeyboardEvent) => {
    const step = STEPS[e.key]
    if (step === undefined) return
    e.preventDefault()
    const next = oneAt(at + step, options.length)
    wear(options[next]?.wears ?? {})
    box.current?.querySelectorAll<HTMLElement>('[data-one]')[next]?.focus()
  }
  return (
    <div ref={box} className="fit-line" role="radiogroup" aria-label={PART_NAMES[part]} onKeyDown={key}>
      {options.map(({ key: one, name, wears }, i) => (
        <button
          key={one}
          type="button"
          role="radio"
          data-one
          aria-checked={i === at}
          aria-label={name}
          tabIndex={i === at ? 0 : -1}
          onClick={() => wear(wears)}
        >
          <canvas aria-hidden />
        </button>
      ))}
    </div>
  )
}

/** What they have of it, by its name; and the colours that comes in. */
function Colouring({ part, look, wear }: Pick<LineProps, 'part' | 'look' | 'wear'>) {
  const colours = coloursOf(part, look)
  const has = optionsOf(part)[onOf(part, look)]
  return (
    <div className="fit-has">
      <p key={has?.key}>{has?.said ? has.name : ''}</p>
      {colours && (
        <div className="fit-colours" role="group" aria-label={colours.name}>
          {colours.all.map((colour, i) => (
            <button
              key={colour}
              type="button"
              style={{ ['--swatch' as string]: colour }}
              aria-label={`${colours.name} ${String(i + 1)} of ${String(colours.all.length)}`}
              aria-pressed={look[colours.of] === i}
              onClick={() => wear({ [colours.of]: i })}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function Tabs({ part, onPart }: { part: Part; onPart: (part: Part) => void }) {
  return (
    <div
      className="fit-parts"
      role="group"
      aria-label="What to change"
      style={{ ['--on' as string]: PARTS.indexOf(part) }}
    >
      {PARTS.map((one) => (
        <button key={one} type="button" aria-pressed={one === part} onClick={() => onPart(one)}>
          {PART_NAMES[one]}
        </button>
      ))}
    </div>
  )
}

interface FittingProps {
  studio: Studio
  had: Look | null
  look: Look
  setLook: (change: (was: Look) => Look) => void
  /** Kept as they are, or put away; and then it goes. */
  onKeep: (look: Look | null, after: number) => void
}

function Fitting({ studio, had, look, setLook, onKeep }: FittingProps) {
  const [part, setPart] = useState<Part>('hair')
  const line = useRef<Line | null>(null)
  const wear = (what: Partial<Look>) => setLook((was) => ({ ...was, ...what }))
  const does = (gesture: Gesture) => line.current?.does(gesture)
  return (
    <>
      <Everyone key={part} {...{ studio, part, look, wear, line }} />
      <div className="fit-foot">
        <Colouring {...{ part, look, wear }} />
        <Tabs part={part} onPart={setPart} />
        <div className="fit-acts">
          <button
            type="button"
            onClick={() => {
              setLook(() => anyLook(Math.random))
              does('leap')
            }}
          >
            Surprise me
          </button>
          {had && (
            <button type="button" onClick={() => onKeep(null, 0)}>
              Be a light again
            </button>
          )}
          <button
            type="button"
            className="fit-save"
            onClick={() => {
              does('hello')
              onKeep(look, SAVES)
            }}
          >
            Save
          </button>
        </div>
      </div>
    </>
  )
}

/** `person`: whose it is, by the id the room knows them by. */
export function FigureSheet({ person, onClose }: { person: string; onClose: () => void }) {
  const [had] = useState(() => figureOf(person))
  const [look, setLook] = useState<Look>(() => had ?? anyLook(Math.random))
  const panel = useRef<HTMLDivElement>(null)
  const leave = useOpens(panel)
  const goes = useRef<ReturnType<typeof setTimeout>>(undefined)
  const close = () => {
    clearTimeout(goes.current)
    leave(onClose)
  }
  useDialog(panel, close)
  useEffect(() => () => clearTimeout(goes.current), [])
  useFigures()
  const studio = figureStudio()
  const night = useNight()
  const keep = (next: Look | null, after: number) => {
    keepFigure(person, next)
    goes.current = setTimeout(close, calm() ? 0 : after)
  }
  return createPortal(
    <div
      ref={panel}
      className="fit"
      role="dialog"
      aria-modal
      aria-labelledby="figure-title"
      tabIndex={-1}
      data-evening={night || undefined}
      style={{ ['--of' as string]: TOP_COLOURS[look.colour] }}
    >
      <header>
        <h2 id="figure-title">Your figure</h2>
        <p>Everyone in your calls sees you like this. It’s kept on this device.</p>
        <button type="button" aria-label="Close" onClick={close}>
          <svg viewBox="0 0 16 16" aria-hidden>
            <path d="m4 4 8 8M12 4l-8 8" />
          </svg>
        </button>
        <SheetCall />
      </header>
      {studio ? (
        <Fitting {...{ studio, had, look, setLook }} onKeep={keep} />
      ) : (
        <p className="fit-none" role="status">
          {figuresComing() ? 'Getting the figures ready…' : 'Figures can’t be drawn on this device.'}
        </p>
      )}
    </div>,
    document.body,
  )
}

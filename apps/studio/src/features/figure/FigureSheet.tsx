// «Your figure» (docs/plans/table-figures.md): a person makes the figure they sit at the table as, from a few choices, each
// shown on themselves as they are so far. It begins as someone by chance, so nobody is told what they look like, and
// nothing is kept until they say so. It stays on this device until the profile has a place for it, and says so.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button } from '@sophia/ui'
import { Sheet } from '../../app/Sheet.tsx'
import { AT_REST, born, live, samePose } from './alive.ts'
import { figureOf, keepFigure } from './kept.ts'
import { anyLook, GLASSES, HAIRS, headColours, SKINS, TOP_COLOURS, TOPS, type Look } from './look.ts'
import { figureStudio } from './studio.ts'
import './figure.css'

const HAIR_NAMES: Record<Look['hair'], string> = {
  none: 'No hair',
  crop: 'Short',
  part: 'Side part',
  bob: 'Bob',
  curls: 'Curls',
  bun: 'Bun',
  long: 'Long',
  scarf: 'Headscarf',
}
const TOP_NAMES: Record<Look['top'], string> = { crew: 'T-shirt', roll: 'Roll neck', hood: 'Hoodie', blazer: 'Blazer' }
const GLASSES_NAMES: Record<Look['glasses'], string> = { none: 'No glasses', round: 'Round', square: 'Square' }

/** How far it turns after the pointer, and how far away that is felt, in its own sizes. */
const FOLLOWS = { yaw: 0.55, pitch: 0.24 }
const DOTS = 2
const PACE = 32

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const within = (n: number) => Math.min(1, Math.max(-1, n))

function sized(canvas: HTMLCanvasElement) {
  const size = Math.round(canvas.offsetWidth * Math.min(DOTS, window.devicePixelRatio || 1))
  if (canvas.width !== size) Object.assign(canvas, { width: size, height: size })
}

/** The figure so far, large: it looks at the pointer and blinks. */
function Hero({ look }: { look: Look }) {
  const place = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const [canvas, studio] = [place.current, figureStudio()]
    if (!canvas || !studio) return undefined
    sized(canvas)
    const to = { yaw: 0, pitch: 0, loud: null, hand: false }
    let [is, last, frame] = [born(performance.now(), Math.random), performance.now(), 0]
    studio.draw(canvas, look, AT_REST)
    if (calm() || studio.slow()) return undefined
    const follow = (e: PointerEvent) => {
      const { left, top, width } = canvas.getBoundingClientRect()
      to.yaw = within((e.clientX - left - width / 2) / width) * FOLLOWS.yaw
      to.pitch = within((e.clientY - top - width * 0.45) / width) * FOLLOWS.pitch
    }
    const step = (now: number) => {
      frame = requestAnimationFrame(step)
      if (now - last < PACE) return
      const was = is
      is = live(was, to, now, now - last, Math.random)
      last = now
      if (!samePose(was.pose, is.pose)) studio.draw(canvas, look, is.pose)
    }
    window.addEventListener('pointermove', follow)
    frame = requestAnimationFrame(step)
    return () => {
      window.removeEventListener('pointermove', follow)
      cancelAnimationFrame(frame)
    }
  }, [look])
  return <canvas ref={place} className="figure-hero" role="img" aria-label="Your figure so far" />
}

/** A choice, shown on the person as they are so far. */
function Shown({ look }: { look: Look }) {
  const place = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    if (!place.current) return
    sized(place.current)
    figureStudio()?.draw(place.current, look, AT_REST)
  }, [look])
  return <canvas ref={place} aria-hidden />
}

const Group = ({ name, children }: { name: string; children: ReactNode }) => (
  <fieldset className="figure-group">
    <legend>{name}</legend>
    <div>{children}</div>
  </fieldset>
)

interface PicksProps {
  look: Look
  choose: (part: Partial<Look>) => void
}

function Swatches(
  props: PicksProps & { name: string; part: 'skin' | 'hairColour' | 'colour'; all: readonly string[] },
) {
  const { look, choose, name, part, all } = props
  return (
    <Group name={name}>
      {all.map((colour, i) => (
        <button
          key={colour}
          type="button"
          className="figure-swatch"
          style={{ ['--swatch' as string]: colour }}
          aria-label={`${name} ${String(i + 1)} of ${String(all.length)}`}
          aria-pressed={look[part] === i}
          onClick={() => choose({ [part]: i })}
        />
      ))}
    </Group>
  )
}

/** Each of these as the person would be with it: a new look only when they are someone else besides. */
function useEach<T extends string>(look: Look, all: readonly T[], wearing: (one: T) => Partial<Look>) {
  // The list and what it changes are the same for as long as the sheet is open.
  return useMemo(() => all.map((one) => ({ one, as: { ...look, ...wearing(one) } })), [look]) // oxlint-disable-line react-hooks/exhaustive-deps
}

function Pick({ name, on, as, onPick }: { name: string; on: boolean; as: Look; onPick: () => void }) {
  return (
    <button type="button" className="figure-pick" aria-label={name} aria-pressed={on} onClick={onPick}>
      <Shown look={as} />
    </button>
  )
}

function Picks({ look, choose }: PicksProps) {
  const hairs = useEach(look, HAIRS, (hair) => ({ hair }))
  const tops = useEach(look, TOPS, (top) => ({ top }))
  const glasses = useEach(look, GLASSES, (one) => ({ glasses: one }))
  return (
    <>
      <Swatches name="Skin" part="skin" all={SKINS} {...{ look, choose }} />
      <Group name="Hair">
        {hairs.map(({ one, as }) => (
          <Pick key={one} name={HAIR_NAMES[one]} on={look.hair === one} as={as} onPick={() => choose({ hair: one })} />
        ))}
      </Group>
      <Swatches
        name={look.hair === 'scarf' ? 'Headscarf color' : 'Hair color'}
        part="hairColour"
        all={headColours(look.hair)}
        {...{ look, choose }}
      />
      <Group name="Clothes">
        {tops.map(({ one, as }) => (
          <Pick key={one} name={TOP_NAMES[one]} on={look.top === one} as={as} onPick={() => choose({ top: one })} />
        ))}
      </Group>
      <Swatches name="Clothes color" part="colour" all={TOP_COLOURS} {...{ look, choose }} />
      <Group name="Glasses and beard">
        {glasses.map(({ one, as }) => (
          <Pick
            key={one}
            name={GLASSES_NAMES[one]}
            on={look.glasses === one}
            as={as}
            onPick={() => choose({ glasses: one })}
          />
        ))}
        <Button aria-pressed={look.beard} onClick={() => choose({ beard: !look.beard })}>
          Beard
        </Button>
      </Group>
    </>
  )
}

/** `person`: whose it is, by the id the room knows them by. */
export function FigureSheet({ person, onClose }: { person: string; onClose: () => void }) {
  const [had] = useState(() => figureOf(person))
  const [look, setLook] = useState<Look>(() => had ?? anyLook(Math.random))
  const keep = (next: Look | null) => {
    keepFigure(person, next)
    onClose()
  }
  if (!figureStudio())
    return (
      <Sheet id="figure-title" title="Your figure" onClose={onClose}>
        <p className="role-note">Figures can’t be drawn on this device.</p>
      </Sheet>
    )
  return (
    <Sheet id="figure-title" title="Your figure" className="figure-sheet" onClose={onClose}>
      <Hero look={look} />
      <p className="role-note">
        You sit at the table as this. Kept on this device for now: others still see your light.
      </p>
      <Picks look={look} choose={(part) => setLook((was) => ({ ...was, ...part }))} />
      <div className="figure-acts">
        <Button onClick={() => setLook(anyLook(Math.random))}>Someone else</Button>
        {had && <Button onClick={() => keep(null)}>Be a light again</Button>}
        <Button kind="primary" onClick={() => keep(look)}>
          Save
        </Button>
      </div>
    </Sheet>
  )
}

// Out of her own place (docs/plans/sophia-in-projects.md): she goes to something on the page she tells of, and back, on springs; there is one of her, so her
// place is empty meanwhile. Whoever tells what she speaks of says where that is, each time she is drawn; and the room has her light where she is.
import { Springs } from '../../../app/spring.ts'
import type { Stands } from './presence.ts'

type Where = () => Stands | null
let where: Where | null = null
/** `is` says where on the page she is wanted, or null for her own place; until what is returned is called. */
export function goesOut(is: Where): () => void {
  where = is
  return () => {
    if (where === is) where = null
  }
}

let at: Stands | null = null
const told = new Set<() => void>()
/** Where on the page she is, while she isn't at her own place. */
export const outAt = (): Stands | null => at
/** Told as she goes, and once she is back. */
export function onOut(tell: () => void): () => void {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}
/** Nearer than that, nothing she lights is any other. */
const NEAR = 0.6
function puts(next: Stands | null): void {
  const same =
    at && next ? Math.hypot(at.x - next.x, at.y - next.y) < NEAR && Math.abs(at.r - next.r) < NEAR : at === next
  if (same) return
  at = next
  for (const tell of told) tell()
}

/** As calm as she goes on Home: there in some 0.9 s, and hardly past it. */
const GOES = { stiff: 54, slows: 13.8 }
/** So near her own place, she is there. */
const HOME = 1.5

/** One place of hers: where she stands as she is drawn there, in its own pixels. */
export class Out {
  private goes: Springs<'x' | 'y' | 'r'> | null = null

  /** `own`: where her own place has her. `box`: where that place is on the page. `comes`: she is on her way to it from another, and goes out from there. */
  step(own: Stands, box: () => DOMRect, dt: number, comes: boolean): Stands {
    const to = where?.() ?? null
    if (!this.goes && (!to || comes)) return own
    const { x: left, y: top } = box()
    const home = { x: own.x + left, y: own.y + top, r: own.r }
    this.goes ??= new Springs({ ...home }, GOES.stiff, GOES.slows)
    this.goes.to({ ...(to ?? home) })
    this.goes.step(dt)
    const now = { x: this.goes.get('x'), y: this.goes.get('y'), r: this.goes.get('r') }
    if (!to && Math.hypot(now.x - home.x, now.y - home.y) < HOME) {
      this.goes = null
      puts(null)
      return own
    }
    puts(now)
    return { x: now.x - left, y: now.y - top, r: now.r }
  }
  get isOut(): boolean {
    return this.goes !== null
  }
  /** Her place isn't there any more. */
  ends(): void {
    if (this.goes) puts(null)
    this.goes = null
  }
}

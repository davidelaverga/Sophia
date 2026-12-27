// Who keeps a tile in the room past a few people (docs/plans/room-tiles-overflow.md): a fixed number of tiles, the
// rest as «+N». The floor, the one showing a screen, whoever speaks now and you keep one; then whoever spoke most
// recently; then the order people came in. The tiles kept stay in that order, so they move only when someone speaks,
// takes the floor or starts showing.

/** Tiles for people beside a shown screen or report (Sophia's is her own). */
export const STRIP_TILES = 4
/** Tiles for people in the gallery. */
export const GALLERY_TILES = 8

/**
 * The tiles people get: the strip's or the gallery's, less the one «Your tile is hidden» holds where your tile was
 * (room-basics.md), so hiding your tile never adds one (Codex P2 on #380).
 */
export const peopleTiles = (strip: boolean, selfHidden: boolean, gallery = GALLERY_TILES) =>
  (strip ? STRIP_TILES : gallery) - (selfHidden ? 1 : 0)

/** A tile's shape, and what is between two. */
const TILE = { shape: 1.6, gap: 10 }
/** As many across and down as leave `count` of them largest in so much room. */
export function gridFor(
  count: number,
  { w, h }: { w: number; h: number },
): { cols: number; rows: number; wide: number } {
  let best = { cols: 1, rows: Math.max(1, count), wide: 0 }
  for (let cols = 1; cols <= Math.max(1, count); cols += 1) {
    const rows = Math.ceil(count / cols)
    const across = (w - (cols - 1) * TILE.gap) / cols
    const down = ((h - (rows - 1) * TILE.gap) / rows) * TILE.shape
    const wide = Math.min(across, down)
    if (wide > best.wide + 0.5) best = { cols, rows, wide }
  }
  return best
}
/** As small as a face is still seen in it; and the most there are, for every camera is one more to be drawn. */
const LEAST = { wide: 168, phone: 150 }
export const MOST_FACES = 24
/** How many people have a tile where there is so much room, with one kept for Sophia's. */
export function facesIn(room: { w: number; h: number }, most = MOST_FACES): number {
  const least = room.w <= 600 ? LEAST.phone : LEAST.wide
  let count = GALLERY_TILES + 1
  while (count <= most && gridFor(count + 1, room).wide >= least) count += 1
  return count - 1
}

interface Person {
  identity: string
  speaking: boolean
  local: boolean
}

export interface TileOrder {
  /** Who holds the floor, by identity. */
  floor: string | null
  /** Who shows their screen, by identity. */
  showing: string | null
  /** When each spoke last (any clock, as long as it is the same one). */
  spokeAt: ReadonlyMap<string, number>
  /** Identities in the order they came (`arrivalOrder`); absent, the order of the list. */
  arrived?: readonly string[]
  /** Whom this viewer pinned (room-pin-fullscreen.md): they keep a tile before anyone. */
  pinned?: string | null
}

/**
 * Identities in the order people came: by when they joined, as LiveKit says, since its list's order isn't the same for
 * every viewer or after a reconnect. Unknown last; ties by identity, so every viewer keeps the same tiles.
 */
export function arrivalOrder(people: readonly { identity: string; joinedAt?: number }[]): string[] {
  return people
    .toSorted((a, b) => (a.joinedAt ?? Infinity) - (b.joinedAt ?? Infinity) || a.identity.localeCompare(b.identity))
    .map((p) => p.identity)
}

/** What keeps a tile first: lower goes first. */
function standing(p: Person, order: TileOrder): number {
  if (p.identity === order.pinned) return -1
  if (p.identity === order.floor) return 0
  if (p.identity === order.showing) return 1
  if (p.speaking) return 2
  return p.local ? 3 : 4
}

/** The people with a tile (in the order they came) and the rest, «+N»; past `cap`, one tile goes to «+N». */
export function tilesFor<P extends Person>(people: readonly P[], order: TileOrder, cap: number) {
  if (people.length <= cap) return { shown: [...people], more: [] as P[] }
  const came = new Map((order.arrived ?? people.map((p) => p.identity)).map((identity, i) => [identity, i]))
  const ranked = people
    .map((p) => ({
      p,
      came: came.get(p.identity) ?? Infinity,
      standing: standing(p, order),
      spoke: order.spokeAt.get(p.identity) ?? -1,
    }))
    .toSorted((a, b) => a.standing - b.standing || b.spoke - a.spoke || a.came - b.came)
  const kept = new Set(ranked.slice(0, cap - 1).map((r) => r.p.identity))
  return {
    shown: people.filter((p) => kept.has(p.identity)),
    more: people.filter((p) => !kept.has(p.identity)),
  }
}

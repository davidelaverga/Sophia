// The map flag (docs/plans/project-map.md): a project's Map view and the room behind every section, only when the build
// sets VITE_SOPHIA_MAP=1 and this person has the pilot on (next.ts): its room is the pilot's, so with `?next=off` there is
// neither. Whoever mounts a chunk of it says both in place (`VITE_SOPHIA_MAP === '1' && NEXT`): the build's own constant
// first, so without it the bundler drops the import. A prototype: what it draws is served today (the snapshot, the work
// board, a report's sources), but asking Sophia from it and following her as she reads are proposed reads
// (docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md, requests 12 and 13), so only the pilot's fixture page sets the flag.
// import.meta.env exists only under Vite; unit tests import this module under plain Node.
import { NEXT } from './next.ts'

const env = (import.meta as { env?: Partial<ImportMetaEnv> }).env

export const MAP = env?.VITE_SOPHIA_MAP === '1' && NEXT

/** The sections of a project that are orders of its one canvas (features/map/arrange.ts). */
const ORDERS = ['map', 'goals', 'work', 'knowledge', 'updates'] as const
export type Order = (typeof ORDERS)[number]

export const isOrder = (view: string): view is Order => (ORDERS as readonly string[]).includes(view)

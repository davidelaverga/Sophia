// The map flag (docs/plans/project-map.md): a project's Map view, only when the build sets VITE_SOPHIA_MAP=1. A
// prototype: what it draws is served today (the snapshot, the work board, a report's sources), but asking Sophia from it
// and following her as she reads are proposed reads (docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md, requests 12 and
// 13), so only the pilot's fixture page sets the flag. import.meta.env exists only under Vite; unit tests import this
// module under plain Node.
const env = (import.meta as { env?: Partial<ImportMetaEnv> }).env

export const MAP = env?.VITE_SOPHIA_MAP === '1'

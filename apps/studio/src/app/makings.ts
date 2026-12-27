// The makings flag (docs/plans/made-on-the-board.md): what Sophia makes for the project is made on the board of its room, only when the
// build sets VITE_SOPHIA_MAKINGS=1. The routes behind it are proposed and served by no API yet (docs/coordination/VIOLET-PILOT/
// BACKEND_REQUESTS.md, request 14): only the pilot's fixture page sets the flag.
const env = (import.meta as { env?: Partial<ImportMetaEnv> }).env

export const MAKINGS = env?.VITE_SOPHIA_MAKINGS === '1'

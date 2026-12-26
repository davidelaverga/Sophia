// The live sources flag (docs/plans/research-live-sources.md): a research card lists each search and each page as Sophia
// opens it, only when the build sets VITE_SOPHIA_LIVE_SOURCES=1. The read behind it is proposed and served by no API yet
// (docs/coordination/VIOLET-PILOT/BACKEND_REQUESTS.md, request 12): only the pilot's fixture page sets the flag. Without
// it the card is as it was. import.meta.env exists only under Vite; unit tests import this module under plain Node.
const env = (import.meta as { env?: Partial<ImportMetaEnv> }).env

export const LIVE_SOURCES = env?.VITE_SOPHIA_LIVE_SOURCES === '1'

// The flag for asking Sophia from the map and following her there (docs/plans/project-map.md): a research begins with the question, only
// when the build sets VITE_SOPHIA_MAP_ASK=1. The route behind it is proposed and served by no API yet (docs/coordination/VIOLET-PILOT/
// BACKEND_REQUESTS.md, request 13): only the pilot's fixture page sets the flag. Without it the question is taken to the room, where she can
// be asked today. import.meta.env exists only under Vite; unit tests import this module under plain Node.
const env = (import.meta as { env?: Partial<ImportMetaEnv> }).env

export const MAP_ASK = env?.VITE_SOPHIA_MAP_ASK === '1'

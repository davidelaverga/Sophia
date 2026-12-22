// What the place that holds a person's projects is called in every bar and sentence. With the map on, the whole app is one
// room, and says it as Home does (next/home/mount-view.ts); without it, as it always has.
// import.meta.env exists only under Vite; unit tests import this module under plain Node.
const env = (import.meta as { env?: Partial<ImportMetaEnv> }).env

export const WORK_PLACE = env?.VITE_SOPHIA_MAP === '1' ? 'Projects' : 'Work'

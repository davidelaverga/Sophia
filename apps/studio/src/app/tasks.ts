// The Tasks workspace uses the project's A39 task routes and generated parsers. Set VITE_SOPHIA_TASKS=1 after
// migration 0074 and deployment of the A39 routes (docs/handoffs/FND-C5-HUMAN-TASKS-attempt-1.md). The vision flag is
// separate. import.meta.env exists under Vite; unit tests also import this module under plain Node.
const env = (import.meta as { env?: Partial<ImportMetaEnv> }).env

export const TASKS = env?.VITE_SOPHIA_TASKS === '1'

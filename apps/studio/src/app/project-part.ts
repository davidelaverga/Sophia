// A project's screen as a chunk of its own (docs/plans/home-lighter.md): Home is drawn without it, and it is had as soon as Home is quiet, so a press on a
// project finds it here. Opened at a project's own address it comes beside the signed-in app (signed-in-load.ts).
import { atOnce } from '../features/studio/at-once.tsx'

export const projectPart = atOnce(async () => (await import('../features/studio/ProjectShell.tsx')).ProjectShell)

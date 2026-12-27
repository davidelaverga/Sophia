// zod reads without writing code as it goes: the page's own policy (vercel.json) lets nothing do that, and would say so each time. It is told
// before anything has it read, so this is what catalog.ts takes first.
import { config } from 'zod'

export const READS = config({ jitless: true })

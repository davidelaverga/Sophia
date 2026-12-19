import { CREATIVE_FLOW_RESEARCH_EXPLORE } from '../../app/native-resources.ts'

export const NATIVE_INTERACTIVE =
  import.meta.env.VITE_SOPHIA_NATIVE_INTERACTIVE === '1' &&
  import.meta.env.VITE_SOPHIA_MANAGED_EXPLORE === '1' &&
  Boolean(import.meta.env.VITE_SOPHIA_PREVIEW_ORIGIN)

export const SOURCED_B1 = NATIVE_INTERACTIVE && CREATIVE_FLOW_RESEARCH_EXPLORE

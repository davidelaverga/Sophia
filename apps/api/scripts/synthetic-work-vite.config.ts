// The isolated Work launcher passes a small process environment. Vite must not supplement it from the checkout.
import studioConfig from '../../studio/vite.config.ts'

export default { ...studioConfig, envDir: false as const }

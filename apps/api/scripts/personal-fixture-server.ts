import { registerHooks } from 'node:module'

// This executable imports the normal API entry point with just its Personal composer supplied by the test fixture.
const server = new URL('../src/server.ts', import.meta.url)
const fixture = new URL('./personal-fixture-companion.ts', import.meta.url)
const hook = registerHooks({
  resolve(specifier, context, next) {
    return specifier === './companion-config.ts' && context.parentURL === server.href
      ? { url: fixture.href, shortCircuit: true }
      : next(specifier, context)
  },
})
try {
  await import(server.href)
} finally {
  hook.deregister()
}

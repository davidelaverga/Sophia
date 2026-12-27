import type { Plugin } from 'vite'

/**
 * Says on the page itself that this build has the pilot's way in (docs/plans/one-moment.md): public/entry.js is no part of the
 * build, and paints its ground before the app is here only where the app then goes on from it (src/app/way.ts). It is read where
 * the app's own flags are, the process or a .env file, so the two never differ.
 */
export const wayInPage = (): Plugin => {
  let has = false
  return {
    name: 'sophia-way-in-page',
    configResolved: ({ env }) => {
      has = env['VITE_SOPHIA_NEXT'] === '1' && env['VITE_SOPHIA_MAP'] === '1'
    },
    transformIndexHtml: (html) => (has ? html.replace('<html lang="en">', '<html lang="en" data-way-in="1">') : html),
  }
}

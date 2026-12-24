import type { Plugin } from 'vite'

/**
 * Says on the page itself that this build has the pilot's way in (docs/plans/one-moment.md): public/entry.js is no part of the
 * build, and paints its ground before the app is here only where the app then goes on from it (src/app/way.ts).
 */
export const wayInPage = (): Plugin => ({
  name: 'sophia-way-in-page',
  transformIndexHtml: (html) =>
    process.env.VITE_SOPHIA_NEXT === '1' && process.env.VITE_SOPHIA_MAP === '1'
      ? html.replace('<html lang="en">', '<html lang="en" data-way-in="1">')
      : html,
})

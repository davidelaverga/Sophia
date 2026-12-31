// The person's own table with a service of results behind it (`fx=map,self=results`, docs/plans/results-from-a-service.md): the page's own code (next/self/results), over HTTP. On
// the fixture page the service is the preview's (vite.next.config.ts) and has the samples of fixtures/records; `table=<name>` is another table, with samples of its own. In the live
// program it is live/server.mjs's, and has what the board really made.
import { joinsResults } from '../src/next/self/results/joins.ts'
import { resultsOver } from '../src/next/self/results/over-http.ts'

const asks: typeof fetch = (what, init) => (window.sophiaLiveFetch ?? window.fetch)(what, init)

export function startResults(fx: ReadonlySet<string>): void {
  const table = [...fx].find((one) => one.startsWith('table='))?.slice('table='.length)
  const base = table ? `/results/${table}` : '/results'
  // What the board made is checked and repaired on its own page: here nobody would hear it.
  const mends = window.sophiaLiveFetch === undefined
  joinsResults(
    resultsOver({ base, fetch: asks, mends }),
    import.meta.env.VITE_SOPHIA_PREVIEW_ORIGIN ?? window.location.origin,
  )
}

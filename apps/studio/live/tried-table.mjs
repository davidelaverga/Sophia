// A service of results (results.mjs) that a test can have say something, or not answer: what the preview serves at `/results/<table>/` (vite.next.config.ts).
import { ResultsService } from './results.mjs'

const asJson = (res, status, body) =>
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body))

export class TriedTable {
  mended = []
  isAway = false
  constructor(records) {
    this.service = new ResultsService({ mends: (is) => this.mended.push(is) })
    for (const one of records) this.service.puts(one)
  }
  async handles(req, res, path) {
    if (path === '/try') return asJson(res, 200, this.tries(req.method === 'POST' ? JSON.parse(await textOf(req)) : {}))
    if (this.isAway) return res.writeHead(503).end()
    if (!(await this.service.handles(req, res, path))) res.writeHead(404).end()
  }
  /** Does what is asked, and says what it was told until now. */
  tries({ only, puts, throws, raw, goals, away }) {
    if (only) for (const id of [...this.service.all.keys()]) if (!only.includes(id)) this.service.throws(id)
    if (puts) this.service.puts(puts)
    if (throws) this.service.throws(throws)
    if (raw) this.service.says(raw)
    if (goals) this.service.goes(goals.goals, goals.events)
    if (away !== undefined) this.isAway = away
    if (away) for (const one of this.service.followers) one.end()
    const { told, all } = this.service
    return { told, mended: this.mended, records: Object.fromEntries([...all].map(([id, { record }]) => [id, record])) }
  }
}
async function textOf(req) {
  let text = ''
  for await (const some of req) text += some
  return text
}

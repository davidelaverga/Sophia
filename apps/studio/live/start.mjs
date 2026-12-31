// Both programs at once, on one's own computer: the one that builds, designs and explains (prototypes/board, or where SOPHIA_BOARD says), and the
// one of the live space, which serves the page. The key is read from the environment, handed to these two, and kept nowhere. Ended with Ctrl+C.
//   OPENAI_API_KEY=... node live/start.mjs        on Windows start.cmd, which asks for the key in a window
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, watch } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { triesKey } from './openai-key.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const studio = resolve(here, '..')
const board = process.env.SOPHIA_BOARD ?? resolve(studio, '../../prototypes/board')
const ADDRESS = 'http://localhost:4762'
const isWindows = process.platform === 'win32'
const ends = (why) => {
  console.error(why)
  process.exit(1)
}

const { takes, says } = await triesKey((process.env.OPENAI_API_KEY ?? '').trim())
console.log(says)
if (takes === 'no') process.exit(2)

if (!existsSync(join(here, 'page', 'live.html'))) {
  console.log('Building the page, once…')
  const vite = join(studio, 'node_modules', 'vite', 'bin', 'vite.js')
  const built = spawnSync(process.execPath, [vite, 'build', '--config', 'vite.live.config.ts'], { cwd: studio })
  if (built.status !== 0) ends(`The page could not be built.\n${String(built.stderr)}`)
}
/** Where a browser is on Windows; elsewhere the board finds it by itself. */
const CHROMES = ['ProgramFiles', 'ProgramFiles(x86)', 'LocalAppData'].flatMap((root) =>
  ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'].map((at) =>
    join(process.env[root] ?? 'C:/', at),
  ),
)
const chrome = process.env.CHROME_PATH ?? (isWindows ? CHROMES.find((at) => existsSync(at)) : undefined)
const env = { ...process.env, SOPHIA_BOARD: board, ...(chrome && { CHROME_PATH: chrome }) }
/** Each program with what it may spend. What it says goes on to whoever started it, and how much was spent is read from there. */
class Program {
  child = null
  spent = 0
  constructor(cwd, port, limit) {
    Object.assign(this, { cwd, port, limit })
  }
  /** Begun again it goes on with what is left: a new start is no new purse. */
  begins() {
    const left = Math.max(0.01, this.limit - this.spent)
    const before = this.spent
    const more = { ...(this.port && { PORT: this.port }), LIMIT: left.toFixed(2) }
    this.child = spawn(process.execPath, ['server.mjs'], {
      cwd: this.cwd,
      stdio: ['ignore', 'pipe', 'inherit'],
      env: { ...env, ...more },
    })
    this.child.stdout.on('data', (some) => {
      process.stdout.write(some)
      for (const [, total] of String(some).matchAll(/total \$([\d.]+)/gu)) this.spent = before + Number(total)
    })
    this.child.on('exit', () => this.isOver?.())
  }
  /** Ended, it says so once its port is free. */
  ends() {
    return new Promise((done) => {
      this.isOver = done
      this.child.kill()
    })
  }
}
// The parts it is made of are built there once (its README), and not kept in this repository.
const isBoard = existsSync(join(board, 'public', 'tell.js'))
if (!isBoard) console.log(`Without ${board}: she can talk, write and plan, and not build or explain.`)
const all = [
  new Program(here, null, Number(process.env.LIMIT ?? 2)),
  ...(isBoard ? [new Program(board, '4761', Number(process.env.BOARD_LIMIT ?? 4))] : []),
]
const stops = () => {
  for (const one of all) one.child?.kill()
  process.exit(0)
}
const begins = () => {
  for (const one of all) {
    one.isOver = stops
    one.begins()
  }
}
begins()
for (const how of ['SIGINT', 'SIGTERM']) process.on(how, stops)

/** Whoever works on the programs has them begun again by touching this file: the key is asked for once, and what they may spend stays the same. */
const AGAIN = join(here, 'runs', 'again')
mkdirSync(dirname(AGAIN), { recursive: true })
let isBeginning = false
watch(dirname(AGAIN), async (_, name) => {
  if (name !== 'again' || isBeginning) return
  isBeginning = true
  await Promise.all(all.map((one) => one.ends()))
  console.log(`Begun again. Spent until now: $${all.reduce((sum, { spent }) => sum + spent, 0).toFixed(3)}`)
  begins()
  setTimeout(() => (isBeginning = false), 1000)
})

const isUp = () =>
  fetch(ADDRESS).then(
    () => true,
    () => false,
  )
for (let i = 0; i < 60 && !(await isUp()); i += 1) await new Promise((done) => setTimeout(done, 250))
if (process.env.OPENS !== 'no') {
  const [opens, ...more] = isWindows
    ? ['cmd', '/c', 'start', '', ADDRESS]
    : [process.platform === 'darwin' ? 'open' : 'xdg-open', ADDRESS]
  spawn(opens, more, { stdio: 'ignore' }).on('error', () => console.log(`Open ${ADDRESS}`))
}

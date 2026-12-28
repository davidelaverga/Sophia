// Both programs at once, on one's own computer: the one that builds, designs and explains (prototypes/board, or where SOPHIA_BOARD says), and the
// one of the live space, which serves the page. The key is read from the environment, handed to these two, and kept nowhere. Ended with Ctrl+C.
//   OPENAI_API_KEY=... node live/start.mjs        on Windows start.cmd, which asks for the key in a window
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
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
const env = { ...process.env, ...(chrome && { CHROME_PATH: chrome }) }
const runs = (cwd, more = {}) =>
  spawn(process.execPath, ['server.mjs'], { cwd, stdio: 'inherit', env: { ...env, ...more } })
// The parts it is made of are built there once (its README), and not kept in this repository.
const isBoard = existsSync(join(board, 'public', 'tell.js'))
if (!isBoard) console.log(`Without ${board}: she can talk, write and plan, and not build or explain.`)
const all = [runs(here), ...(isBoard ? [runs(board, { PORT: '4761', LIMIT: process.env.BOARD_LIMIT ?? '4' })] : [])]
const stops = () => {
  for (const one of all) one.kill()
}
for (const one of all) one.on('exit', stops)
for (const how of ['SIGINT', 'SIGTERM']) process.on(how, stops)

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

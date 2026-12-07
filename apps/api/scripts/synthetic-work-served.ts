#!/usr/bin/env node
// Start the real Fastify API, ordinary Studio bundle and, optionally, the loopback Contents stub.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { createPool, checkRoleSafety } from '@sophia/persistence'
import { createTestDatabase } from '@sophia/test-support'
import pg from 'pg'
import { buildApp } from '../src/app.ts'
import type { FastifyInstance } from 'fastify'
import { seedSyntheticWork, syntheticWorkAuth } from './synthetic-work-seed.ts'
import { localFixtureDatabase, privateSessionPath, type SyntheticWorkSession } from './synthetic-work-session.ts'
import { servePinnedGitHubContents } from './project-github-contents-stub.ts'

const { values } = parseArgs({
  options: {
    session: { type: 'string' },
    'api-port': { type: 'string', default: '5299' },
    'studio-port': { type: 'string', default: '5298' },
    'github-contents-loopback': { type: 'boolean', default: false },
    'github-contents-public-audit': { type: 'string' },
  },
})

const portOf = (value: string): number => {
  const port = Number(value)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Expected a local unprivileged port')
  return port
}

function studioEnvironment(session: SyntheticWorkSession): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH,
    TMPDIR: process.env.TMPDIR,
    NODE_ENV: 'development',
    SOPHIA_API_ORIGIN: session.apiOrigin,
    VITE_SOPHIA_COMMIT: session.commit,
    VITE_SOPHIA_CONVERSATIONS: '1',
    VITE_SOPHIA_CONVERSATION_INPUT_ADDRESSING: '1',
    VITE_SOPHIA_SOURCE_BOUND_WORK: '1',
    VITE_DEV_PROJECT_ID: session.project.projectId,
    VITE_DEV_IDENTITIES: JSON.stringify(session.identities),
  }
}

function launchStudio(session: SyntheticWorkSession, output: string, port: number): ChildProcess {
  const env = studioEnvironment(session)
  const cwd = join(process.cwd(), 'apps/studio')
  const vite = join(cwd, 'node_modules/vite/bin/vite.js')
  const config = fileURLToPath(new URL('./synthetic-work-vite.config.ts', import.meta.url))
  const options = ['--config', config, '--mode', 'development', '--outDir', output]
  execFileSync(process.execPath, [vite, 'build', ...options], { cwd, env, stdio: 'inherit' })
  return spawn(
    process.execPath,
    [vite, 'preview', ...options, '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd, env, stdio: 'inherit' },
  )
}

if (!values.session) throw new Error('Pass --session <private directory>/session.json')
if (values['github-contents-public-audit'] === '') throw new Error('Public GitHub Contents requires a new audit path')
if (values['github-contents-public-audit'] !== undefined && values['github-contents-loopback'])
  throw new Error('Choose a single GitHub Contents transport')
localFixtureDatabase(process.env.SOPHIA_DISPOSABLE_DATABASE_URL, /^postgres$/)
const sessionPath = privateSessionPath(values.session)
const apiPort = portOf(values['api-port'])
const studioPort = portOf(values['studio-port'])
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
if (execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim())
  throw new Error('Use a clean fixture integration checkout')
const db = await createTestDatabase(undefined, { assembler: false })
const owner = new pg.Pool({ connectionString: db.ownerUrl })
const pool = createPool(db.apiUrl)
let studio: ChildProcess | undefined
let app: FastifyInstance | undefined
let output: string | undefined
let wroteSession = false
let requests: string | undefined
let stub: Awaited<ReturnType<typeof servePinnedGitHubContents>> | undefined
try {
  output = mkdtempSync(join(dirname(sessionPath), 'studio-'))
  const auth = await syntheticWorkAuth()
  const auditDirectory = values['github-contents-public-audit']
    ? privateSessionPath(values['github-contents-public-audit'])
    : undefined
  if (auditDirectory) mkdirSync(auditDirectory, { mode: 0o700 })
  if (values['github-contents-loopback']) {
    const requestLog = privateSessionPath(`${sessionPath}.github-requests.jsonl`)
    writeFileSync(requestLog, '', { mode: 0o600, flag: 'wx' })
    requests = requestLog
    stub = await servePinnedGitHubContents((event) => appendFileSync(requestLog, `${JSON.stringify(event)}\n`))
  }
  await checkRoleSafety(pool)
  const fixture = await seedSyntheticWork(
    owner,
    pool,
    db.ownerUrl,
    auth.actors,
    auditDirectory ? 'public-https' : Boolean(stub),
  )
  if (auditDirectory && !fixture.connection) throw new Error('Missing public pilot connection')
  app = buildApp({
    pool,
    verifyActor: auth.verifyActor,
    commit,
    conversations: true,
    conversationInputs: true,
    conversationInputAddressing: true,
    syntheticSourceBoundWork: true,
    ...(stub ? { projectGitHubContentsOrigin: stub.origin } : {}),
    ...(auditDirectory && fixture.connection
      ? {
          publicGitHubContentsPilot: {
            auditDirectory,
            binding: {
              projectId: fixture.project.projectId,
              actorId: auth.actors.editor,
              conversationId: fixture.conversationId,
              connectionId: fixture.connection.connectionId,
            },
          },
        }
      : {}),
  })
  const apiOrigin = await app.listen({ host: '127.0.0.1', port: apiPort })
  const session: SyntheticWorkSession = {
    ...fixture,
    ownerUrl: db.ownerUrl,
    apiUrl: db.apiUrl,
    databaseName: new URL(db.ownerUrl).pathname.slice(1),
    commit,
    apiOrigin,
    studioOrigin: `http://127.0.0.1:${String(studioPort)}`,
    identities: auth.identities,
    ...(stub && requests ? { githubContents: { origin: stub.origin, requests } } : {}),
    ...(auditDirectory ? { publicGitHubContents: { auditDirectory } } : {}),
  }
  writeFileSync(sessionPath, JSON.stringify(session), { mode: 0o600, flag: 'wx' })
  wroteSession = true
  studio = launchStudio(session, output, studioPort)
  console.log(`Synthetic Work ${commit} · API ${apiOrigin} · Studio ${session.studioOrigin} · session ${sessionPath}`)
  const stop = () => studio?.kill()
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  const child = studio
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', resolve)
  })
  if (typeof code === 'number') process.exitCode = code
} finally {
  try {
    await app?.close()
    await stub?.close()
    await pool.end()
    await owner.end()
    await db.drop()
  } finally {
    if (wroteSession) rmSync(sessionPath, { force: true })
    if (requests) rmSync(requests, { force: true })
    if (output) rmSync(output, { recursive: true, force: true })
  }
}

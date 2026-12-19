import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const backendFile = 'finch-backend.ts'
const inputFile = 'finch-build-input.sha256'
const depsFile = 'finch-runtime-dependencies.json'
const nodeModules = resolve(dirname(fileURLToPath(import.meta.url)), '../../../node_modules')
const admittedRepository = { name: 'FictionalTeam/Finch-Transfer', id: '6800840164' }
const alternate = { name: 'FictionalTeam/Alternate-Repository', id: '6800840999' }
const gitEnv = {
  PATH: process.env.PATH,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_AUTHOR_DATE: '2026-12-10T00:00:00Z',
  GIT_COMMITTER_DATE: '2026-12-10T00:00:00Z',
}

export const sha = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex')

function gitBytes(cwd: string, ...args: string[]) {
  return execFileSync('git', ['-C', cwd, ...args], { env: gitEnv })
}

function git(cwd: string, ...args: string[]) {
  return gitBytes(cwd, ...args)
    .toString('utf8')
    .trim()
}

function fixtureRegistry(cwd: string, record: typeof admittedRepository) {
  git(cwd, 'config', '--local', 'sophia.fixtureRepository', record.name)
  git(cwd, 'config', '--local', 'sophia.fixtureRepositoryId', record.id)
  git(cwd, 'config', '--local', 'sophia.fixtureBaseRef', 'refs/heads/main')
}

export async function createVerifierCheckout() {
  const root = await mkdtemp(join(tmpdir(), 'finch-a86-'))
  const cwd = join(root, 'owner')
  try {
    await mkdir(cwd)
    git(cwd, 'init', '--quiet', '--initial-branch=main')
    git(cwd, 'config', '--local', 'user.name', 'Finch fixture owner')
    git(cwd, 'config', '--local', 'user.email', 'finch-fixture@example.test')
    fixtureRegistry(cwd, admittedRepository)
    await writeFile(join(cwd, 'README.md'), 'Disposable Finch base\n')
    git(cwd, 'add', 'README.md')
    git(cwd, 'commit', '--quiet', '-m', 'Approved synthetic Finch start')
    return {
      root,
      cwd,
      seedCommit: git(cwd, 'rev-parse', 'HEAD'),
      close: () => rm(root, { recursive: true, force: true }),
    }
  } catch (error) {
    await rm(root, { recursive: true, force: true })
    throw error
  }
}

export type VerifierCheckout = Awaited<ReturnType<typeof createVerifierCheckout>>

function dependencyVersions() {
  const dependencies = Object.fromEntries(
    ['fastify', 'jose', 'pg'].map((name) => {
      const installed: unknown = JSON.parse(readFileSync(join(nodeModules, name, 'package.json'), 'utf8'))
      assert.ok(installed !== null && typeof installed === 'object' && 'version' in installed)
      assert.ok(typeof installed.version === 'string')
      return [name, installed.version]
    }),
  )
  return JSON.stringify({ node: process.version, dependencies })
}

export async function prepareVerifierGitFixture(
  checkout: VerifierCheckout,
  bundle: Buffer,
  branch: string,
  backend: Buffer,
) {
  const { cwd, root, seedCommit } = checkout
  git(cwd, 'switch', '--quiet', '-c', branch, seedCommit)
  await writeFile(join(cwd, inputFile), sha(bundle) + '\n')
  await writeFile(join(cwd, backendFile), backend)
  await writeFile(join(cwd, depsFile), dependencyVersions())
  git(cwd, 'add', inputFile, backendFile, depsFile)
  git(cwd, 'commit', '--quiet', '-m', 'Retain the sealed fixture identity in the candidate')
  const candidateSha = git(cwd, 'rev-parse', 'HEAD')
  git(cwd, 'switch', '--quiet', '-c', 'fixture-integration', seedCommit)
  git(cwd, 'merge', '--quiet', '--no-ff', '-m', 'Integrate the synthetic candidate', candidateSha)
  const mergeSha = git(cwd, 'rev-parse', 'HEAD')
  const wrongCheckout = join(root, 'alternate')
  git(root, 'clone', '--quiet', '--local', cwd, wrongCheckout)
  git(wrongCheckout, 'branch', 'main', 'origin/main')
  git(wrongCheckout, 'branch', branch, 'origin/' + branch)
  fixtureRegistry(wrongCheckout, alternate)
  return { checkout: cwd, wrongCheckout, candidateSha, mergeSha }
}

export function inspectVerifierCheckout(cwd: string, downloadedBundle: Buffer) {
  const repository = git(cwd, 'config', '--local', '--get', 'sophia.fixtureRepository')
  const repositoryId = git(cwd, 'config', '--local', '--get', 'sophia.fixtureRepositoryId')
  const baseRef = git(cwd, 'config', '--local', '--get', 'sophia.fixtureBaseRef')
  const seedCommit = git(cwd, 'rev-parse', '--verify', baseRef)
  const mergeSha = git(cwd, 'rev-parse', '--verify', 'HEAD')
  const candidateSha = git(cwd, 'rev-parse', '--verify', 'HEAD^2')
  const implementationRef = git(
    cwd,
    'for-each-ref',
    '--format=%(refname)',
    '--points-at=' + candidateSha,
    'refs/heads/',
  )
  assert.equal(implementationRef.split('\n').length, 1)
  assert.equal(seedCommit, git(cwd, 'merge-base', seedCommit, candidateSha))
  assert.equal(candidateSha, git(cwd, 'merge-base', candidateSha, mergeSha))
  const changedFiles = git(cwd, 'diff', '--name-status', seedCommit, candidateSha)
  const diff = gitBytes(cwd, 'diff', '--binary', seedCommit, candidateSha)
  const dependencies = gitBytes(cwd, 'show', candidateSha + ':' + depsFile)
  assert.equal(dependencies.toString('utf8'), dependencyVersions())
  const inputTransferSha256 = git(cwd, 'show', candidateSha + ':' + inputFile)
  const artifactSha256 = sha(gitBytes(cwd, 'show', mergeSha + ':' + backendFile))
  const identity = {
    repository,
    repositoryId,
    baseRef,
    seedCommit,
    implementationRef,
    candidateSha,
    mergeSha,
    transferSha256: sha(downloadedBundle),
    pullRequestNumber: null,
  }
  const diffSha256 = sha(diff)
  const dependenciesSha256 = sha(dependencies)
  const capture = { identity, changedFiles, diffSha256, dependenciesSha256, inputTransferSha256, artifactSha256 }
  return {
    observation: {
      identity,
      inputTransferSha256,
      inputMethod: 'candidate_retained_provenance',
      mergeMethod: 'candidate_ancestor',
      diffSha256,
      dependenciesSha256,
    },
    capture,
    diff,
    artifactSha256,
  }
}

export async function createServingCheckout(checkout: VerifierCheckout, name: string) {
  const cwd = join(checkout.root, name)
  git(checkout.root, 'clone', '--quiet', '--local', checkout.cwd, cwd)
  // Node resolves the fixture's dependencies from the installed API workspace.
  await symlink(nodeModules, join(cwd, 'node_modules'), 'dir')
  return cwd
}

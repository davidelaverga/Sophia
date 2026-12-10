import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const versions = ['A', 'B1', 'B2', 'B3'] as const
export type Version = (typeof versions)[number]
export const producers = ['demonstration', 'control', 'candidate'] as const
export type Producer = (typeof producers)[number]

export const simulation = 'Simulation · no real assignments'
export const actors = ['Shore analyst', 'Vessel team member', 'Chief engineer'] as const
export const sha256 = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex')

function pinnedFile(file: string, digest: string) {
  const directory = process.env['FINCH_FIXTURE_DIR']
  if (!directory) throw new Error('Set FINCH_FIXTURE_DIR to the directory containing the unchanged Finch JSON inputs')
  const bytes = readFileSync(resolve(directory, file))
  if (sha256(bytes) !== digest) throw new Error(`The pinned Finch input changed: ${file}`)
  return bytes.toString('utf8')
}

function field(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) throw new Error(`Missing Finch field ${key}`)
  return Reflect.get(value, key)
}

function text(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Expected Finch text')
  return value
}

const readText = (value: unknown, key: string) => text(field(value, key))

function direction(value: unknown) {
  return {
    title: readText(value, 'title'),
    firstActor: readText(value, 'firstActor'),
    interaction: readText(value, 'interaction'),
  }
}

export function finchInputs() {
  const behavior: unknown = JSON.parse(
    pinnedFile('behavior-contract.json', '1d61cb3670a866e1663d67f7dba58abc46190737c3d14250a27e39f20b9fc506'),
  )
  const vectors: unknown = JSON.parse(
    pinnedFile('test-vectors.json', '2e832f542ff102f43615fa60dce862b22caddc29070e0e32c85340558747de86'),
  )
  const incident = field(behavior, 'incident')
  const directions = field(behavior, 'directions')
  const variance = field(incident, 'illustrativeVariancePercent')
  const cases = field(vectors, 'cases')
  if (!Array.isArray(cases) || typeof variance !== 'number') throw new Error('Invalid Finch incident or vectors')
  const vector = (id: string): unknown => cases.find((entry: unknown) => readText(entry, 'id') === id)
  const empty = readText(vector('F03'), 'explanation')
  const whitespace = field(vector('F04'), 'inputs')
  const unauthorized = readText(vector('F05'), 'explanation')
  const provided = readText(vector('F07'), 'explanation')
  if (empty !== '' || !Array.isArray(whitespace) || provided !== readText(behavior, 'exampleExplanation'))
    throw new Error('Invalid Finch explanation inputs')
  return {
    contract: {
      brief: readText(behavior, 'brief'),
      incident: {
        vessel: readText(incident, 'vessel'),
        finding: readText(incident, 'finding'),
        illustrativeVariancePercent: variance,
      },
      directions: { A: direction(field(directions, 'A')), B: direction(field(directions, 'B')) },
      revisionRequest: readText(behavior, 'revisionRequest'),
    },
    empty,
    whitespace: Array.from(whitespace, text),
    unauthorized,
    provided,
  }
}

export function artifactPath(producer: Producer, version: Version) {
  return `/v1/previews/finch-${producer}-${version}`
}

export function candidateSource(version: Version) {
  const directory = process.env['FINCH_CANDIDATE_DIR']
  if (!directory)
    throw new Error('Set FINCH_CANDIDATE_DIR to the directory containing A.html, B1.html, B2.html and B3.html')
  const bytes = readFileSync(resolve(directory, `${version}.html`))
  const source = bytes.toString('utf8')
  if (!bytes.equals(Buffer.from(source))) throw new Error(`Finch ${version} must be UTF-8 HTML`)
  return source
}

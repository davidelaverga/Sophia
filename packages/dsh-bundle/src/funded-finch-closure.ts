/** Pure measurement entry shared by the operator and the isolated author plugin. */
import { createHash } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { executorClosure, type ClosureInputs } from './executor-identity.js'
import type { FinchEvidence } from './native-interactive.js'
import { FINCH_PILOT_MODEL } from './finch-pilot-responses.js'

export const fundedFinchPluginName = 'sophia-funded-finch'
const hash = /^sha256:[a-f0-9]{64}$/
const fileDigest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

export interface FundedFinchLaunchConfig {
  readonly sandboxDigest: string
  readonly egressDigest: string
  readonly finchB1: FinchEvidence
  readonly model?: typeof FINCH_PILOT_MODEL
}

function evidence(value: unknown): FinchEvidence {
  if (typeof value !== 'object' || value === null || Object.keys(value).length !== 3 ||
      !('toolDigest' in value) || typeof value.toolDigest !== 'string' || !hash.test(value.toolDigest) ||
      !('behaviorContract' in value) || typeof value.behaviorContract !== 'string' ||
      !('testVectors' in value) || typeof value.testVectors !== 'string') {
    throw new Error('Invalid funded Finch B1 evidence envelope')
  }
  return { toolDigest: value.toolDigest, behaviorContract: value.behaviorContract, testVectors: value.testVectors }
}

export function fundedFinchConfig(value: unknown): FundedFinchLaunchConfig {
  if (typeof value !== 'object' || value === null ||
      !('sandboxDigest' in value) || typeof value.sandboxDigest !== 'string' || !hash.test(value.sandboxDigest) ||
      !('egressDigest' in value) || typeof value.egressDigest !== 'string' || !hash.test(value.egressDigest) ||
      !('finchB1' in value)) throw new Error('Invalid funded Finch authoring config')
  const base = { sandboxDigest: value.sandboxDigest, egressDigest: value.egressDigest, finchB1: evidence(value.finchB1) }
  if ('model' in value) {
    if (value.model !== FINCH_PILOT_MODEL || Object.keys(value).length !== 4) {
      throw new Error('Invalid funded Finch model selection')
    }
    return { ...base, model: FINCH_PILOT_MODEL }
  }
  if (Object.keys(value).length !== 3) throw new Error('Invalid funded Finch authoring config')
  return base
}

/** The sole accepted overlay replaces the stock bridge with the installed, hashed authoring entry point. */
export function fundedFinchOverlay(installedBundle: string, value: FundedFinchLaunchConfig): string {
  const config = fundedFinchConfig(value)
  const entry = join(realpathSync(installedBundle), 'dist', 'funded-finch-install.js')
  if (realpathSync(entry) !== entry) throw new Error('Funded Finch entry is outside the installed bundle')
  return JSON.stringify([
    { id: 'sophia-control-bridge', disabled: true },
    { insert: [{ id: fundedFinchPluginName, name: pathToFileURL(entry).href, config }] },
  ])
}

export function fundedFinchClosure(inputs: ClosureInputs, value: FundedFinchLaunchConfig): string {
  const expected = fundedFinchOverlay(inputs.bundleDir, value)
  if (inputs.toolchain.platform !== 'linux' || inputs.toolchain.arch !== 'x64' ||
      inputs.overlays.length !== 1 || !inputs.overlays[0]?.equals(Buffer.from(expected))) {
    throw new Error('Funded Finch requires the exact isolated authoring composition')
  }
  // Keep the stock closure validator unchanged. Bind the only allowed authoring overlay separately to the whole base.
  const base = executorClosure({ ...inputs, overlays: [] })
  return createHash('sha256').update(`sophia-funded-finch-closure-v1\n${base.digest}\n${fileDigest(Buffer.from(expected))}`).digest('hex')
}

// Inject the shared SC1 policy. The slide host has no scheduler or live-turn authority.
import { digest } from './outline.ts'
import type { SlideHost } from './host.ts'

type Decision = { work: string; focus: string; attention: string }
type Policy = (snapshot: unknown) => Decision
export function evaluate(policy: Policy, input: unknown) {
  const { work, focus, attention } = policy(structuredClone(input))
  return { work, focus, attention }
}

export function projection(host: SlideHost, op: string, policy: Policy) {
  const status = host.status(op)
  const node = { id: op, parent: 'slides', kind: 'execute', needs: [], state: 'open', rev: 1 }
  const root = { ...node, id: 'slides', parent: null, kind: 'parent' }
  const input = {
    root: root.id,
    nodes: [root, node],
    uncertain: status.wake === 'reconcile',
    uncertainId: op,
    control: status.state === 'saved' || status.state === 'ready' ? 'active' : 'fenced',
    authorized: true,
    persisted: true,
    capable: true,
    funded: status.funded,
    writer: true,
    slot: true,
  }
  if (status.state === 'ready') node.state = 'review'
  return evaluate(policy, input)
}

type Panel = { sha: string; checked: boolean; objections: number; reviewer: string; withdrawn: boolean }
type DecisionRecord = { actor: string; action: string; packet: string; current: boolean }
// Pure eligibility for a local design decision. No publication or grant follows.
export function judged(candidate: string, files: string[], panels: Panel[], decision: DecisionRecord) {
  if (files.length !== 2 || new Set(files).size !== 2 || panels.length !== 2) return false
  if (!files.every((sha, i) => /^[a-f0-9]{64}$/.test(sha) && panels[i]?.sha === sha)) return false
  if (!panels.every((p) => p.checked && p.objections === 0 && p.reviewer && !p.withdrawn)) return false
  return (
    decision.current &&
    decision.actor === 'Davide' &&
    decision.action === 'accept-design' &&
    decision.packet === digest({ candidate, files, panels })
  )
}

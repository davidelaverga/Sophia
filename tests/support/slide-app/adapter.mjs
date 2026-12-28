import assert from 'node:assert/strict'
import { join } from 'node:path'
import { designer, SlideHost } from '../../../renderers/web/deck/host.ts'
import { digest } from '../../../renderers/web/deck/outline.ts'
import { projection } from '../../../renderers/web/deck/continuation.ts'
import { brief, edit, facts } from './standin.mjs'

const uuid = /^[a-f0-9-]{36}$/
const active = (g) => g && ['ready', 'running'].includes(g.status)
async function context(env, req) {
  const { api, web, served, dev } = env
  const { authorization } = req.headers
  assert(req.headers.host === new URL(web).host && req.headers['x-local-slides'] === 'v1')
  assert(!req.headers.origin || req.headers.origin === web)
  assert(authorization === 'Bearer ' + dev.token)
  const [prefix, tool, project, conversation, message, sha, ...extra] = req.url.split('/')
  assert(
    !prefix &&
      tool === '__local_slides' &&
      !extra.length &&
      project === served.project.projectId &&
      uuid.test(conversation) &&
      uuid.test(message),
  )
  assert(!sha || /^[a-f0-9]{64}$/.test(sha))
  const get = async (path) => {
    const response = await fetch(api + '/api/v1/projects/' + project + path, {
      headers: { authorization },
      redirect: 'error',
    })
    assert(response.ok)
    return response.json()
  }
  const [snapshot, page] = await Promise.all([get('/snapshot'), get('/conversations/' + conversation + '/messages')])
  const goal = snapshot.goals.find((g) => g.id === served.project.goalId)
  assert(active(goal) && page.conversationId === conversation && page.before === null)
  const actor = JSON.parse(Buffer.from(dev.token.split('.')[1], 'base64url')).sub
  const own = (m) => m && m.actorId === actor && !m.withdrawn && m.author === 'member' && !m.ask
  const m = page.messages.find((m) => m.id === message)
  const opening = page.messages.find((m) => own(m) && m.text === brief)
  assert(own(m) && opening && (m.id === opening.id || (m.seq > opening.seq && m.text === edit)))
  const scope = {
    actor,
    project,
    conversation,
    goal: goal.id,
    revision: goal.revision,
    epoch: goal.authorityEpoch,
    audience: snapshot.audienceRevision,
    mission: snapshot.missionRevision,
    first: opening.id,
  }
  const deck = digest(scope)
  const operation = digest([deck, m.id, m.seq, m.text])
  const grant = {
    actor,
    scope: deck,
    audience: 'private',
    role: designer,
    attempt: deck,
    epoch: goal.authorityEpoch,
    remaining: 2,
    allowed: true,
  }
  return {
    deck,
    operation,
    grant,
    sha,
    scope,
    first: opening.id === message,
    message,
    text: m.text,
    goal: opening.text,
  }
}
async function submit(env, req, host, ctx, jobs) {
  assert(!ctx.sha && req.headers['content-length'] && Number(req.headers['content-length']) < 120)
  let raw = ''
  for await (const chunk of req) raw += chunk
  const input = JSON.parse(raw)
  const { operation, deck, first, grant, scope, goal, text } = ctx
  const parent = first ? '' : jobs[0]?.revision
  assert.deepEqual(input, { parent })
  assert(first || jobs[0]?.state === 'ready')
  if (jobs.some((j) => j.operation === operation)) return
  assert.equal(jobs.length, first ? 0 : 1, 'stale parent')
  const request = {
    deck,
    operation,
    parent,
    goal,
    facts,
    mode: 'optional-exhibits',
    change: first ? null : text,
    existing: first ? null : jobs[0].input.slides,
  }
  const key = digest(request)
  host.reserveConversation(operation, parent, key)
  assert.equal(projection(host, operation, env.policy).work, 'reserve')
  const current = async () => (await context(env, req)).operation === operation
  assert(await current())
  host.dispatchConversation(operation, key)
  const proposal = await env.bridge.delegate(grant, request)
  if (!first) {
    const before = structuredClone(jobs[0].input)
    const target = before.slides[2].art.find((a) => a[0] === 'swifts-label')
    assert.notEqual(target[6], '#FFFFFF')
    target[6] = '#FFFFFF'
    assert.deepEqual(proposal, before, 'unrelated change')
  }
  const sha = await host.returnConversation(operation, key, proposal, current)
  const decision = projection(host, operation, env.policy)
  assert.equal(decision.work, 'human')
  assert.equal(digest(host.read(operation, sha)), sha)
  env.receipts.push({
    project: digest(scope.project),
    conversation: digest(scope.conversation),
    goal: digest(scope.goal),
    goalRevision: scope.revision,
    epoch: scope.epoch,
    actor: digest(scope.actor),
    message: digest(ctx.message),
    operation,
    deck,
    revision: digest(proposal),
    parent,
    sha,
    decision,
  })
}
export async function serve(env, req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  let host
  try {
    assert(['GET', 'POST'].includes(req.method))
    const ctx = await context(env, req)
    host = new SlideHost(join(env.out, 'local.sqlite'), () => ctx.grant)
    if (req.method === 'POST') await submit(env, req, host, ctx, host.conversationJobs())
    const jobs = host.conversationJobs(),
      job = jobs.find((j) => j.operation === ctx.operation)
    if (ctx.sha) {
      assert(job?.state === 'ready' && ctx.sha === job.sha)
      const file = host.read(ctx.operation, ctx.sha)
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
      res.end(file)
      return
    }
    const state =
      job?.state === 'ready'
        ? 'ready'
        : job || jobs.length !== (ctx.first ? 0 : 1) || (!ctx.first && jobs[0]?.state !== 'ready')
          ? 'held'
          : 'available'
    res.setHeader('Content-Type', 'application/json')
    res.end(
      JSON.stringify({
        version: ctx.first ? 1 : 2,
        state,
        parent: job?.parent ?? jobs[0]?.revision ?? '',
        sha: job?.sha ?? '',
      }),
    )
  } catch (e) {
    console.warn(
      'Local request held',
      e.name,
      e.stack
        ?.split('\n')
        .filter((l) => l.includes(' at '))
        .slice(0, 3)
        .join(' ')
        .slice(0, 450),
    )
    res.statusCode = 409
    res.end()
  } finally {
    host?.close()
  }
}

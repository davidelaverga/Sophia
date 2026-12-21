/**
 * TEST DOUBLE — an OpenAI-compatible Chat Completions endpoint for keyless,
 * deterministic runtime tests. It serves the real pi-ai adapter path
 * (`api: openai-completions`) from a scripted reply queue, streams slowly on
 * request so a test can steer, hold or stop mid-work, and records every
 * request body so a test can see what actually reached the model.
 * It says nothing about a live provider's behavior.
 */

import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { stringify } from 'yaml'
import { REPO_ROOT } from '../../scripts/lib/common.mjs'
import { parseCordisYaml } from '../../scripts/lib/patch-lint.mjs'

const privateSenders = new WeakMap()

export function privateMockDispatch(sender) {
  const dispatch = privateSenders.get(sender)
  if (!dispatch) throw new Error('Local Finch requires an active private deterministic sender')
  return dispatch
}

export function startPrivateMockLlm() {
  return startMockLlm(randomBytes(32).toString('base64url'))
}

export async function startMockLlm(privateKey) {
  const requests = []
  const queue = []
  let active = 0
  const server = createServer(async (req, res) => {
    if (privateKey && req.headers.authorization !== 'Bearer ' + privateKey) {
      res.writeHead(401).end()
      return
    }
    let raw = ''
    for await (const chunk of req) raw += chunk
    if (req.method === 'GET' && req.url.endsWith('/models')) {
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ object: 'list', data: [{ id: 'mock-model', object: 'model' }] }))
    }
    if (req.method !== 'POST' || !req.url.endsWith('/chat/completions')) {
      res.writeHead(404)
      return res.end()
    }
    const body = JSON.parse(raw)
    requests.push(body)
    const step = queue.shift() ?? { text: 'ok' }
    active += 1
    let closed = false
    res.on('close', () => { closed = true })
    if (privateKey && step.waitFor) {
      await Promise.race([step.waitFor, new Promise((resolve) => res.once('close', resolve))])
      if (closed) {
        active -= 1
        return
      }
    }
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' })
    const send = (payload) => { if (!closed) res.write(`data: ${JSON.stringify(payload)}\n\n`) }
    const base = { id: `chatcmpl-${requests.length}`, object: 'chat.completion.chunk', created: 0, model: body.model }
    send({ ...base, choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }] })
    let finish = 'stop'
    const toolCalls = step.toolCalls ?? (step.toolCall ? [step.toolCall] : [])
    if (toolCalls.length > 0) {
      toolCalls.forEach((call, index) => {
        const id = call.id ?? (toolCalls.length === 1 ? `call_${requests.length}` : `call_${requests.length}_${index + 1}`)
        send({ ...base, choices: [{ index: 0, delta: { tool_calls: [{ index, id, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments ?? {}) } }] }, finish_reason: null }] })
      })
      finish = 'tool_calls'
    } else {
      const parts = step.chunks ?? 1
      for (let i = 0; i < parts && !closed; i += 1) {
        if (step.delayMs) await new Promise((resolve) => setTimeout(resolve, step.delayMs))
        send({ ...base, choices: [{ index: 0, delta: { content: parts === 1 ? step.text : `${step.text}[${i}] ` }, finish_reason: null }] })
      }
    }
    send({ ...base, choices: [{ index: 0, delta: {}, finish_reason: finish }] })
    if (body.stream_options?.include_usage) send({ ...base, choices: [], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2, ...step.usage } })
    if (!closed) res.end('data: [DONE]\n\n')
    active -= 1
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  const sender = {
    baseURL: `http://127.0.0.1:${port}/v1`,
    requests,
    /**
     * Queue replies; each request consumes one (default: a short "ok"). `toolCall` or `toolCalls: [{ id?, name, arguments }]`
     * calls tools; `usage` replaces fields of the reported usage.
     */
    script: (...steps) => { queue.push(...steps) },
    /** All user-visible text the model has been sent so far. */
    sentText: () => JSON.stringify(requests.map((r) => r.messages)),
    get active() { return active },
    close: () => new Promise((resolve) => {
      privateSenders.delete(sender)
      server.closeAllConnections?.()
      server.close(resolve)
    }),
  }
  if (privateKey) {
    const target = sender.baseURL + '/chat/completions'
    privateSenders.set(sender, (body, signal) => fetch(target, {
      method: 'POST', redirect: 'error', body, signal,
      headers: { authorization: 'Bearer ' + privateKey, 'content-type': 'application/json' },
    }))
  }
  return sender
}

/**
 * A `--patch` overlay routing every model route of the runtime to the mock (tests and rehearsals only; never
 * installed): the default model, and each route the bridge row allows (SMC-M03), so a research role rehearses on the
 * mock and never reaches its real provider. The bridge row is restated whole, with only its routes pointed at the mock.
 */
export function mockRouteOverlay(baseURL) {
  const rows = parseCordisYaml(readFileSync(join(REPO_ROOT, 'packages', 'dsh-bundle', 'cordis.patch.yml'), 'utf8'))
  const bridge = rows.flatMap((row) => row.insert ?? []).find((row) => row.id === 'sophia-control-bridge')?.config
  if (!bridge) throw new Error('the bundle patch inserts no sophia-control-bridge row')
  const routes = Object.fromEntries(Object.keys(bridge.routes ?? {}).map((id) => [id, { provider: 'mock', model: 'mock-model', reasoningEffort: null, maxTokens: 4096 }]))
  return `# Test overlay: route Agents to the keyless mock model. Never part of a profile.
- id: llm-pi-ai
  config:
    providers:
      mock:
        apiKeyEnv: MOCK_LLM_KEY
        api: openai-completions
        baseURL: ${baseURL}
        models:
          - id: mock-model
            contextWindow: 32768
            maxTokens: 4096
            reasoningEfforts: false
- id: agent-default-model
  config:
    provider: mock
    model: mock-model
${stringify([{ id: 'sophia-control-bridge', config: { ...bridge, routes } }])}`
}

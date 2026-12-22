import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'

const grace = () => delay(5000, 'timeout', { ref: false })

async function runStockServer(
  env: Record<string, string>,
  check: (base: string | null, stderr: string) => void | Promise<void>,
): Promise<void> {
  const child = spawn(process.execPath, ['apps/api/src/server.ts'], {
    env: { PATH: process.env.PATH ?? '', HOST: '127.0.0.1', PORT: '0', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const exited = once(child, 'close')
  const listening = Promise.withResolvers<string>()
  const lines = createInterface({ input: child.stdout })
  lines.on('line', (line) => {
    const url = /Server listening at (http:\/\/127\.0\.0\.1:\d+)/.exec(line)?.[1]
    if (url) listening.resolve(url)
  })
  let stderr = ''
  child.stderr.setEncoding('utf8').on('data', (text: string) => {
    stderr += text
  })
  try {
    const base = await Promise.race([
      listening.promise,
      exited.then(() => null),
      delay(15_000, undefined, { ref: false }).then(() => {
        throw new Error('Stock API did not listen before the test deadline')
      }),
    ])
    await check(base, stderr)
  } finally {
    lines.close()
    child.kill('SIGTERM')
    if ((await Promise.race([exited, grace()])) === 'timeout') {
      child.kill('SIGKILL')
      assert.notEqual(await Promise.race([exited, grace()]), 'timeout')
    }
  }
}

export function withStockServer(env: Record<string, string>, check: (base: string) => Promise<void>): Promise<void> {
  return runStockServer(env, (base, stderr) => {
    const localGuard = /^Error: (SOPHIA_LOCAL_CREATIVE_FLOW [^\r\n]+)$/m.exec(stderr)?.[1]
    assert.ok(base, localGuard ?? 'Stock API exited before listening')
    return check(base)
  })
}

export function stockRefuses(env: Record<string, string>, expected: RegExp): Promise<void> {
  return runStockServer(env, (base, stderr) => {
    assert.equal(base, null, 'Refused configuration must never listen')
    assert.ok(expected.test(stderr), 'Stock API did not report the expected startup guard')
  })
}

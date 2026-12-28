import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export function inspect(input) {
  const script = fileURLToPath(new URL('./slide-readback.py', import.meta.url))
  const output = execFileSync(process.env.SC1_PYTHON || 'python3', ['-I', script], {
    input,
    encoding: 'utf8',
    timeout: 5000,
  })
  return JSON.parse(output)
}

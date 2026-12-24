// Keys are held in memory for the length of a run and nowhere else. Everything the harness prints or writes passes
// through here: `redact` replaces a key wherever it appears, and `writeClean` refuses to write a file that still holds
// one. A key is never part of a result, a log line or an error.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const REDACTED = '[key withheld]'
/** A shorter value cannot be withheld without shredding ordinary text, so it is refused as a key. */
export const MIN_SECRET = 8

export class ShortSecretError extends Error {
  constructor() {
    super(`a key of fewer than ${String(MIN_SECRET)} characters cannot be withheld from output and is refused`)
    this.name = 'ShortSecretError'
  }
}

export class Secrets {
  readonly #values: string[] = []

  /** Holds a key for withholding. An empty value is no key; a non-empty one too short to withhold is refused. */
  add(value: string): void {
    if (value === '') return
    if (value.length < MIN_SECRET) throw new ShortSecretError()
    if (!this.#values.includes(value)) this.#values.push(value)
  }

  /** The text with every known key replaced. */
  redact(text: string): string {
    let out = text
    for (const value of this.#values) out = out.split(value).join(REDACTED)
    return out
  }

  holds(text: string): boolean {
    return this.#values.some((value) => text.includes(value))
  }
}

export class SecretInOutputError extends Error {
  constructor(path: string) {
    super(`refused to write ${path}: the text holds a key`)
    this.name = 'SecretInOutputError'
  }
}

/** Writes a file only if no known key is in it. */
export function writeClean(path: string, text: string, secrets: Secrets): void {
  if (secrets.holds(text)) throw new SecretInOutputError(path)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

/** An error's message with keys withheld, cut to one short line. */
export function safeMessage(error: unknown, secrets: Secrets): string {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : 'unknown error'
  return secrets.redact(message).replaceAll(/\s+/g, ' ').slice(0, 200)
}

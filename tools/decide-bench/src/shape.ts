// Type guards for values read from disk or from a provider's reply. Nothing here casts: a value that does not have the
// shape asked for is reported, never assumed.
export type Json = Record<string, unknown>

export const isRecord = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)

export class ShapeError extends Error {
  constructor(where: string, wanted: string) {
    super(`${where}: expected ${wanted}`)
    this.name = 'ShapeError'
  }
}

export function record(v: unknown, where: string): Json {
  if (!isRecord(v)) throw new ShapeError(where, 'an object')
  return v
}

export function text(v: unknown, where: string): string {
  if (typeof v !== 'string') throw new ShapeError(where, 'a string')
  return v
}

export function flag(v: unknown, where: string): boolean {
  if (typeof v !== 'boolean') throw new ShapeError(where, 'true or false')
  return v
}

export function count(v: unknown, where: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new ShapeError(where, 'a number of 0 or more')
  return v
}

export function countOrNull(v: unknown, where: string): number | null {
  return v === null ? null : count(v, where)
}

export function list(v: unknown, where: string): readonly unknown[] {
  if (!Array.isArray(v)) throw new ShapeError(where, 'a list')
  return v
}

export function oneOf<T extends string>(v: unknown, allowed: readonly T[], where: string): T {
  const found = allowed.find((a) => a === v)
  if (found === undefined) throw new ShapeError(where, `one of ${allowed.join(', ')}`)
  return found
}

/** Refuses a key the shape does not name, so nothing unread can ride along in a file. */
export function onlyKeys(v: Json, allowed: readonly string[], where: string): void {
  for (const key of Object.keys(v)) {
    // The key is not shown: an unknown key is where free text would hide.
    if (!allowed.includes(key)) throw new ShapeError(where, `only the keys ${allowed.join(', ')}`)
  }
}

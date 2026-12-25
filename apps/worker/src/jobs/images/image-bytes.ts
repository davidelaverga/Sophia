// What an image's bytes say they are. A provider's declared MIME type is a claim; the first bytes and the header are
// the evidence. Only PNG, JPEG and WebP are recognised, and only their pixel size is read: nothing here decodes,
// resizes or re-encodes an image, so the stored bytes stay the bytes the provider returned.

export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp'

export interface ImageFacts {
  readonly mime: ImageMime
  readonly width: number
  readonly height: number
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
/** The largest side accepted from any provider (an 8K image is 8192 wide). */
export const MAX_IMAGE_SIDE = 16384

const startsWith = (bytes: Uint8Array, prefix: readonly number[]) => prefix.every((b, i) => bytes[i] === b)
const u16be = (b: Uint8Array, at: number) => ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0)
const u16le = (b: Uint8Array, at: number) => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8)
const u24le = (b: Uint8Array, at: number) => u16le(b, at) | ((b[at + 2] ?? 0) << 16)
const u32be = (b: Uint8Array, at: number) => u16be(b, at) * 0x10000 + u16be(b, at + 2)
const ascii = (b: Uint8Array, at: number, length: number) => String.fromCharCode(...b.subarray(at, at + length))

function pngFacts(b: Uint8Array): ImageFacts | null {
  if (b.length < 24 || !startsWith(b, PNG_SIGNATURE) || ascii(b, 12, 4) !== 'IHDR') return null
  return { mime: 'image/png', width: u32be(b, 16), height: u32be(b, 20) }
}

/** A JPEG's size is in its first start-of-frame segment (SOF0..SOF15, except DHT, JPG and DAC). */
function jpegFacts(b: Uint8Array): ImageFacts | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null
  let at = 2
  while (at + 9 < b.length) {
    if (b[at] !== 0xff) return null
    const marker = b[at + 1] ?? 0
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
    if (isFrame) return { mime: 'image/jpeg', width: u16be(b, at + 7), height: u16be(b, at + 5) }
    at += 2 + u16be(b, at + 2)
  }
  return null
}

function webpFacts(b: Uint8Array): ImageFacts | null {
  if (b.length < 30 || ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 4) !== 'WEBP') return null
  const chunk = ascii(b, 12, 4)
  if (chunk === 'VP8X') return { mime: 'image/webp', width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 }
  if (chunk === 'VP8L') {
    const bits = u16le(b, 21) | (u16le(b, 23) << 16)
    return { mime: 'image/webp', width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
  }
  if (chunk === 'VP8 ') return { mime: 'image/webp', width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff }
  return null
}

/** The image's type and size from its bytes, or null when they are not a PNG, JPEG or WebP of a sane size. */
export function imageFacts(bytes: Uint8Array): ImageFacts | null {
  const facts = pngFacts(bytes) ?? jpegFacts(bytes) ?? webpFacts(bytes)
  if (!facts) return null
  const sane = (n: number) => Number.isInteger(n) && n >= 1 && n <= MAX_IMAGE_SIDE
  return sane(facts.width) && sane(facts.height) ? facts : null
}

import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { componentSchemas, openapi } from './index.ts'
import { typesFromOpenApi, type OpenApi } from './openapi-types.ts'

/** Everything but the first line, which names the generator. */
const body = (text: string) => text.split('\n').slice(1).join('\n')
const run = (script: string) => {
  const r = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' })
  return { status: r.status, stderr: r.stderr }
}

describe('@sophia/contracts', () => {
  it('equals the frozen pack contract plus the amendments, and nothing else', () => {
    assert.deepEqual(run('packages/contracts/scripts/apply-amendments.ts'), { status: 0, stderr: '' })
  })

  it("generates types from the contract, and exactly the pack's types from the pack's contract", () => {
    assert.deepEqual(run('packages/contracts/scripts/generate-types.ts'), { status: 0, stderr: '' })
    const pack = JSON.parse(readFileSync('docs/pack/api/openapi.json', 'utf8')) as OpenApi
    assert.equal(body(typesFromOpenApi(pack, '')), body(readFileSync('docs/pack/api/generated-types.ts', 'utf8')))
  })

  it('declares a retired operation as one that cannot succeed (A08: new brief admission)', () => {
    const doc = JSON.parse(readFileSync('packages/contracts/openapi/openapi.json', 'utf8')) as OpenApi & {
      paths: Record<string, Record<string, { deprecated?: boolean }>>
    }
    const post = doc.paths['/api/v1/projects/{projectId}/native-tasks']?.post
    assert.equal(post?.deprecated, true)
    assert.equal(post.requestBody, undefined)
    assert.deepEqual(Object.keys(post.responses).toSorted(), ['401', '410', '422'])
    assert.match(
      readFileSync('packages/contracts/src/generated-types.ts', 'utf8'),
      /"admitNativeTask": \{ method: "POST"; path: "[^"]+"; request: undefined; response: never; \};/,
    )
  })

  it('declares the Build attachment as bytes', () => {
    const types = readFileSync('packages/contracts/src/generated-types.ts', 'utf8')
    for (const operation of [
      'downloadFounderBuildExportFile',
      'downloadFounderBuildTransfer',
      'downloadFounderBuildTransferFile',
    ]) {
      assert.match(
        types,
        new RegExp(
          `"${operation}": \\{ method: "GET"; path: "[^"]+"; request: undefined; response: Uint8Array; \\};`,
          'u',
        ),
      )
    }
  })

  it('exposes every component schema with resolvable $refs', () => {
    const schemas = componentSchemas()
    const ids = new Set(schemas.map((s) => s.$id))
    assert.equal(ids.size, Object.keys(openapi.components.schemas).length)
    for (const s of schemas) {
      for (const [, ref] of JSON.stringify(s).matchAll(/"\$ref":"(\w+)#"/g))
        assert.ok(ref !== undefined && ids.has(ref), `unresolved $ref ${ref}`)
    }
  })
})

describe('exclusive oneOf type generation (CON approved source amendment)', () => {
  it('generates the goal or reply alternatives without changing JSON Schema exclusivity', () => {
    const doc: OpenApi = {
      components: {
        schemas: {
          Binding: {
            oneOf: [
              {
                type: 'object',
                additionalProperties: false,
                properties: { goalId: { type: 'string' }, goalRevision: { type: 'integer' } },
                required: ['goalId', 'goalRevision'],
              },
              {
                type: 'object',
                additionalProperties: false,
                properties: { conversationReplyId: { type: 'string' } },
                required: ['conversationReplyId'],
              },
            ],
          },
        },
      },
      paths: {},
    }
    const before = structuredClone(doc)
    const generated = typesFromOpenApi(doc, '// test')
    assert.match(
      generated,
      /export type Binding = \{ "goalId": string; "goalRevision": number; \} \| \{ "conversationReplyId": string; \};/,
    )
    assert.deepEqual(doc, before, 'type generation never rewrites exclusive runtime validation to anyOf')
  })

  it('preserves oneOf references inside arrays and nullable object fields', () => {
    const doc: OpenApi = {
      components: {
        schemas: {
          Goal: { type: 'string' },
          Reply: { type: 'string' },
          Records: {
            type: 'object',
            properties: {
              bindings: {
                type: 'array',
                items: { oneOf: [{ $ref: '#/components/schemas/Goal' }, { $ref: '#/components/schemas/Reply' }] },
              },
              selected: { oneOf: [{ $ref: '#/components/schemas/Reply' }, { type: 'null' }] },
            },
            required: ['bindings'],
          },
        },
      },
      paths: {},
    }
    assert.match(
      typesFromOpenApi(doc, '// test'),
      /"bindings": ReadonlyArray<Goal \| Reply>; "selected"\?: Reply \| null;/,
    )
  })
})

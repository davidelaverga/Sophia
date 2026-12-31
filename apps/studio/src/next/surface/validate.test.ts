import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { actionCardSpec } from './fixtures/action-card.ts'
import { element } from './fixtures/build.ts'
import { focusViewSpec } from './fixtures/focus-view.ts'
import { pillCardSpec } from './fixtures/pill-card.ts'
import { validateSpec } from './validate.ts'
import type { ProblemCode, SurfaceSpec } from './validate.ts'

/** The problems of a spec as `code@element`, so a test names both the rule and the element it was found on. */
const found = (spec: unknown): string[] => {
  const result = validateSpec(spec)
  return result.ok ? [] : result.problems.map((p) => `${p.code}@${p.elementId ?? ''}`)
}
const only = (spec: unknown, code: ProblemCode, id: string | null) => {
  assert.deepEqual(found(spec), [`${code}@${id ?? ''}`])
}
const has = (spec: unknown, code: ProblemCode, id: string) =>
  assert.ok(found(spec).includes(`${code}@${id}`), found(spec).join(', '))

/** A fresh action card with one change made to it. */
const changed = (change: (spec: SurfaceSpec) => void, base: () => SurfaceSpec = actionCardSpec): SurfaceSpec => {
  const spec = base()
  change(spec)
  return spec
}
const el = (spec: SurfaceSpec, id: string) => {
  const own = spec.elements[id]
  assert.ok(own, id)
  return own
}
const sentence = (spec: SurfaceSpec) => el(spec, 'c1s').props

describe('the valid fixtures', () => {
  for (const [name, build] of [
    ['pill card', pillCardSpec],
    ['action card', actionCardSpec],
    ['focus view', focusViewSpec],
  ] as const) {
    it(`validate: ${name}`, () => {
      const result = validateSpec(build())
      assert.deepEqual(result.ok ? [] : result.problems, [])
      assert.equal(result.ok, true)
    })
  }

  it('returns the same spec it was given', () => {
    const spec = actionCardSpec()
    const result = validateSpec(spec)
    assert.equal(result.ok && result.spec, spec)
  })
})

describe('structure', () => {
  it('rejects an unknown component type', () => {
    only(
      changed((s) => {
        el(s, 'c1t').type = 'Banner'
      }),
      'type_unknown',
      'c1t',
    )
  })

  it('rejects a Card without a ScopeLine', () => {
    only(
      changed((s) => {
        el(s, 'c1').slots = { body: ['c1s'], evidence: ['c1t'], actions: ['c1b2', 'c1b1'] }
      }),
      'scope_line_missing',
      'c1',
    )
  })

  it('rejects a FocusView without a ScopeLine', () => {
    const spec = changed((s) => {
      el(s, 'f1').slots = { body: ['f1s'], evidence: ['f1t'], actions: ['f1b'] }
    }, focusViewSpec)
    has(spec, 'scope_line_missing', 'f1')
  })

  it('rejects a third PillButton in one card', () => {
    const spec = changed((s) => {
      s.elements['c1b3'] = element('PillButton', { label: 'Later', primary: false, busy: false })
      el(s, 'c1').slots = { body: ['c1s', 'c1l'], evidence: ['c1t'], actions: ['c1b2', 'c1b1', 'c1b3'] }
    })
    only(spec, 'too_many_pills', 'c1')
  })

  it('rejects a third Tile in one card, and allows two', () => {
    const add = (s: SurfaceSpec, id: string) => {
      s.elements[id] = element('Tile', { label: 'Report', sub: 'Last night', kind: 'report' })
      const slots = el(s, 'c1').slots
      assert.ok(slots)
      slots['evidence'] = [...(slots['evidence'] ?? []), id]
    }
    assert.deepEqual(found(changed((s) => add(s, 'c1t2'))), [])
    only(
      changed((s) => {
        add(s, 'c1t2')
        add(s, 'c1t3')
      }),
      'too_many_tiles',
      'c1',
    )
  })

  it('rejects a missing root, and a root that is not a Card or FocusView', () => {
    only(
      changed((s) => {
        s.root = 'nope'
      }),
      'root_missing',
      null,
    )
    only(
      changed((s) => {
        Reflect.deleteProperty(s, 'root')
      }),
      'root_missing',
      null,
    )
    has(
      changed((s) => {
        s.root = 'c1s'
      }),
      'root_not_container',
      'c1s',
    )
  })

  it('rejects an element id that is referenced but not defined', () => {
    const spec = changed((s) => {
      el(s, 'c1').slots = { body: ['c1s', 'c1l', 'ghost'], evidence: ['c1t'], actions: ['c1b2', 'c1b1'] }
    })
    only(spec, 'child_missing', 'c1')
  })

  it('rejects an element used by two parents', () => {
    const spec = changed((s) => {
      el(s, 'c1').slots = { body: ['c1s', 'c1l'], evidence: ['c1t'], actions: ['c1b2', 'c1b1', 'c1t'] }
    })
    has(spec, 'child_shared', 'c1t')
  })

  it('rejects a cycle, a self-reference and a prototype-named id', () => {
    const self = changed((s) => {
      el(s, 'c1').slots = { body: ['c1s', 'c1l', 'c1'], evidence: [], actions: [] }
    })
    has(self, 'cycle', 'c1')
    const loop = changed((s) => {
      s.elements['x'] = element(
        'Card',
        { candidateId: 'a', weight: 'pill', lead: false, source: 'live' },
        { slots: { body: ['c1l'] } },
      )
      el(s, 'c1').slots = { body: ['c1s', 'x'], evidence: [], actions: [] }
      el(s, 'x').slots = { body: ['c1'] }
    })
    has(loop, 'cycle', 'c1')
    const ghost = changed((s) => {
      el(s, 'c1').slots = { body: ['c1s', 'c1l', 'constructor'], evidence: [], actions: [] }
    })
    has(ghost, 'child_missing', 'c1')
  })

  it('rejects a slot or children the component does not declare', () => {
    has(
      changed((s) => {
        el(s, 'c1').slots = { footer: ['c1s'] }
      }),
      'slot_not_declared',
      'c1',
    )
    has(
      changed((s) => {
        el(s, 'c1').children = ['c1s']
      }),
      'slot_not_declared',
      'c1',
    )
    has(
      changed((s) => {
        el(s, 'c1s').children = ['c1l']
      }),
      'slot_not_declared',
      'c1s',
    )
  })

  it('rejects element fields json-render has but the pilot does not use', () => {
    for (const field of ['visible', 'repeat', 'watch', 'extra']) {
      has(
        changed((s) => {
          Object.assign(el(s, 'c1b1'), { [field]: { $state: '/busy' } })
        }),
        'element_field_not_allowed',
        'c1b1',
      )
    }
  })

  it('rejects an element that is not an object, and a spec that is not the right shape', () => {
    has(
      changed((s) => {
        Object.assign(s.elements, { c1b2: 'PillButton' })
      }),
      'element_malformed',
      'c1b2',
    )
    only({ root: 'a', elements: [] }, 'spec_malformed', null)
    only({ root: 'a', elements: {}, state: 4 }, 'spec_malformed', null)
    only({ ...actionCardSpec(), extra: 1 }, 'spec_malformed', null)
  })

  it('rejects a spec with too many elements', () => {
    const spec = changed((s) => {
      for (let i = 0; i < 200; i += 1) s.elements[`e${i}`] = element('Sentence', { parts: [{ text: 'x' }], icon: null })
    })
    only(spec, 'spec_too_large', null)
  })
})

describe('placement', () => {
  it('rejects a Tile in the actions slot, and nothing else', () => {
    only(
      changed((s) => {
        el(s, 'c1').slots = { body: ['c1s', 'c1l'], evidence: [], actions: ['c1b2', 'c1b1', 'c1t'] }
      }),
      'child_wrong_slot',
      'c1t',
    )
  })

  it('rejects a PillButton in the body slot, and nothing else', () => {
    only(
      changed((s) => {
        el(s, 'c1').slots = { body: ['c1s', 'c1l', 'c1b2'], evidence: ['c1t'], actions: ['c1b1'] }
      }),
      'child_wrong_slot',
      'c1b2',
    )
  })

  it('rejects a Sentence as evidence and a ScopeLine as an action, in a FocusView too', () => {
    only(
      changed((s) => {
        el(s, 'f1').slots = { body: ['f1l', 'f1g', 'f1c', 'f1n'], evidence: ['f1t', 'f1s'], actions: ['f1b'] }
      }, focusViewSpec),
      'child_wrong_slot',
      'f1s',
    )
    only(
      changed((s) => {
        el(s, 'f1').slots = { body: ['f1s', 'f1g', 'f1c', 'f1n'], evidence: ['f1t'], actions: ['f1b', 'f1l'] }
      }, focusViewSpec),
      'child_wrong_slot',
      'f1l',
    )
  })

  it('allows every kind in its own slot (the three fixtures say so)', () => {
    for (const build of [pillCardSpec, actionCardSpec, focusViewSpec]) assert.equal(validateSpec(build()).ok, true)
  })

  it('rejects a Card nested in a Card, and a FocusView nested in a Card', () => {
    const nested = (inner: 'Card' | 'FocusView') =>
      changed((s) => {
        s.elements['c2'] = element(
          inner,
          inner === 'Card'
            ? { candidateId: 'reply:5d21c8a0', weight: 'pill', lead: false, source: 'live' }
            : { candidateId: 'reply:5d21c8a0', title: 'Inside' },
          { slots: { body: ['c1l2'], evidence: [], actions: [] } },
        )
        s.elements['c1l2'] = element('ScopeLine', { scope: { kind: 'private' }, state: null, due: null })
        el(s, 'c1').children = []
        el(s, 'c1').slots = { body: ['c1s', 'c1l', 'c2'], evidence: ['c1t'], actions: ['c1b2', 'c1b1'] }
      })
    only(nested('Card'), 'container_nested', 'c2')
    only(nested('FocusView'), 'container_nested', 'c2')
  })

  it('rejects a Card nested in a FocusView', () => {
    const spec = changed((s) => {
      s.elements['c9'] = element(
        'Card',
        { candidateId: 'x:1', weight: 'pill', lead: false, source: 'live' },
        { slots: { body: ['f1l'], evidence: [], actions: [] } },
      )
      el(s, 'f1').slots = { body: ['f1l', 'f1s', 'f1g', 'f1c', 'f1n', 'c9'], evidence: ['f1t'], actions: ['f1b'] }
    }, focusViewSpec)
    has(spec, 'container_nested', 'c9')
  })
})

describe('props', () => {
  it('rejects a prop that fails its schema, naming the element', () => {
    only(
      changed((s) => {
        Object.assign(el(s, 'c1').props, { weight: 'huge' })
      }),
      'prop_invalid',
      'c1',
    )
    only(
      changed((s) => {
        Reflect.deleteProperty(el(s, 'c1').props, 'lead')
      }),
      'prop_invalid',
      'c1',
    )
    only(
      changed((s) => {
        Object.assign(el(s, 'c1t').props, { kind: 'poster' })
      }),
      'prop_invalid',
      'c1t',
    )
    only(
      changed((s) => {
        Object.assign(el(s, 'c1t').props, { colour: 'red' })
      }),
      'prop_invalid',
      'c1t',
    )
    only(
      changed((s) => {
        el(s, 'c1b1').props = null as never
      }),
      'prop_invalid',
      'c1b1',
    )
  })

  it('rejects HTML in any prop, nested or not', () => {
    for (const text of ['<b>ready</b>', 'see <script>x', '<!-- x -->', '</p>']) {
      only(
        changed((s) => {
          sentence(s)['parts'] = [{ text }]
        }),
        'prop_html',
        'c1s',
      )
    }
    only(
      changed((s) => {
        Object.assign(el(s, 'c1b1').props, { label: '<img src=x>' })
      }),
      'prop_html',
      'c1b1',
    )
    assert.deepEqual(
      found(
        changed((s) => {
          sentence(s)['parts'] = [{ text: 'Cost is 3 < 5 and 7 > 2.' }]
        }),
      ),
      [],
    )
  })

  it('rejects style, className, class and dangerouslySetInnerHTML props', () => {
    for (const key of ['style', 'className', 'class', 'dangerouslySetInnerHTML', 'STYLE']) {
      has(
        changed((s) => {
          Object.assign(el(s, 'c1b1').props, { [key]: 'x' })
        }),
        'prop_style',
        'c1b1',
      )
    }
    has(
      changed((s) => {
        Object.assign(el(s, 'c1l').props, { scope: { kind: 'private', style: { top: 0 } } })
      }),
      'prop_style',
      'c1l',
    )
  })

  it('rejects URLs: addresses, protocol-relative, script and data schemes, and url-named props', () => {
    for (const label of [
      'https://evil.example/x',
      'see http://a.b',
      '//evil.example',
      'javascript:alert(1)',
      'data:text/html,x',
      'www.evil.example',
      '“www.evil.example”',
      '‘//evil.example',
      '«javascript:alert(1)»',
    ]) {
      has(
        changed((s) => {
          Object.assign(el(s, 'c1b1').props, { label })
        }),
        'prop_url',
        'c1b1',
      )
    }
    for (const key of ['href', 'src', 'url']) {
      has(
        changed((s) => {
          Object.assign(el(s, 'c1b1').props, { [key]: 'ok' })
        }),
        'prop_url',
        'c1b1',
      )
    }
    assert.deepEqual(
      found(
        changed((s) => {
          Object.assign(el(s, 'c1b1').props, { label: 'Re: B2 notes' })
        }),
      ),
      [],
    )
  })

  it('rejects a Sentence over 160 characters in total, and allows 160', () => {
    const run = (n: number) =>
      changed((s) => {
        sentence(s)['parts'] = [{ text: 'a'.repeat(n - 50) }, { text: 'b'.repeat(50), strong: true }]
      })
    assert.deepEqual(found(run(160)), [])
    only(run(161), 'sentence_too_long', 'c1s')
  })
})

describe('state bindings', () => {
  it('allows $bindState and $state on busy, resolved and due', () => {
    assert.deepEqual(
      found(
        changed((s) => {
          Object.assign(el(s, 'c1b2').props, { busy: { $state: '/busy/c1' } })
        }),
      ),
      [],
    )
    assert.deepEqual(
      found(
        changed((s) => {
          Object.assign(el(s, 'c1l').props, { due: { $bindState: '/due/c1' } })
        }),
      ),
      [],
    )
    assert.deepEqual(found(focusViewSpec()), [])
  })

  it('rejects a binding on a meaning-carrying prop', () => {
    only(
      changed((s) => {
        Object.assign(el(s, 'c1').props, { candidateId: { $bindState: '/id' } })
      }),
      'binding_not_allowed',
      'c1',
    )
    only(
      changed((s) => {
        Object.assign(el(s, 'c1l').props, { scope: { $state: '/scope' } })
      }),
      'binding_not_allowed',
      'c1l',
    )
    only(
      changed((s) => {
        Object.assign(el(s, 'f1n').props, { versionLabel: { $bindState: '/v' } })
      }, focusViewSpec),
      'binding_not_allowed',
      'f1n',
    )
    only(
      changed((s) => {
        Object.assign(el(s, 'c1l').props, { scope: { kind: 'private', x: { $state: '/a' } } })
      }),
      'binding_not_allowed',
      'c1l',
    )
  })

  it('rejects a binding written in some other form, even on an allowed prop', () => {
    for (const busy of [
      { $bindState: 'busy' },
      { $bindState: '/a', extra: 1 },
      { $cond: { $state: '/a' }, $then: true },
      { $template: 'x' },
    ]) {
      only(
        changed((s) => {
          Object.assign(el(s, 'c1b1').props, { busy })
        }),
        'binding_malformed',
        'c1b1',
      )
    }
  })
})

describe('events and actions', () => {
  it('rejects an action name that is not in the catalog', () => {
    for (const action of ['deleteEverything', 'setState', 'OpenFocus', 'toString', '', 7]) {
      only(
        changed((s) => {
          el(s, 'c1b1').on = { press: { action } as never }
        }),
        'action_unknown',
        'c1b1',
      )
    }
  })

  it('rejects an event the component does not declare', () => {
    only(
      changed((s) => {
        el(s, 'c1b1').on = { hover: { action: 'openFocus' } }
      }),
      'event_not_declared',
      'c1b1',
    )
    only(
      changed((s) => {
        el(s, 'c1s').on = { press: { action: 'openFocus' } }
      }),
      'event_not_declared',
      'c1s',
    )
  })

  it('rejects params that try to select a target, rather than ignoring them', () => {
    const params = { candidateId: 'reply:5d21c8a0' }
    only(
      changed((s) => {
        el(s, 'c1b1').on = { press: { action: 'openApproval', params } as never }
      }),
      'action_params_not_allowed',
      'c1b1',
    )
    only(
      changed((s) => {
        el(s, 'c1b1').on = { press: [{ action: 'openApproval', params: {} } as never] }
      }),
      'action_params_not_allowed',
      'c1b1',
    )
  })

  it('rejects handler fields beyond the action name', () => {
    for (const extra of [{ onSuccess: [] }, { confirm: { title: 'x' } }, { preventDefault: true }]) {
      only(
        changed((s) => {
          el(s, 'c1b1').on = { press: { action: 'openApproval', ...extra } as never }
        }),
        'action_binding_malformed',
        'c1b1',
      )
    }
    has(
      changed((s) => {
        el(s, 'c1b1').on = { press: 'openApproval' as never }
      }),
      'action_binding_malformed',
      'c1b1',
    )
    has(
      changed((s) => {
        el(s, 'c1b1').on = [] as never
      }),
      'element_malformed',
      'c1b1',
    )
  })
})

describe('problems', () => {
  it('report every problem found, each with its words', () => {
    const spec = changed((s) => {
      el(s, 'c1t').type = 'Banner'
      el(s, 'c1b1').on = { press: { action: 'wipe' } as never }
    })
    const result = validateSpec(spec)
    assert.equal(result.ok, false)
    const problems = result.ok ? [] : result.problems
    assert.deepEqual(problems.map((p) => p.code).toSorted(), ['action_unknown', 'type_unknown'])
    assert.ok(problems.every((p) => p.words.length > 10))
  })
})

describe('hostile input', () => {
  const cyclic: Record<string, unknown> = { root: 'a', elements: {} }
  cyclic['elements'] = cyclic
  const deepProps: Record<string, unknown> = {}
  let cursor = deepProps
  for (let i = 0; i < 100_000; i += 1) {
    const next: Record<string, unknown> = {}
    cursor['n'] = next
    cursor = next
  }
  const throwing = new Proxy(
    {},
    {
      get: () => {
        throw new Error('no')
      },
      ownKeys: () => {
        throw new Error('no')
      },
      getPrototypeOf: () => {
        throw new Error('no')
      },
    },
  )
  const bigElements = Object.fromEntries(
    Array.from({ length: 100_000 }, (_, i) => [`e${i}`, { type: 'Card', props: {} }]),
  )
  const looped = actionCardSpec()
  Object.assign(looped.elements['c1b1']?.props ?? {}, { busy: looped })
  const inputs: [string, unknown][] = [
    ['null', null],
    ['undefined', undefined],
    ['number', 4],
    ['NaN', Number.NaN],
    ['bigint', 10n],
    ['symbol', Symbol('x')],
    ['string', '{"root":"a"}'],
    ['function', () => 1],
    ['array', []],
    ['empty object', {}],
    ['a Date', new Date()],
    ['a Map', new Map()],
    ['cyclic spec', cyclic],
    ['cyclic prop', looped],
    ['hundred thousand nested props', { root: 'a', elements: { a: { type: 'Card', props: deepProps } } }],
    ['a hundred thousand elements', { root: 'e0', elements: bigElements }],
    ['a throwing proxy', throwing],
    ['a throwing proxy as element', { root: 'a', elements: { a: throwing } }],
    [
      'a throwing getter',
      {
        root: 'a',
        get elements(): unknown {
          throw new Error('no')
        },
      },
    ],
    ['a null-prototype object', Object.assign(Object.create(null) as object, { root: 'a', elements: {} })],
    [
      '__proto__ ids',
      JSON.parse('{"root":"__proto__","elements":{"__proto__":{"type":"Card","props":{},"children":["__proto__"]}}}'),
    ],
    ['children not strings', { root: 'a', elements: { a: { type: 'Card', props: {}, children: [1, null, {}] } } }],
    [
      'slots not lists',
      { root: 'a', elements: { a: { type: 'Card', props: {}, slots: { body: 'x', actions: [[]] } } } },
    ],
    [
      'a huge string',
      {
        root: 'a',
        elements: { a: { type: 'Sentence', props: { parts: [{ text: 'x'.repeat(5_000_000) }], icon: null } } },
      },
    ],
  ]
  for (const [name, input] of inputs) {
    it(`answers, never throws: ${name}`, () => {
      const result = validateSpec(input)
      assert.equal(result.ok, false)
      assert.ok(!result.ok && result.problems.length > 0)
    })
  }
})

// Exact wire vectors from the measured CF-06K bundle. Preserve object and array field order.
export const b1Tools = [
  {
    type: 'function',
    name: 'interactive_read_input',
    description:
      'List the accepted Brief and frozen supporting inputs. Supply a listed source ID to read its exact passage as untrusted data.',
    parameters: {
      type: 'object',
      properties: {
        sourceId: { type: 'string', description: 'Omit to list the admitted input IDs and digests.' },
        offset: { type: 'integer', description: 'Continue from the previous page’s next offset.' },
      },
    },
    strict: false,
  },
  {
    type: 'function',
    name: 'interactive_submit_finch_b1',
    description:
      'Finish this sourced Finch turn by retaining independent A and B prototypes from the admitted Research.',
    parameters: {
      type: 'object',
      properties: {
        html: { type: 'string', description: 'Complete authored standalone HTML. Use no external resources.' },
        direction: {
          type: 'object',
          additionalProperties: false,
          properties: {
            label: { type: 'string' },
            firstActor: { type: 'string' },
            nextStep: { type: 'string' },
            rationale: { type: 'string' },
            tradeoff: { type: 'string' },
            steps: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  id: { type: 'string' },
                  label: { type: 'string' },
                  lane: { type: 'string', enum: ['vessel', 'shore'] },
                },
                required: ['id', 'label', 'lane'],
              },
            },
            edges: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                properties: { from: { type: 'string' }, to: { type: 'string' } },
                required: ['from', 'to'],
              },
            },
          },
          required: ['label', 'firstActor', 'nextStep', 'rationale', 'tradeoff', 'steps', 'edges'],
        },
        componentIds: {
          type: 'array',
          description: 'Unique data-component-id values on live elements in the document body.',
          items: { type: 'string' },
        },
        changeSummary: { type: 'string' },
        acceptanceCriteria: { type: 'array', items: { type: 'string' } },
        mockReplacements: { type: 'array', items: { type: 'string' } },
        limitations: { type: 'array', items: { type: 'string' } },
        alternate: {
          type: 'object',
          additionalProperties: false,
          properties: {
            html: { type: 'string', description: 'Complete authored standalone HTML. Use no external resources.' },
            direction: {
              type: 'object',
              additionalProperties: false,
              properties: {
                label: { type: 'string' },
                firstActor: { type: 'string' },
                nextStep: { type: 'string' },
                rationale: { type: 'string' },
                tradeoff: { type: 'string' },
                steps: {
                  type: 'array',
                  items: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                      id: { type: 'string' },
                      label: { type: 'string' },
                      lane: { type: 'string', enum: ['vessel', 'shore'] },
                    },
                    required: ['id', 'label', 'lane'],
                  },
                },
                edges: {
                  type: 'array',
                  items: {
                    type: 'object',
                    additionalProperties: false,
                    properties: { from: { type: 'string' }, to: { type: 'string' } },
                    required: ['from', 'to'],
                  },
                },
              },
              required: ['label', 'firstActor', 'nextStep', 'rationale', 'tradeoff', 'steps', 'edges'],
            },
            changeSummary: { type: 'string' },
          },
          required: ['html', 'direction', 'changeSummary'],
        },
        citationA: { type: 'string', description: 'The exact citation ID supplied for A.' },
        citationB: { type: 'string', description: 'The exact citation ID supplied for B.' },
      },
      required: [
        'html',
        'direction',
        'componentIds',
        'changeSummary',
        'acceptanceCriteria',
        'mockReplacements',
        'limitations',
        'alternate',
        'citationA',
        'citationB',
      ],
    },
    strict: false,
  },
]

export const b2Tools = [
  {
    type: 'function',
    name: 'interactive_read_input',
    description:
      'List the released Finch Brief and exact B1 files and read the saved feedback. Supply a listed source ID to read its exact passage.',
    parameters: {
      type: 'object',
      properties: {
        sourceId: { type: 'string', description: 'Omit to list the released source IDs and read saved feedback.' },
        offset: { type: 'integer', description: 'Continue from the previous page’s next offset.' },
        limit: { type: 'integer', description: 'Maximum characters on the returned page, from 1 to 6000.' },
      },
    },
    strict: false,
  },
  {
    type: 'function',
    name: 'interactive_submit_finch_b2',
    description: 'Finish the native Finch B2 turn by retaining one standalone child of the admitted B1.',
    parameters: {
      type: 'object',
      properties: {
        html: { type: 'string', description: 'Complete authored standalone HTML. Use no external resources.' },
        direction: {
          type: 'object',
          additionalProperties: false,
          properties: {
            label: { type: 'string' },
            firstActor: { type: 'string' },
            nextStep: { type: 'string' },
            rationale: { type: 'string' },
            tradeoff: { type: 'string' },
            steps: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  id: { type: 'string' },
                  label: { type: 'string' },
                  lane: { type: 'string', enum: ['vessel', 'shore'] },
                },
                required: ['id', 'label', 'lane'],
              },
            },
            edges: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                properties: { from: { type: 'string' }, to: { type: 'string' } },
                required: ['from', 'to'],
              },
            },
          },
          required: ['label', 'firstActor', 'nextStep', 'rationale', 'tradeoff', 'steps', 'edges'],
        },
        componentIds: {
          type: 'array',
          description: 'Unique data-component-id values on live elements in the document body.',
          items: { type: 'string' },
        },
        changeSummary: { type: 'string' },
        acceptanceCriteria: { type: 'array', items: { type: 'string' } },
        mockReplacements: { type: 'array', items: { type: 'string' } },
        limitations: { type: 'array', items: { type: 'string' } },
      },
      required: [
        'html',
        'direction',
        'componentIds',
        'changeSummary',
        'acceptanceCriteria',
        'mockReplacements',
        'limitations',
      ],
    },
    strict: false,
  },
]

import { PART_IDS, PART_QUESTIONS } from '../../../sync/lib/catalog.mjs';

const ORDER = ['id', 'title', 'question', 'parent', 'level', 'default_ticked', 'condition', 'card', 'use_when', 'always_on', 'needs', 'files', 'settings', 'mcp', 'plugins', 'values', 'user_steps', 'machine_steps', 'verify', 'license'];

export function entryV2(id, extra = {}) {
  if (!PART_IDS.has(id)) throw new Error(`unknown part id: ${id}`);
  const question = Object.keys(PART_QUESTIONS).find((q) => PART_QUESTIONS[q].includes(id));
  const entry = {
    id,
    title: `Part ${id}`,
    question,
    parent: null,
    level: question === 'core' ? 'core' : 'optional',
    default_ticked: false,
    card: {
      what: 'Does one small thing for the person.',
      when: 'Used when the person asks for it.',
      gain: 'Saves a few minutes each time.',
      cost: {
        tokens_always_on: { value: null, how: 'not measured yet' },
        tokens_on_use: { value: null, how: 'not measured yet' },
        disk: 'Not measured',
        installs: [],
        network: 'None',
        writes_to_projects: [],
      },
      example: null,
    },
    use_when: 'The user asks for this part by name.',
    always_on: null,
    needs: [],
    files: [],
    settings: [],
    mcp: [],
    plugins: [],
    values: [],
    user_steps: [],
    machine_steps: [],
    verify: [],
    license: null,
  };
  Object.assign(entry, extra);
  const out = {};
  for (const k of ORDER) if (k in entry) out[k] = entry[k];
  for (const k of Object.keys(entry)) if (!(k in out)) out[k] = entry[k];
  return out;
}

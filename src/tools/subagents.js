// Tool schemas/handlers for named reusable subagent profiles.
const fn = (name, description, properties = {}, required = []) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required } },
});

export const SUBAGENT_PROFILE_TOOL_DEFINITIONS = [
  fn(
    'create_subagent_profile',
    'Create a named reusable subagent profile stored in data/agents.json (name, description, systemPrompt, allowedTools).',
    {
      name: { type: 'string', description: 'Profile name (letters, numbers, - _ .).' },
      description: { type: 'string', description: 'Short description of what this subagent does.' },
      systemPrompt: { type: 'string', description: 'Role/system instructions for the subagent.' },
      allowedTools: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional tool allowlist for this profile.',
      },
    },
    ['name', 'systemPrompt']
  ),
  fn(
    'list_subagent_profiles',
    'List saved reusable subagent profiles.',
    {},
    []
  ),
  fn(
    'run_subagent_profile',
    'Run a saved subagent profile by name with a task (optionally several tasks in parallel).',
    {
      name: { type: 'string', description: 'Profile name.' },
      task: { type: 'string', description: 'Task for the subagent.' },
      context: { type: 'string', description: 'Optional extra context.' },
      tasks: {
        type: 'array',
        items: {
          type: 'object',
          properties: { task: { type: 'string' }, context: { type: 'string' } },
          required: ['task'],
        },
        description: 'Optional up to 4 parallel tasks.',
      },
    },
    ['name']
  ),
];

export function createSubagentProfileHandlers({ config, runSubagent = null } = {}) {
  const getStore = async () => {
    const { SubagentProfileStore } = await import('../subagent-profiles.js');
    return new SubagentProfileStore(config.agentsFile);
  };
  return {
    async create_subagent_profile(args) {
      const store = await getStore();
      const profile = store.create({
        name: args.name,
        description: args.description,
        systemPrompt: args.systemPrompt,
        allowedTools: args.allowedTools,
      });
      return `Created subagent profile "${profile.name}".\n${JSON.stringify(profile)}`;
    },
    async list_subagent_profiles() {
      const store = await getStore();
      const list = store.list();
      if (!list.length) return 'No subagent profiles yet.';
      return list
        .map((p) => `${p.name} — ${p.description || '(no description)'} — tools: ${p.allowedTools?.length ? p.allowedTools.join(', ') : 'default'}`)
        .join('\n');
    },
    async run_subagent_profile(args) {
      if (!runSubagent) throw new Error('Subagents are not available in this context.');
      if (Array.isArray(args.tasks) && args.tasks.length) {
        return runSubagent({
          profile: args.name,
          tasks: args.tasks.map((t) => ({ task: t.task, context: t.context, profile: args.name })),
        });
      }
      return runSubagent({ profile: args.name, task: args.task, context: args.context });
    },
  };
}

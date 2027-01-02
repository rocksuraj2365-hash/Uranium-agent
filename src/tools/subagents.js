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

// ---- Async background subagent tools (CREAO-style) ----
export const SUBAGENT_ASYNC_TOOL_DEFINITIONS = [
  fn(
    'spawn_subagents',
    'Start one or more subagent jobs in the background and return immediately with child job ids/status "queued". The parent turn does NOT wait; when each job completes, its result is appended to this chat automatically (unless autoNotify:false). Each brief can specify title, goal, optional file, context, profile (or agent/profile id), optional deployOnComplete and autoNotify (default true).',
    {
      briefs: {
        type: 'array',
        description: 'Up to 4 briefs: [{title, goal, file?, context?, profile?, agent?, tools?, deployOnComplete?, autoNotify?}]',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Short title for the job.' },
            goal: { type: 'string', description: 'Full, self-contained goal/instructions.' },
            task: { type: 'string', description: 'Alias for goal.' },
            file: { type: 'string', description: 'Optional workspace file path relevant to the brief.' },
            context: { type: 'string', description: 'Optional extra context.' },
            profile: { type: 'string', description: 'Optional saved subagent profile name.' },
            agent: { type: 'string', description: 'Alias for profile.' },
            tools: { type: 'array', items: { type: 'string' }, description: 'Optional tool allowlist.' },
            deployOnComplete: { type: 'boolean', description: 'Deploy automatically when the job completes.' },
            autoNotify: { type: 'boolean', description: 'Append completion result to parent chat (default true).' },
          },
          required: ['goal'],
        },
      },
    },
    ['briefs']
  ),
  fn(
    'message_agent',
    'Send a follow-up or new brief to an existing child job id (or saved profile name). Running jobs are steered; completed jobs start a follow-up job in the same parent chat.',
    {
      target: { type: 'string', description: 'Child job id or saved profile name.' },
      message: { type: 'string', description: 'Follow-up brief/message.' },
      goal: { type: 'string', description: 'Alias for message.' },
      context: { type: 'string', description: 'Optional extra context.' },
      title: { type: 'string', description: 'Optional job title.' },
      deployOnComplete: { type: 'boolean', description: 'Deploy when the follow-up completes.' },
      autoNotify: { type: 'boolean', description: 'Append result to parent chat (default true).' },
    },
    ['target', 'message']
  ),
  fn(
    'read_subagent',
    'Read a subagent job status and its latest result.',
    { id: { type: 'string', description: 'Subagent job id.' } },
    ['id']
  ),
  fn(
    'steer_subagent',
    'Inject guidance into a running (or queued) subagent job. The guidance is applied before its next step.',
    {
      id: { type: 'string', description: 'Subagent job id.' },
      message: { type: 'string', description: 'Guidance for the subagent.' },
      guidance: { type: 'string', description: 'Alias for message.' },
    },
    ['id']
  ),
  fn(
    'stop_subagent',
    'Cancel a queued or running subagent job.',
    { id: { type: 'string', description: 'Subagent job id.' } },
    ['id']
  ),
  fn(
    'list_subagents',
    'List background subagent jobs (with status/results) and saved subagent profiles.',
    { status: { type: 'string', description: 'Optional status filter: queued, running, completed, failed, cancelled.' } },
    []
  ),
];

export function createAsyncSubagentHandlers({ config, runtime = null } = {}) {
  const requireRuntime = () => {
    if (!runtime) throw new Error('Background subagents are not available in this context.');
    return runtime;
  };
  const getStore = async () => {
    const { SubagentProfileStore } = await import('../subagent-profiles.js');
    return new SubagentProfileStore(config.agentsFile);
  };
  return {
    async spawn_subagents(args, ctx) {
      const rt = requireRuntime();
      const briefs = Array.isArray(args?.briefs)
        ? args.briefs
        : Array.isArray(args?.tasks)
          ? args.tasks
          : args?.goal || args?.task || args?.message
            ? [args]
            : [];
      return {
        ok: true,
        jobs: rt.spawnBriefs(briefs, { session: ctx?.session || null, parentSessionId: ctx?.session?.id || null }),
        note: 'Subagent jobs started in the background. Results will be posted back into this chat automatically.',
      };
    },
    async message_agent(args, ctx) {
      const rt = requireRuntime();
      return rt.messageAgent(args || {}, {
        session: ctx?.session || null,
        parentSessionId: ctx?.session?.id || null,
      });
    },
    async read_subagent(args) {
      const rt = requireRuntime();
      const job = rt.readJob(args?.id);
      if (!job) throw new Error(`Subagent job "${args?.id}" not found.`);
      return { ...job, job };
    },
    async steer_subagent(args) {
      const rt = requireRuntime();
      return rt.steerJob(args?.id, args?.message ?? args?.guidance);
    },
    async stop_subagent(args) {
      const rt = requireRuntime();
      return rt.stopJob(args?.id);
    },
    async list_subagents(args) {
      const rt = requireRuntime();
      const store = await getStore();
      return { jobs: rt.listJobs({ status: args?.status || null }), profiles: store.list() };
    },
  };
}

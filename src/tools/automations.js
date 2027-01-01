// Tool schemas and handlers for automations / scheduling.
const fn = (name, description, properties = {}, required = []) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required } },
});

export const AUTOMATION_TOOL_DEFINITIONS = [
  fn(
    'create_automation',
    'Create a persistent scheduled automation that runs a prompt on a schedule. schedule is "every N minutes" or a 5-field cron expression (minute hour dom month dow).',
    {
      name: { type: 'string', description: 'Short name for the automation.' },
      schedule: { type: 'string', description: 'Cron (5 fields) or "every N minutes".' },
      prompt: { type: 'string', description: 'Prompt to run when the automation fires.' },
      enabled: { type: 'boolean', description: 'Whether it starts enabled (default true).' },
    },
    ['name', 'schedule', 'prompt']
  ),
  fn(
    'list_automations',
    'List all saved automations with schedule, enabled state and next/last run times.',
    {},
    []
  ),
  fn(
    'update_automation',
    'Update an automation by id: enable/disable, rename, change schedule or prompt.',
    {
      id: { type: 'string', description: 'Automation id.' },
      name: { type: 'string', description: 'Optional new name.' },
      schedule: { type: 'string', description: 'Optional new cron or "every N minutes".' },
      prompt: { type: 'string', description: 'Optional new prompt.' },
      enabled: { type: 'boolean', description: 'Enable or disable the automation.' },
    },
    ['id']
  ),
  fn(
    'delete_automation',
    'Delete a saved automation by id.',
    { id: { type: 'string', description: 'Automation id.' } },
    ['id']
  ),
  fn(
    'run_automation_now',
    'Run a saved automation immediately (regardless of schedule/enabled state) and return its result.',
    { id: { type: 'string', description: 'Automation id.' } },
    ['id']
  ),
];

export function createAutomationHandlers({ config, runAutomationNowFn = null } = {}) {
  const getStore = async () => {
    const { AutomationStore } = await import('../automations.js');
    return new AutomationStore(config.automationsFile);
  };
  return {
    async create_automation(args) {
      const { formatAutomation } = await import('../automations.js');
      const store = await getStore();
      const item = store.create({
        name: args.name,
        schedule: args.schedule,
        prompt: args.prompt,
        enabled: args.enabled !== false,
      });
      return `Created automation ${item.id} (${item.name}) — ${item.schedule}, next run: ${item.nextRunAt || 'disabled'}\n${JSON.stringify(formatAutomation(item))}`;
    },
    async list_automations() {
      const { formatAutomationList } = await import('../automations.js');
      const store = await getStore();
      return formatAutomationList(store.list());
    },
    async update_automation(args) {
      const { formatAutomation } = await import('../automations.js');
      const store = await getStore();
      const updated = store.update(args.id, {
        name: args.name,
        schedule: args.schedule,
        prompt: args.prompt,
        enabled: args.enabled,
      });
      if (!updated) throw new Error(`Automation "${args.id}" not found.`);
      return `Updated automation ${updated.id} (${updated.name}) — ${updated.enabled ? 'enabled' : 'disabled'}\n${JSON.stringify(formatAutomation(updated))}`;
    },
    async delete_automation(args) {
      const store = await getStore();
      const ok = store.delete(args.id);
      if (!ok) throw new Error(`Automation "${args.id}" not found.`);
      return `Deleted automation ${args.id}.`;
    },
    async run_automation_now(args) {
      if (!runAutomationNowFn) throw new Error('Automations are not available in this context.');
      const res = await runAutomationNowFn(args.id);
      if (res.error) return `Automation run failed: ${res.error}`;
      return `Automation ran (${res.status}): ${res.result?.reply ?? res.automation?.lastResult ?? '(no reply)'}`;
    },
  };
}

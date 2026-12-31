// Tool registry: OpenAI function-calling schemas + local executors.
import { classifyBashCommand, runBash } from './bash.js';
import { readFile, writeFile, editFile, listDir, grep, find } from './fs-tools.js';
import { webSearch, webFetch } from './web.js';
import { remember, recall } from './memory.js';
import { generateImage } from './image.js';

const fn = (name, description, properties = {}, required = []) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required } },
});

export const TOOL_DEFINITIONS = [
  fn(
    'bash',
    'Run a shell command inside the workspace. Returns exit code, stdout and stderr. Commands that write/delete or are otherwise risky need user approval.',
    {
      command: { type: 'string', description: 'Shell command to execute.' },
      cwd: { type: 'string', description: 'Working directory relative to workspace root (default ".").' },
      timeout: { type: 'integer', description: 'Timeout in milliseconds (default 30000, max 120000).' },
    },
    ['command']
  ),
  fn(
    'read_file',
    'Read a text file inside the workspace with line numbers.',
    {
      path: { type: 'string', description: 'File path relative to workspace root.' },
      offset: { type: 'integer', description: '1-based starting line (default 1).' },
      limit: { type: 'integer', description: 'Max lines to return (default 400).' },
    },
    ['path']
  ),
  fn(
    'write_file',
    'Create or overwrite a file inside the workspace. Parent folders are created automatically.',
    {
      path: { type: 'string', description: 'File path relative to workspace root.' },
      content: { type: 'string', description: 'Full file content.' },
    },
    ['path', 'content']
  ),
  fn(
    'edit_file',
    'Replace an exact text fragment in a file. old_text must match exactly and uniquely (or set replace_all).',
    {
      path: { type: 'string', description: 'File path relative to workspace root.' },
      old_text: { type: 'string', description: 'Exact text to replace.' },
      new_text: { type: 'string', description: 'Replacement text.' },
      replace_all: { type: 'boolean', description: 'Replace every occurrence (default false).' },
    },
    ['path', 'old_text', 'new_text']
  ),
  fn(
    'list_dir',
    'List files and folders in a workspace directory.',
    { path: { type: 'string', description: 'Directory relative to workspace root (default ".").' } },
    []
  ),
  fn(
    'grep',
    'Search file contents with a regular expression inside the workspace.',
    {
      pattern: { type: 'string', description: 'JavaScript regular expression.' },
      path: { type: 'string', description: 'Directory or file to search (default ".").' },
      glob: { type: 'string', description: 'Optional filename glob filter, e.g. "*.js" or "**/*.md".' },
      ignore_case: { type: 'boolean', description: 'Case-insensitive search.' },
      max_results: { type: 'integer', description: 'Max matching lines (default 60).' },
    },
    ['pattern']
  ),
  fn(
    'find',
    'Find files by glob pattern inside the workspace.',
    {
      pattern: { type: 'string', description: 'Glob pattern, e.g. "**/*.js".' },
      path: { type: 'string', description: 'Directory to search (default ".").' },
    },
    ['pattern']
  ),
  fn(
    'web_search',
    'Search the web. Uses Tavily/Brave if an API key is configured, otherwise free DuckDuckGo HTML.',
    {
      query: { type: 'string', description: 'Search query.' },
      count: { type: 'integer', description: 'Number of results (1-10, default 5).' },
    },
    ['query']
  ),
  fn(
    'web_fetch',
    'Fetch a public web page and return readable markdown-ish text.',
    {
      url: { type: 'string', description: 'Absolute http(s) URL.' },
      max_chars: { type: 'integer', description: 'Max characters to return (default 12000).' },
    },
    ['url']
  ),
  fn(
    'remember',
    'Save a durable fact about the user or project into ./memory/*.md.',
    {
      fact: { type: 'string', description: 'The fact to remember, one clear sentence.' },
      file: { type: 'string', description: 'Optional memory file name without .md (default "facts").' },
    },
    ['fact']
  ),
  fn(
    'recall',
    'Search saved memory files for facts matching a query. Omit query to list recent memories.',
    {
      query: { type: 'string', description: 'Keywords to search for.' },
      limit: { type: 'integer', description: 'Max memories to return (default 15).' },
    },
    []
  ),
  fn(
    'spawn_subagent',
    'Run a child agent with its own prompt to research or do a focused subtask, and get its final answer back. Subagents cannot spawn further subagents and cannot run risky bash commands.',
    {
      task: { type: 'string', description: 'Full, self-contained instructions for the subagent.' },
      context: { type: 'string', description: 'Optional extra context the subagent should know.' },
    },
    ['task']
  ),
  fn(
    'generate_image',
    'Optionally generate an image from a text prompt (only when xAI Grok image tool is enabled; otherwise returns a skip notice).',
    {
      prompt: { type: 'string', description: 'Image description.' },
      aspect_ratio: { type: 'string', description: 'Optional aspect ratio hint.' },
    },
    ['prompt']
  ),
];

export const TOOL_NAMES = TOOL_DEFINITIONS.map((t) => t.function.name);
export const SUBAGENT_BLOCKED_TOOLS = new Set(['spawn_subagent']);

export function createToolkit({ config, runSubagent, fetchImpl = globalThis.fetch }) {
  const root = config.workspaceRoot;
  const fsOpts = { maxOutput: config.maxToolOutput };

  const handlers = {
    async bash(args) {
      return runBash(root, args, { maxOutput: config.maxToolOutput });
    },
    async read_file(args) {
      return readFile(root, args, fsOpts);
    },
    async write_file(args) {
      return writeFile(root, args);
    },
    async edit_file(args) {
      return editFile(root, args);
    },
    async list_dir(args) {
      return listDir(root, args);
    },
    async grep(args) {
      return grep(root, args);
    },
    async find(args) {
      return find(root, args);
    },
    async web_search(args) {
      return webSearch(args.query, { count: args.count, config, fetchImpl });
    },
    async web_fetch(args) {
      return webFetch(args.url, { maxChars: args.max_chars || 12000, fetchImpl });
    },
    async remember(args) {
      return remember(config.memoryDir, args);
    },
    async recall(args) {
      return recall(config.memoryDir, args);
    },
    async spawn_subagent(args) {
      if (!runSubagent) throw new Error('Subagents are not available in this context.');
      return runSubagent(args);
    },
    async generate_image(args) {
      return generateImage(args, { config, fetchImpl });
    },
  };

  /** Returns null when no approval is needed, else { risk, reasons, description }. */
  function approvalFor(name, args) {
    if (name !== 'bash') return null;
    const command = String(args?.command || '');
    const { risky, reasons } = classifyBashCommand(command);
    if (!risky) return null;
    return {
      risk: 'high',
      reasons,
      description: `Run shell command: ${command.length > 400 ? `${command.slice(0, 400)}…` : command}`,
    };
  }

  function definitions({ isSubagent = false } = {}) {
    if (!isSubagent) return TOOL_DEFINITIONS;
    return TOOL_DEFINITIONS.filter((t) => !SUBAGENT_BLOCKED_TOOLS.has(t.function.name));
  }

  async function execute(name, args, { isSubagent = false } = {}) {
    if (isSubagent && SUBAGENT_BLOCKED_TOOLS.has(name)) {
      return 'Error: subagents cannot use this tool.';
    }
    const handler = handlers[name];
    if (!handler) return `Error: unknown tool "${name}".`;
    try {
      const result = await handler(args || {});
      return typeof result === 'string' ? result : JSON.stringify(result);
    } catch (err) {
      return `Error: ${err?.message || String(err)}`;
    }
  }

  return { definitions, execute, approvalFor };
}

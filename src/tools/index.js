// Tool registry: OpenAI function-calling schemas + local executors.
import { classifyBashCommand, runBash } from './bash.js';
import { readFile, writeFile, editFile, deleteFile, listDir, grep, find } from './fs-tools.js';
import { webSearch, webFetch } from './web.js';
import { remember, recall } from './memory.js';
import { rememberFact, recallFacts, updateProfile, readMemoryIndex } from './memory-wiki.js';
import { todoWrite, todoRead } from './todo.js';
import { generateImage } from './image.js';
import { textToSpeech } from './tts.js';
import { createDocument } from './documents.js';
import { readPdf, extractText } from './pdf.js';
import { listSkills, loadSkill } from './skills.js';
import {
  githubListRepos,
  githubReadFile,
  githubWriteFile,
  githubListCommits,
} from './github.js';
import { httpRequest } from './http.js';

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
    'delete_file',
    'Delete a single file inside the workspace. Requires user approval.',
    { path: { type: 'string', description: 'File path relative to workspace root.' } },
    ['path']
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
    'Search the web. Uses Tavily/Brave if an API key is configured, otherwise free DuckDuckGo HTML (no key needed).',
    {
      query: { type: 'string', description: 'Search query.' },
      count: { type: 'integer', description: 'Number of results (1-10, default 5).' },
    },
    ['query']
  ),
  fn(
    'web_fetch',
    'Fetch a public web page and return clean markdown-ish text (links, headings, lists and tables preserved). Blocks localhost/private IPs.',
    {
      url: { type: 'string', description: 'Absolute http(s) URL.' },
      max_chars: { type: 'integer', description: 'Max characters to return (default 12000).' },
    },
    ['url']
  ),
  fn(
    'http_request',
    'Make a direct HTTP request (GET/POST/PUT/PATCH/DELETE) to a public URL. Blocks localhost/private IPs. POST/PUT/PATCH/DELETE need user approval.',
    {
      url: { type: 'string', description: 'Absolute http(s) URL.' },
      method: { type: 'string', description: 'GET (default), POST, PUT, PATCH, DELETE or HEAD.' },
      headers: { type: 'object', description: 'Optional headers object.' },
      body: { type: 'string', description: 'Optional request body (string or JSON object).' },
      max_chars: { type: 'integer', description: 'Max response characters (default 8000).' },
    },
    ['url']
  ),
  fn(
    'remember',
    'Save a durable fact about the user or project into ./memory/<file>.md (legacy simple memory).',
    {
      fact: { type: 'string', description: 'The fact to remember, one clear sentence.' },
      file: { type: 'string', description: 'Optional memory file name without .md (default "facts").' },
    },
    ['fact']
  ),
  fn(
    'recall',
    'Search saved legacy memory files (./memory/*.md) for facts matching a query. Omit query to list recent memories.',
    {
      query: { type: 'string', description: 'Keywords to search for.' },
      limit: { type: 'integer', description: 'Max memories to return (default 15).' },
    },
    []
  ),
  fn(
    'remember_fact',
    'Save a lasting fact to the memory wiki (memory/topics/<topic>.md). Use for durable facts about the user, their projects, preferences or decisions.',
    {
      fact: { type: 'string', description: 'One clear fact to remember.' },
      topic: { type: 'string', description: 'Topic name (letters/numbers/-/_), e.g. "projects", "people", "goals". Default "general".' },
    },
    ['fact']
  ),
  fn(
    'recall_facts',
    'Search the memory wiki (profile, preferences, topics and notes) for facts. Omit query to list recent notes.',
    {
      query: { type: 'string', description: 'Keywords to search for.' },
      limit: { type: 'integer', description: 'Max notes to return (default 15).' },
    },
    []
  ),
  fn(
    'update_profile',
    'Update the user profile (memory/profile.md), preferences (memory/preferences.md) or a topic page (memory/topics/<name>.md).',
    {
      target: { type: 'string', description: 'profile | preferences | topic' },
      topic: { type: 'string', description: 'Topic name when target is "topic".' },
      content: { type: 'string', description: 'Text to save.' },
      mode: { type: 'string', description: 'append (default) or replace.' },
    },
    ['target', 'content']
  ),
  fn(
    'read_memory_index',
    'Show the memory wiki index: which files exist (profile, preferences, topics) with note counts and last update date.',
    {},
    []
  ),
  fn(
    'todo_write',
    'Write/replace the plan checklist for the current session. Use for multi-step tasks and update statuses as you go.',
    {
      todos: {
        type: 'array',
        description: 'Checklist items: {content, status: "pending"|"in_progress"|"completed"}.',
        items: {
          type: 'object',
          properties: {
            content: { type: 'string' },
            status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] },
          },
          required: ['content'],
        },
      },
    },
    ['todos']
  ),
  fn(
    'todo_read',
    'Read the current session plan checklist.',
    {},
    []
  ),
  fn(
    'spawn_subagent',
    'Run up to 4 focused child agents (in parallel with `tasks`) or one child (with `task`). Each gets its own prompt, optional restricted tool list, and returns its final answer. Subagents cannot spawn more subagents or run risky tools.',
    {
      task: { type: 'string', description: 'Full, self-contained instructions for one subagent.' },
      context: { type: 'string', description: 'Optional extra context for the single subagent.' },
      tasks: {
        type: 'array',
        description: 'Up to 4 parallel briefs: [{task, context?, tools?}].',
        items: {
          type: 'object',
          properties: {
            task: { type: 'string' },
            context: { type: 'string' },
            tools: { type: 'array', items: { type: 'string' } },
          },
          required: ['task'],
        },
      },
      tools: { type: 'array', items: { type: 'string' }, description: 'Optional tool allowlist for the single subagent.' },
    },
    []
  ),
  fn(
    'generate_image',
    'Generate an image from a text prompt using Gemini image models and save it under generated/. Returns the saved file path.',
    {
      prompt: { type: 'string', description: 'Detailed image description.' },
      aspect_ratio: { type: 'string', description: 'Optional aspect ratio hint, e.g. "16:9" or "1:1".' },
    },
    ['prompt']
  ),
  fn(
    'text_to_speech',
    'Convert text to speech using Gemini TTS and save the audio file under generated/. Returns the saved file path.',
    {
      text: { type: 'string', description: 'Text to speak.' },
      voice: { type: 'string', description: 'Optional voice name (default "Kore").' },
    },
    ['text']
  ),
  fn(
    'create_document',
    'Create a document file (PDF, DOCX, XLSX or MD) under generated/. Returns the saved file path.',
    {
      format: { type: 'string', description: 'pdf | docx | xlsx | md' },
      filename: { type: 'string', description: 'Optional file name (without path).' },
      title: { type: 'string', description: 'Optional document title.' },
      content: { type: 'string', description: 'Document body text (markdown-ish for pdf/docx/md; rows for xlsx if sheets not given).' },
      sheets: {
        type: 'array',
        description: 'For XLSX: [{name, rows: [[cell, ...], ...]}].',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            rows: { type: 'array', items: { type: 'array', items: {} } },
          },
        },
      },
    },
    ['format']
  ),
  fn(
    'read_pdf',
    'Extract readable text from a PDF file inside the workspace (including files you generated or uploaded).',
    {
      path: { type: 'string', description: 'PDF path relative to workspace root.' },
      max_chars: { type: 'integer', description: 'Max characters to return (default 20000).' },
    },
    ['path']
  ),
  fn(
    'extract_text',
    'Extract text from a workspace file: PDFs use PDF extraction, text/markdown/JSON files are read as UTF-8.',
    {
      path: { type: 'string', description: 'File path relative to workspace root.' },
      max_chars: { type: 'integer', description: 'Max characters to return (default 20000).' },
    },
    ['path']
  ),
  fn(
    'list_skills',
    'List available skills from the ./skills folder (each skill is a SKILL.md instruction pack).',
    {},
    []
  ),
  fn(
    'load_skill',
    'Load the full SKILL.md instructions for a named skill. Follow the loaded skill when the task matches it.',
    { name: { type: 'string', description: 'Skill name from list_skills.' } },
    ['name']
  ),
  fn(
    'github_list_repos',
    'List GitHub repositories accessible to the configured GITHUB_TOKEN.',
    { per_page: { type: 'integer', description: 'Number of repos (1-100, default 20).' } },
    []
  ),
  fn(
    'github_read_file',
    'Read a file (or list a directory) from a GitHub repository using GITHUB_TOKEN.',
    {
      repo: { type: 'string', description: 'Repository as "owner/name".' },
      path: { type: 'string', description: 'File or directory path in the repo.' },
      ref: { type: 'string', description: 'Optional branch, tag or commit SHA.' },
    },
    ['repo', 'path']
  ),
  fn(
    'github_write_file',
    'Create or update a file in a GitHub repository (commits via API). Requires approval.',
    {
      repo: { type: 'string', description: 'Repository as "owner/name".' },
      path: { type: 'string', description: 'File path in the repo.' },
      content: { type: 'string', description: 'Full new file content.' },
      message: { type: 'string', description: 'Commit message.' },
      branch: { type: 'string', description: 'Optional target branch.' },
      sha: { type: 'string', description: 'Optional existing blob SHA for updates.' },
    },
    ['repo', 'path', 'content', 'message']
  ),
  fn(
    'github_list_commits',
    'List recent commits of a GitHub repository.',
    {
      repo: { type: 'string', description: 'Repository as "owner/name".' },
      per_page: { type: 'integer', description: 'Number of commits (1-50, default 10).' },
      sha: { type: 'string', description: 'Optional branch or commit SHA.' },
    },
    ['repo']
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
    async delete_file(args) {
      return deleteFile(root, args);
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
    async http_request(args) {
      return httpRequest(args, { fetchImpl });
    },
    async remember(args) {
      return remember(config.memoryDir, args);
    },
    async recall(args) {
      return recall(config.memoryDir, args);
    },
    async remember_fact(args) {
      return rememberFact(config.memoryDir, args);
    },
    async recall_facts(args) {
      return recallFacts(config.memoryDir, args);
    },
    async update_profile(args) {
      return updateProfile(config.memoryDir, args);
    },
    async read_memory_index() {
      return readMemoryIndex(config.memoryDir);
    },
    async todo_write(args, ctx) {
      return todoWrite(config, ctx.session, args);
    },
    async todo_read(args, ctx) {
      return todoRead(config, ctx.session);
    },
    async spawn_subagent(args) {
      if (!runSubagent) throw new Error('Subagents are not available in this context.');
      return runSubagent(args);
    },
    async generate_image(args) {
      return generateImage(args, { config, fetchImpl });
    },
    async text_to_speech(args) {
      return textToSpeech(args, { config, fetchImpl });
    },
    async create_document(args) {
      return createDocument(args, { config });
    },
    async read_pdf(args) {
      return readPdf(root, args);
    },
    async extract_text(args) {
      return extractText(root, args);
    },
    async list_skills() {
      return listSkills(config.skillsDir);
    },
    async load_skill(args) {
      return loadSkill(config.skillsDir, args);
    },
    async github_list_repos(args) {
      return githubListRepos(config, { per_page: args.per_page, fetchImpl });
    },
    async github_read_file(args) {
      return githubReadFile(config, { ...args, fetchImpl });
    },
    async github_write_file(args) {
      return githubWriteFile(config, { ...args, fetchImpl });
    },
    async github_list_commits(args) {
      return githubListCommits(config, { ...args, fetchImpl });
    },
  };

  /** Returns null when no approval is needed, else { risk, reasons, description }. */
  function approvalFor(name, args) {
    if (name === 'bash') {
      const command = String(args?.command || '');
      const { risky, reasons } = classifyBashCommand(command);
      if (!risky) return null;
      return {
        risk: 'high',
        reasons,
        description: `Run shell command: ${command.length > 400 ? `${command.slice(0, 400)}…` : command}`,
      };
    }
    if (name === 'delete_file') {
      return {
        risk: 'high',
        reasons: ['deletes a file'],
        description: `Delete file: ${String(args?.path || '?')}`,
      };
    }
    if (name === 'github_write_file') {
      return {
        risk: 'high',
        reasons: ['writes/commits to a GitHub repository'],
        description: `Commit to ${String(args?.repo || '?')}/${String(args?.path || '?')}: ${String(args?.message || '').slice(0, 200)}`,
      };
    }
    if (name === 'http_request') {
      const method = String(args?.method || 'GET').toUpperCase();
      if (method === 'GET' || method === 'HEAD') return null;
      return {
        risk: 'medium',
        reasons: [`sends an HTTP ${method} request to an external server`],
        description: `HTTP ${method} ${String(args?.url || '').slice(0, 300)}`,
      };
    }
    return null;
  }

  function definitions({ isSubagent = false, allowedTools = null } = {}) {
    let defs = TOOL_DEFINITIONS;
    if (isSubagent) defs = defs.filter((t) => !SUBAGENT_BLOCKED_TOOLS.has(t.function.name));
    if (Array.isArray(allowedTools)) {
      const allow = new Set(allowedTools);
      defs = defs.filter((t) => allow.has(t.function.name));
    }
    return defs;
  }

  async function execute(name, args, { isSubagent = false, allowedTools = null, session = null } = {}) {
    if (isSubagent && SUBAGENT_BLOCKED_TOOLS.has(name)) {
      return 'Error: subagents cannot use this tool.';
    }
    if (Array.isArray(allowedTools) && !allowedTools.includes(name)) {
      return `Error: tool "${name}" is not allowed for this subagent.`;
    }
    const handler = handlers[name];
    if (!handler) return `Error: unknown tool "${name}".`;
    try {
      const result = await handler(args || {}, { session, isSubagent, allowedTools });
      return typeof result === 'string' ? result : JSON.stringify(result);
    } catch (err) {
      return `Error: ${err?.message || String(err)}`;
    }
  }

  return { definitions, execute, approvalFor };
}

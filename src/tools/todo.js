// Per-session todo checklist tools. Stored on session.todos so it persists with the session JSON.
import fs from 'node:fs';
import path from 'node:path';

const STATUSES = new Set(['pending', 'in_progress', 'completed']);

function fallbackFile(config) {
  return path.join(config.workspaceRoot, 'data', 'todos.json');
}

function readFallback(config) {
  try {
    const raw = JSON.parse(fs.readFileSync(fallbackFile(config), 'utf8'));
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function writeFallback(config, todos) {
  const file = fallbackFile(config);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(todos, null, 2), 'utf8');
}

export function normalizeTodos(input) {
  if (!Array.isArray(input)) throw new Error('todos must be an array of {content, status}.');
  if (input.length > 50) throw new Error('Too many todos (max 50).');
  return input.map((item, i) => {
    const content = String(typeof item === 'string' ? item : item?.content ?? '').replace(/\s+/g, ' ').trim();
    if (!content) throw new Error(`todos[${i}].content is required.`);
    const status = String(item?.status || 'pending').toLowerCase();
    if (!STATUSES.has(status)) {
      throw new Error(`todos[${i}].status must be pending, in_progress or completed.`);
    }
    return { content: content.slice(0, 300), status };
  });
}

export function formatTodos(todos) {
  if (!Array.isArray(todos) || todos.length === 0) return 'Todo list is empty.';
  const mark = { pending: '[ ]', in_progress: '[~]', completed: '[x]' };
  const done = todos.filter((t) => t.status === 'completed').length;
  const lines = todos.map((t, i) => `${i + 1}. ${mark[t.status] || '[ ]'} ${t.content}`);
  return `${done}/${todos.length} done\n${lines.join('\n')}`;
}

export function todoWrite(config, session, { todos } = {}) {
  const normalized = normalizeTodos(todos);
  if (session && typeof session === 'object') {
    session.todos = normalized;
  } else {
    writeFallback(config, normalized);
  }
  return `Todo list saved.\n${formatTodos(normalized)}`;
}

export function todoRead(config, session) {
  const todos = session && typeof session === 'object'
    ? session.todos
    : readFallback(config);
  return formatTodos(todos);
}

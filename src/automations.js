// Persistent automations (scheduled prompts), simple 5-field cron matcher and in-process scheduler.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const SCHEDULE_EVERY_RE = /^every\s+(\d+)\s*(m|min|mins|minute|minutes)$/i;

function parseFieldPart(part, min, max, { dow = false } = {}) {
  const values = new Set();
  let range = part;
  let step = 1;
  if (part.includes('/')) {
    const pieces = part.split('/');
    if (pieces.length !== 2) throw new Error(`Invalid cron step "${part}".`);
    range = pieces[0];
    step = Number(pieces[1]);
    if (!Number.isInteger(step) || step <= 0) throw new Error(`Invalid cron step "${part}".`);
  }
  let start;
  let end;
  if (range === '*') {
    start = min;
    end = max;
  } else if (range.includes('-')) {
    const [a, b] = range.split('-');
    start = Number(a);
    end = Number(b);
    if (!Number.isInteger(start) || !Number.isInteger(end)) throw new Error(`Invalid cron range "${part}".`);
  } else {
    const n = Number(range);
    if (!Number.isInteger(n)) throw new Error(`Invalid cron value "${part}".`);
    start = n;
    end = part.includes('/') ? max : n;
  }
  if (start < min || end > max || start > end) {
    throw new Error(`Cron value out of range "${part}" (allowed ${min}-${max}).`);
  }
  for (let v = start; v <= end; v += step) {
    values.add(dow && v === 7 ? 0 : v);
  }
  return values;
}

function parseField(field, min, max, opts = {}) {
  const values = new Set();
  for (const part of String(field).split(',')) {
    const trimmed = part.trim();
    if (!trimmed) throw new Error('Empty cron field part.');
    for (const v of parseFieldPart(trimmed, min, max, opts)) values.add(v);
  }
  if (values.size === 0) throw new Error(`Invalid cron field "${field}".`);
  return values;
}

/** Parse a schedule string: "every N minutes" or 5-field cron. */
export function parseSchedule(schedule) {
  const text = String(schedule ?? '').trim();
  if (!text) throw new Error('schedule is required.');
  const every = text.match(SCHEDULE_EVERY_RE);
  if (every) {
    const minutes = Number(every[1]);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 525600) {
      throw new Error('every N minutes requires N between 1 and 525600.');
    }
    return { type: 'every', minutes, raw: text };
  }
  const fields = text.split(/\s+/);
  if (fields.length !== 5) {
    throw new Error('schedule must be "every N minutes" or a 5-field cron expression (minute hour dom month dow).');
  }
  try {
    return {
      type: 'cron',
      raw: text,
      minute: parseField(fields[0], 0, 59),
      hour: parseField(fields[1], 0, 23),
      dom: parseField(fields[2], 1, 31),
      month: parseField(fields[3], 1, 12),
      dow: parseField(fields[4], 0, 7, { dow: true }),
    };
  } catch (err) {
    throw new Error(`Invalid cron schedule: ${err.message}`);
  }
}

export function validateSchedule(schedule) {
  parseSchedule(schedule);
  return String(schedule).trim();
}

/** Does a Date match the cron expression? Uses local time. */
export function matchesCron(schedule, date = new Date()) {
  let parsed;
  try {
    parsed = typeof schedule === 'string' ? parseSchedule(schedule) : schedule;
  } catch {
    return false;
  }
  if (parsed.type === 'every') return true;
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return false;
  return (
    parsed.minute.has(d.getMinutes()) &&
    parsed.hour.has(d.getHours()) &&
    parsed.dom.has(d.getDate()) &&
    parsed.month.has(d.getMonth() + 1) &&
    parsed.dow.has(d.getDay())
  );
}

export const cronMatches = matchesCron;

/** Next run time after `from` for a schedule (returns ISO string or null). */
export function nextRunAt(schedule, from = new Date()) {
  const parsed = parseSchedule(schedule);
  const base = from instanceof Date ? new Date(from.getTime()) : new Date(from);
  if (Number.isNaN(base.getTime())) throw new Error('Invalid base date.');
  if (parsed.type === 'every') {
    return new Date(base.getTime() + parsed.minutes * 60000).toISOString();
  }
  const d = new Date(base.getTime());
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() + 1);
  const maxIterations = 366 * 24 * 60;
  for (let i = 0; i < maxIterations; i++) {
    if (matchesCron(parsed, d)) return d.toISOString();
    d.setMinutes(d.getMinutes() + 1);
  }
  return null;
}

export const computeNextRun = nextRunAt;

export class AutomationStore {
  constructor(file) {
    if (!file) throw new Error('AutomationStore requires a file path.');
    this.file = path.resolve(file);
  }

  _read() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const data = JSON.parse(raw);
      if (Array.isArray(data)) return data;
      if (data && Array.isArray(data.automations)) return data.automations;
      return [];
    } catch {
      return [];
    }
  }

  _write(list) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, `${JSON.stringify(list, null, 2)}\n`, 'utf8');
    fs.renameSync(tmp, this.file);
  }

  list() {
    return this._read();
  }

  get(id) {
    return this._read().find((a) => a.id === id) || null;
  }

  create({ name, schedule, prompt, enabled = true } = {}) {
    const cleanName = String(name ?? '').trim();
    const cleanPrompt = String(prompt ?? '').trim();
    if (!cleanName) throw new Error('name is required.');
    if (!cleanPrompt) throw new Error('prompt is required.');
    const cleanSchedule = validateSchedule(schedule);
    const now = new Date();
    const item = {
      id: `auto-${crypto.randomBytes(4).toString('hex')}`,
      name: cleanName,
      schedule: cleanSchedule,
      prompt: cleanPrompt,
      enabled: enabled !== false,
      lastRunAt: null,
      nextRunAt: enabled !== false ? nextRunAt(cleanSchedule, now) : null,
      createdAt: now.toISOString(),
      lastResult: null,
    };
    const list = this._read();
    list.push(item);
    this._write(list);
    return item;
  }

  update(id, patch = {}) {
    const list = this._read();
    const idx = list.findIndex((a) => a.id === id);
    if (idx === -1) return null;
    const current = list[idx];
    const next = { ...current };
    if (patch.name !== undefined) {
      const cleanName = String(patch.name).trim();
      if (!cleanName) throw new Error('name cannot be empty.');
      next.name = cleanName;
    }
    if (patch.prompt !== undefined) {
      const cleanPrompt = String(patch.prompt).trim();
      if (!cleanPrompt) throw new Error('prompt cannot be empty.');
      next.prompt = cleanPrompt;
    }
    if (patch.schedule !== undefined) next.schedule = validateSchedule(patch.schedule);
    if (patch.enabled !== undefined) next.enabled = Boolean(patch.enabled);
    if (patch.lastRunAt !== undefined) next.lastRunAt = patch.lastRunAt;
    if (patch.lastResult !== undefined) next.lastResult = patch.lastResult;
    if (patch.nextRunAt !== undefined) {
      next.nextRunAt = patch.nextRunAt;
    } else if (patch.schedule !== undefined || patch.enabled !== undefined) {
      next.nextRunAt = next.enabled ? nextRunAt(next.schedule, new Date()) : null;
    }
    list[idx] = next;
    this._write(list);
    return next;
  }

  delete(id) {
    const list = this._read();
    const idx = list.findIndex((a) => a.id === id);
    if (idx === -1) return false;
    list.splice(idx, 1);
    this._write(list);
    return true;
  }

  remove(id) {
    return this.delete(id);
  }
}

export function createAutomationStore(file) {
  return new AutomationStore(file);
}

function appendRunLog(logFile, entry) {
  if (!logFile) return;
  try {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
    fs.appendFileSync(logFile, `${JSON.stringify(entry)}\n`, 'utf8');
  } catch {
    /* logging must never break automation runs */
  }
}

/**
 * Run one automation now with the given runner (agent). Logs JSONL and stores lastResult.
 * runner can be an agent ({run(sessionId, prompt, opts)}) or a function (prompt, opts) => result.
 */
export async function runAutomationNow({ store, config, runner, id, now = new Date(), logFile }) {
  const automation = store.get(id);
  if (!automation) throw new Error('Automation not found.');
  const startedAt = new Date(now);
  const log = logFile || config?.automationLogFile || null;
  const events = [];
  const onEvent = (event) => {
    events.push(event);
    appendRunLog(log, {
      type: 'event',
      at: new Date().toISOString(),
      automationId: automation.id,
      name: automation.name,
      event,
    });
  };
  let result = null;
  let error = null;
  try {
    if (typeof runner === 'function') {
      result = await runner(automation.prompt, { onEvent });
    } else if (runner && typeof runner.run === 'function') {
      result = await runner.run(null, automation.prompt, { onEvent });
    } else {
      throw new Error('Agent runner is not available.');
    }
  } catch (err) {
    error = err?.message || String(err);
  }
  const finishedAt = new Date();
  const reply = error ? null : (result?.reply ?? result?.lastResult ?? null);
  const lastResult = error ? `Error: ${error}` : reply;
  const updated = store.update(automation.id, {
    lastRunAt: startedAt.toISOString(),
    lastResult,
    nextRunAt: automation.enabled ? nextRunAt(automation.schedule, finishedAt) : null,
  });
  appendRunLog(log, {
    type: 'run',
    at: finishedAt.toISOString(),
    automationId: automation.id,
    name: automation.name,
    status: error ? 'error' : result?.status || 'done',
    reply: lastResult,
    error,
    events: events.length,
  });
  return { automation: updated, result, error, status: error ? 'error' : result?.status || 'done' };
}

/** In-process scheduler: checks due automations every intervalMs (default 30s). */
export function createScheduler({
  config,
  agent,
  store = null,
  logFile = null,
  intervalMs = null,
  now = () => new Date(),
  logger = console,
} = {}) {
  if (!config) throw new Error('createScheduler requires config.');
  const automationStore = store || new AutomationStore(config.automationsFile);
  const interval = Number(intervalMs || config.automationIntervalMs || 30000);
  let timer = null;
  let running = false;

  async function tick(at = now()) {
    if (running) return [];
    running = true;
    const out = [];
    try {
      const due = automationStore
        .list()
        .filter((a) => a.enabled && a.nextRunAt && new Date(a.nextRunAt).getTime() <= new Date(at).getTime());
      for (const automation of due) {
        try {
          const res = await runAutomationNow({
            store: automationStore,
            config,
            runner: agent,
            id: automation.id,
            now: at,
            logFile: logFile || config.automationLogFile,
          });
          out.push({ id: automation.id, status: res.status, error: res.error || null });
        } catch (err) {
          out.push({ id: automation.id, status: 'error', error: err?.message || String(err) });
        }
      }
    } finally {
      running = false;
    }
    return out;
  }

  function start() {
    if (timer) return scheduler;
    timer = setInterval(() => {
      tick().catch((err) => {
        try {
          logger?.error?.(`[automations] tick failed: ${err?.message || err}`);
        } catch {
          /* ignore */
        }
      });
    }, interval);
    if (typeof timer.unref === 'function') timer.unref();
    return scheduler;
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  const scheduler = { store: automationStore, intervalMs: interval, tick, start, stop, get running() { return Boolean(timer); } };
  return scheduler;
}

export function formatAutomation(a) {
  return {
    id: a.id,
    name: a.name,
    schedule: a.schedule,
    prompt: a.prompt,
    enabled: a.enabled,
    lastRunAt: a.lastRunAt ?? null,
    nextRunAt: a.nextRunAt ?? null,
    createdAt: a.createdAt,
    lastResult: a.lastResult ?? null,
  };
}

export function formatAutomationList(list) {
  if (!list.length) return 'No automations yet.';
  return list
    .map((a) => `${a.id} | ${a.name} | ${a.schedule} | ${a.enabled ? 'enabled' : 'disabled'} | next: ${a.nextRunAt || '-'}`)
    .join('\n');
}

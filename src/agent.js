// Core agent loop: provider call -> tool calls -> approval guard -> repeat.
import crypto from 'node:crypto';
import { createToolkit } from './tools/index.js';
import { buildSystemPrompt } from './prompt.js';
import { makeTitle } from './sessions.js';
import { SubagentProfileStore } from './subagent-profiles.js';
import { AutomationStore, runAutomationNow as runAutomationTask } from './automations.js';
import { applyRuntimeSettings } from './settings.js';
import { SubagentRuntime } from './subagent-runtime.js';
import { createDeployHandlers } from './tools/deploy.js';

export const PENDING = 'pending_approval';

function safeParseArgs(raw) {
  if (raw && typeof raw === 'object') return { ok: true, value: raw };
  const text = String(raw ?? '').trim();
  if (!text) return { ok: true, value: {} };
  try {
    const value = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) return { ok: true, value };
    return { ok: false, error: 'Tool arguments must be a JSON object.' };
  } catch (err) {
    return { ok: false, error: `Invalid JSON arguments: ${err.message}` };
  }
}

function normalizeAssistantMessage(message) {
  const out = { role: 'assistant', content: typeof message.content === 'string' ? message.content : '' };
  if (Array.isArray(message.tool_calls) && message.tool_calls.length > 0) {
    out.tool_calls = message.tool_calls.map((tc, i) => ({
      id: tc.id || `call_${Date.now().toString(36)}_${i}`,
      type: 'function',
      function: {
        name: tc.function?.name || tc.name || '',
        arguments:
          typeof tc.function?.arguments === 'string'
            ? tc.function.arguments
            : JSON.stringify(tc.function?.arguments ?? tc.arguments ?? {}),
      },
      // Gemini 3 requires the thought_signature returned with a function call to be
      // echoed back on the next turn; keep any provider extra_content intact.
      ...(tc.extra_content ? { extra_content: tc.extra_content } : {}),
    }));
  }
  return out;
}

export function truncateToolResult(text, max) {
  const s = typeof text === 'string' ? text : JSON.stringify(text);
  if (s.length <= max) return s;
  return `${s.slice(0, max)}\n... [truncated ${s.length - max} chars]`;
}

const PREVIEW_MAX = 200;
const SECRET_KEY_RE = /(api[_-]?key|token|secret|password|passwd|credential|authorization|cookie)/i;
const SECRET_VALUE_RE = /(?:AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9_-]{16,}|xai-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g;

function redactSecrets(text) {
  let out = String(text).replace(SECRET_VALUE_RE, '[redacted]');
  for (const [key, value] of Object.entries(process.env)) {
    if (!value || value.length < 6) continue;
    if (!/(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL)/i.test(key)) continue;
    if (out.includes(value)) out = out.split(value).join('[redacted]');
  }
  return out;
}

/** Short, secret-safe preview of tool arguments for live progress events. */
export function previewToolArgs(args, depth = 0) {
  if (depth > 3) return '[…]';
  if (typeof args === 'string') {
    const cleaned = redactSecrets(args);
    return cleaned.length > PREVIEW_MAX ? `${cleaned.slice(0, PREVIEW_MAX)}…` : cleaned;
  }
  if (typeof args === 'number' || typeof args === 'boolean' || args === null) return args;
  if (Array.isArray(args)) return args.slice(0, 10).map((item) => previewToolArgs(item, depth + 1));
  if (args && typeof args === 'object') {
    const out = {};
    for (const [key, value] of Object.entries(args).slice(0, 20)) {
      out[key] = SECRET_KEY_RE.test(key) ? '[redacted]' : previewToolArgs(value, depth + 1);
    }
    return out;
  }
  return undefined;
}

/** Short summary of a tool result for live progress events. */
export function summarizeToolResult(result, max = PREVIEW_MAX) {
  const text = typeof result === 'string' ? result : JSON.stringify(result ?? '');
  const cleaned = redactSecrets(String(text).replace(/\s+/g, ' ').trim());
  return cleaned.length > max ? `${cleaned.slice(0, max)}…` : cleaned;
}

function isErrorResult(result) {
  return /^(Error:|Denied:|User denied)/.test(String(result ?? ''));
}

async function emitEvent(onEvent, event) {
  if (typeof onEvent !== 'function') return;
  try {
    await onEvent(event);
  } catch {
    /* progress listeners must never break the agent loop */
  }
}

/**
 * Trim old conversation turns so the prompt stays within maxChars.
 * Keeps the system message (added separately) and always keeps the current turn
 * from the latest user message onward, cutting at user-message boundaries.
 */
export function trimMessages(messages, maxChars) {
  const size = (arr) => arr.reduce((acc, m) => acc + JSON.stringify(m).length, 0);
  let lastUser = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'user') {
      lastUser = i;
      break;
    }
  }
  if (lastUser <= 0 && size(messages) <= maxChars) return messages.slice();
  let start = 0;
  while (start < lastUser && size(messages.slice(start)) > maxChars) start++;
  while (start < lastUser && messages[start].role !== 'user') start++;
  return messages.slice(start);
}

function publicApproval(p) {
  return {
    id: p.id,
    toolCallId: p.toolCallId,
    name: p.name,
    args: p.args,
    description: p.description,
    reasons: p.reasons,
    createdAt: p.createdAt,
  };
}

/** Tool calls from the last assistant message that have no tool result yet. */
function unansweredToolCalls(messages) {
  let lastAssistant = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'assistant' && Array.isArray(messages[i].tool_calls) && messages[i].tool_calls.length) {
      lastAssistant = i;
      break;
    }
  }
  if (lastAssistant === -1) return [];
  const answered = new Set();
  for (let i = lastAssistant + 1; i < messages.length; i++) {
    if (messages[i].role === 'tool' && messages[i].tool_call_id) answered.add(messages[i].tool_call_id);
  }
  return messages[lastAssistant].tool_calls.filter((tc) => !answered.has(tc.id));
}

/** Convert stored session messages (including role:"subagent" cards) to provider-safe messages. */
export function toProviderMessages(messages) {
  return (messages || []).map((m) => {
    if (m.role === 'subagent') {
      const header = `[Subagent "${m.title || 'Subagent'}" ${m.status || 'completed'}${m.jobId ? ` · ${m.jobId}` : ''}]`;
      return { role: 'user', content: `${header}\n${String(m.content || m.result || '')}` };
    }
    return m;
  });
}

export function createAgent({ config, provider, store = null, toolkit: providedToolkit = null }) {
  let toolkit = providedToolkit;
  let runtime = null;
  let subagentActive = false;
  const activeSessions = new Set();

  function collectFileOutputs(messages) {
    const found = new Set();
    for (const m of messages || []) {
      if (m.role !== 'tool') continue;
      const text = String(m.content || '');
      for (const match of text.matchAll(/generated\/[A-Za-z0-9._\-/]+/g)) found.add(match[0].replace(/[.,;:]+$/, ''));
      for (const match of text.matchAll(/Wrote \d+ chars to ([^\s]+)/g)) found.add(match[1]);
    }
    return [...found];
  }

  async function runSubagent(args, parentOnEvent = null) {
    if (subagentActive) return 'Error: subagents cannot spawn further subagents.';
    const profileStore = config.agentsFile ? new SubagentProfileStore(config.agentsFile) : null;
    const loadProfile = (name) => {
      if (!name) return null;
      const profile = profileStore ? profileStore.get(String(name)) : null;
      if (!profile) throw new Error(`Subagent profile "${name}" not found. Create it first with create_subagent_profile.`);
      return profile;
    };
    const briefs = [];
    try {
      if (Array.isArray(args?.tasks)) {
        if (args.tasks.length === 0) return 'Error: tasks must not be empty.';
        if (args.tasks.length > 4) return 'Error: at most 4 subagent tasks are allowed in parallel.';
        for (let i = 0; i < args.tasks.length; i++) {
          const item = args.tasks[i] || {};
          const profile = loadProfile(item.profile || args?.profile);
          const task = String(item.task || profile?.description || '').trim();
          if (!task) return `Error: tasks[${i}].task is required.`;
          briefs.push({
            task,
            context: item.context ?? args?.context,
            tools: Array.isArray(item.tools)
              ? item.tools.map(String)
              : profile?.allowedTools?.length
                ? profile.allowedTools.map(String)
                : null,
            profile,
            label: item.label ? String(item.label) : profile?.name || `Subagent ${i + 1}`,
          });
        }
      } else {
        const profile = loadProfile(args?.profile);
        const task = String(args?.task || profile?.description || '').trim();
        if (!task) return 'Error: task is required (or pass a tasks array).';
        briefs.push({
          task,
          context: args?.context,
          tools: Array.isArray(args?.tools)
            ? args.tools.map(String)
            : profile?.allowedTools?.length
              ? profile.allowedTools.map(String)
              : null,
          profile,
          label: profile?.name || 'Subagent',
        });
      }
    } catch (err) {
      return `Error: ${err?.message || String(err)}`;
    }
    if (briefs.length > 4) return 'Error: at most 4 subagent tasks are allowed in parallel.';

    subagentActive = true;
    try {
      const runBrief = async (brief) => {
        const content = brief.context ? `${brief.task}\n\nContext:\n${brief.context}` : brief.task;
        const child = { id: 'subagent', title: 'subagent', messages: [{ role: 'user', content }], pending: null, todos: [] };
        try {
          const result = await loop(child, {
            isSubagent: true,
            allowedTools: brief.tools,
            maxIterations: Math.min(8, config.maxIterations),
            onDelta: null,
            signal: null,
            systemPromptExtra: brief.profile?.systemPrompt || null,
            forwardEvents: true,
            onEvent: parentOnEvent,
          });
          let reply = result.reply && result.reply.trim() ? result.reply.trim() : '(subagent returned no answer)';
          if (result.status === 'max_iterations') reply = `${reply}\n[subagent stopped at its iteration limit]`;
          const files = collectFileOutputs(result.session?.messages || []);
          if (files.length) {
            reply += `\n\nFiles:\n${files.map((f) => `- ${f}`).join('\n')}`;
          }
          return reply;
        } catch (err) {
          return `Subagent failed: ${err?.message || String(err)}`;
        }
      };
      const results = await Promise.all(briefs.map(runBrief));
      if (briefs.length === 1) return results[0];
      return results.map((reply, i) => `## ${briefs[i].label}\n${reply}`).join('\n\n');
    } finally {
      subagentActive = false;
    }
  }

  async function runAutomationTool(id) {
    if (!store) throw new Error('Agent has no session store.');
    const automationStore = new AutomationStore(config.automationsFile);
    const runner = { run: (_sessionId, prompt, opts) => run(null, prompt, opts) };
    return runAutomationTask({ store: automationStore, config, runner, id });
  }

  function save(session) {
    if (store && session.id && !String(session.id).startsWith('subagent')) {
      try {
        // Preserve async subagent completion messages that arrived while this turn was running.
        const disk = store.get(session.id);
        if (disk && Array.isArray(disk.messages)) {
          const seen = new Set(session.messages.filter((m) => m.id).map((m) => m.id));
          for (const m of disk.messages) {
            if (m.role === 'subagent' && m.id && !seen.has(m.id)) session.messages.push(m);
          }
        }
      } catch {
        /* ignore merge errors */
      }
      try {
        store.save(session);
      } catch {
        /* persistence errors must not crash the loop */
      }
    }
  }

  /** Run unanswered tool calls in order. Returns a PENDING result when approval is needed. */
  async function handleToolCalls(session, calls, { isSubagent, allowedTools = null, onEvent = null }) {
    for (const tc of calls) {
      const name = tc.function.name;
      const parsed = safeParseArgs(tc.function.arguments);
      let result;

      if (!parsed.ok) {
        const preview = previewToolArgs(String(tc.function.arguments ?? ''));
        await emitEvent(onEvent, { type: 'tool_start', name, args: preview });
        result = `Error: ${parsed.error}`;
        await emitEvent(onEvent, {
          type: 'tool_end',
          name,
          ok: false,
          summary: summarizeToolResult(result),
        });
      } else {
        const approval = toolkit.approvalFor(name, parsed.value);
        if (approval && approval.blocked) {
          await emitEvent(onEvent, { type: 'tool_start', name, args: previewToolArgs(parsed.value) });
          result = `Error: ${approval.description}`;
          await emitEvent(onEvent, {
            type: 'tool_end',
            name,
            ok: false,
            summary: summarizeToolResult(result),
          });
        } else if (approval && !config.autoApprove && !session.autoApprove) {
          if (isSubagent) {
            await emitEvent(onEvent, { type: 'tool_start', name, args: previewToolArgs(parsed.value) });
            result = name === 'bash'
              ? `Denied: risky bash command blocked inside a subagent (${approval.reasons.join(', ')}). Use file tools instead.`
              : `Denied: risky tool "${name}" blocked inside a subagent (${approval.reasons.join(', ')}).`;
            await emitEvent(onEvent, {
              type: 'tool_end',
              name,
              ok: false,
              summary: summarizeToolResult(result),
            });
          } else {
            session.pending = {
              id: `apr-${crypto.randomBytes(4).toString('hex')}`,
              toolCallId: tc.id,
              name,
              args: parsed.value,
              description: approval.description,
              reasons: approval.reasons,
              createdAt: new Date().toISOString(),
            };
            save(session);
            const pub = publicApproval(session.pending);
            await emitEvent(onEvent, { type: 'approval_required', approval: pub });
            return { status: PENDING, approval: pub, session };
          }
        } else {
          await emitEvent(onEvent, { type: 'tool_start', name, args: previewToolArgs(parsed.value) });
          result = await toolkit.execute(name, parsed.value, { isSubagent, allowedTools, session, onEvent });
          await emitEvent(onEvent, {
            type: 'tool_end',
            name,
            ok: !isErrorResult(result),
            summary: summarizeToolResult(result),
          });
        }
      }

      session.messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: truncateToolResult(result, config.maxToolOutput),
      });
      save(session);
    }
    return null;
  }

  async function loop(
    session,
    { isSubagent = false, onDelta = null, signal = null, maxIterations, onEvent = null, allowedTools = null, systemPromptExtra = null, forwardEvents = false, getSteering = null } = {}
  ) {
    const limit = maxIterations || config.maxIterations;
    let lastReply = '';
    const emit = (event) =>
      emitEvent(isSubagent && !forwardEvents ? null : onEvent, isSubagent ? { ...event, subagent: true } : event);
    const injectSteering = async () => {
      if (typeof getSteering !== 'function') return false;
      let steers = [];
      try {
        steers = (await getSteering()) || [];
      } catch {
        steers = [];
      }
      let injected = false;
      for (const text of steers) {
        if (!text) continue;
        session.messages.push({ role: 'user', content: `[Parent guidance] ${text}` });
        injected = true;
      }
      if (injected) save(session);
      return injected;
    };

    for (let step = 0; step < limit; step++) {
      if (signal?.aborted) return { status: 'cancelled', reply: lastReply || 'Cancelled.', session };
      await injectSteering();
      // After an approval resume, finish any remaining tool calls from the last assistant message
      // before asking the model for the next step.
      const outstanding = unansweredToolCalls(session.messages);
      if (outstanding.length > 0) {
        const paused = await handleToolCalls(session, outstanding, { isSubagent, allowedTools, onEvent: emit });
        if (paused) return paused;
        continue;
      }

      const trimmed = toProviderMessages(trimMessages(session.messages, config.maxContextChars));
      let systemPrompt = buildSystemPrompt(config, { isSubagent });
      if (systemPromptExtra) systemPrompt += `\n\n## Profile instructions\n${systemPromptExtra}`;
      const messages = [{ role: 'system', content: systemPrompt }, ...trimmed];
      const tools = toolkit.definitions({ isSubagent, allowedTools });

      await emit({ type: 'status', message: 'Thinking...' });
      let response;
      try {
        response = await provider.complete(messages, {
          tools,
          onDelta: isSubagent ? null : onDelta,
          signal,
        });
      } catch (err) {
        save(session);
        throw err;
      }

      const assistant = normalizeAssistantMessage(response.message);
      session.messages.push(assistant);
      if (assistant.content) lastReply = assistant.content;

      if (!assistant.tool_calls || assistant.tool_calls.length === 0) {
        // Guidance may have arrived while the provider call was in flight.
        if (await injectSteering()) continue;
        await emit({ type: 'status', message: 'Writing reply...' });
        save(session);
        return { status: 'done', reply: assistant.content || '', session };
      }
      await emit({
        type: 'status',
        message: assistant.tool_calls.length === 1 ? 'Calling tool...' : `Calling ${assistant.tool_calls.length} tools...`,
      });
      save(session);

      const paused = await handleToolCalls(session, unansweredToolCalls(session.messages), {
        isSubagent,
        allowedTools,
        onEvent: emit,
      });
      if (paused) return paused;
    }

    save(session);
    return {
      status: 'max_iterations',
      reply:
        lastReply ||
        `I stopped after ${limit} steps without finishing. Try a smaller task or raise MAX_ITERATIONS.`,
      session,
    };
  }

  function toResult(res) {
    const out = { status: res.status, sessionId: res.session?.id || null, session: res.session };
    if (res.status === PENDING) out.approval = res.approval;
    else out.reply = res.reply;
    return out;
  }

  /** Start a new turn. sessionId null/undefined creates a new session. */
  async function run(sessionId, userMessage, { onDelta = null, signal = null, onEvent = null } = {}) {
    applyRuntimeSettings(config);
    if (!store) throw new Error('Agent has no session store.');
    const text = String(userMessage ?? '').trim();
    if (!text) throw new Error('Message cannot be empty.');
    let session = sessionId ? store.get(sessionId) : null;
    if (sessionId && !session) throw new Error('Session not found.');
    if (!session) session = store.create();
    if (activeSessions.has(session.id)) {
      throw Object.assign(new Error('This session is already running. Wait for the current turn to finish.'), { statusCode: 409 });
    }
    if (session.pending) {
      throw Object.assign(new Error('This session has a pending approval. Approve or deny it before sending a new message.'), { statusCode: 409 });
    }
    activeSessions.add(session.id);
    try {
      if (!session.messages.some((m) => m.role === 'user')) {
        session.title = makeTitle(text);
      }
      session.messages.push({ role: 'user', content: text });
      save(session);
      const res = await loop(session, { onDelta, signal, onEvent });
      return toResult(res);
    } finally {
      activeSessions.delete(session.id);
    }
  }

  /** Continue a paused session after the user approves or denies the pending tool call. */
  async function resume(sessionId, { approvalId, approved, approveAll = false, onDelta = null, signal = null, onEvent = null } = {}) {
    applyRuntimeSettings(config);
    if (!store) throw new Error('Agent has no session store.');
    if (activeSessions.has(sessionId)) {
      throw Object.assign(new Error('This session is already running. Wait for the current action to finish.'), { statusCode: 409 });
    }
    const session = store.get(sessionId);
    if (!session) throw new Error('Session not found.');
    const pending = session.pending;
    if (!pending) throw Object.assign(new Error('No pending approval for this session.'), { statusCode: 409 });
    if (approvalId && approvalId !== pending.id) {
      throw Object.assign(new Error('Approval id does not match the pending request (it may have been handled already).'), { statusCode: 409 });
    }
    activeSessions.add(sessionId);
    try {
      // Clear pending and persist BEFORE running the tool so a crash/retry cannot execute it twice.
      if (approved && approveAll) session.autoApprove = true;
      session.pending = null;
      save(session);
      await emitEvent(onEvent, {
        type: 'approval_resolved',
        id: pending.id,
        toolCallId: pending.toolCallId,
        approved: Boolean(approved),
        autoApprove: Boolean(session.autoApprove),
      });
      await emitEvent(onEvent, {
        type: 'status',
        message: approved ? 'Approval mil gaya — tool chala raha hoon...' : 'Action deny kiya gaya...',
      });
      await emitEvent(onEvent, { type: 'tool_start', name: pending.name, args: previewToolArgs(pending.args) });
      let result;
      if (approved) {
        result = await toolkit.execute(pending.name, pending.args, { isSubagent: false, session, onEvent });
      } else {
        result = `User denied this action: ${pending.description}. Do not retry it; ask the user how to proceed.`;
      }
      await emitEvent(onEvent, {
        type: 'tool_end',
        name: pending.name,
        ok: approved && !isErrorResult(result),
        summary: summarizeToolResult(result),
      });
      session.messages.push({
        role: 'tool',
        tool_call_id: pending.toolCallId,
        content: truncateToolResult(result, config.maxToolOutput),
      });
      save(session);
      const res = await loop(session, { onDelta, signal, onEvent });
      return toResult(res);
    } finally {
      activeSessions.delete(sessionId);
    }
  }

  if (!toolkit) {
    const deployHandlers = createDeployHandlers({ config });
    runtime = new SubagentRuntime({
      config,
      store,
      deployService: deployHandlers.deploy_service,
      runJob: async ({ brief, profile, childSession, signal, onEvent, getSteering }) => {
        const result = await loop(childSession, {
          isSubagent: true,
          allowedTools: brief?.tools?.length ? brief.tools.map(String) : null,
          maxIterations: Math.min(8, config.maxIterations),
          onDelta: null,
          signal,
          systemPromptExtra: profile?.systemPrompt || null,
          forwardEvents: true,
          onEvent,
          getSteering,
        });
        const files = collectFileOutputs(result.session?.messages || []);
        if (result.status === 'cancelled') return { status: 'cancelled', reply: result.reply };
        return { status: result.status, reply: result.reply, files };
      },
    });
    toolkit = createToolkit({ config, runSubagent, runAutomationNow: runAutomationTool, runtime });
  }

  return { run, resume, runSubagent, toolkit, config, runtime };
}

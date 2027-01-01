// Core agent loop: provider call -> tool calls -> approval guard -> repeat.
import crypto from 'node:crypto';
import { createToolkit } from './tools/index.js';
import { buildSystemPrompt } from './prompt.js';
import { makeTitle } from './sessions.js';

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

export function createAgent({ config, provider, store = null, toolkit: providedToolkit = null }) {
  let toolkit = providedToolkit;
  let subagentActive = false;

  async function runSubagent(args) {
    if (subagentActive) return 'Error: subagents cannot spawn further subagents.';
    const task = String(args?.task || '').trim();
    if (!task) return 'Error: task is required.';
    subagentActive = true;
    try {
      const content = args?.context ? `${task}\n\nContext:\n${args.context}` : task;
      const child = { id: 'subagent', title: 'subagent', messages: [{ role: 'user', content }], pending: null };
      const result = await loop(child, {
        isSubagent: true,
        maxIterations: Math.min(8, config.maxIterations),
        onDelta: null,
        signal: null,
      });
      const reply = result.reply && result.reply.trim() ? result.reply.trim() : '(subagent returned no answer)';
      return result.status === 'max_iterations'
        ? `${reply}\n[subagent stopped at its iteration limit]`
        : reply;
    } catch (err) {
      return `Subagent failed: ${err?.message || String(err)}`;
    } finally {
      subagentActive = false;
    }
  }

  if (!toolkit) {
    toolkit = createToolkit({ config, runSubagent });
  }

  function save(session) {
    if (store && session.id && session.id !== 'subagent') {
      try {
        store.save(session);
      } catch {
        /* persistence errors must not crash the loop */
      }
    }
  }

  /** Run unanswered tool calls in order. Returns a PENDING result when approval is needed. */
  async function handleToolCalls(session, calls, { isSubagent }) {
    for (const tc of calls) {
      const name = tc.function.name;
      const parsed = safeParseArgs(tc.function.arguments);
      let result;

      if (!parsed.ok) {
        result = `Error: ${parsed.error}`;
      } else {
        const approval = toolkit.approvalFor(name, parsed.value);
        if (approval && !config.autoApprove) {
          if (isSubagent) {
            result = `Denied: risky bash command blocked inside a subagent (${approval.reasons.join(', ')}). Use file tools instead.`;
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
            return { status: PENDING, approval: publicApproval(session.pending), session };
          }
        } else {
          result = await toolkit.execute(name, parsed.value, { isSubagent });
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

  async function loop(session, { isSubagent = false, onDelta = null, signal = null, maxIterations } = {}) {
    const limit = maxIterations || config.maxIterations;
    let lastReply = '';

    for (let step = 0; step < limit; step++) {
      // After an approval resume, finish any remaining tool calls from the last assistant message
      // before asking the model for the next step.
      const outstanding = unansweredToolCalls(session.messages);
      if (outstanding.length > 0) {
        const paused = await handleToolCalls(session, outstanding, { isSubagent });
        if (paused) return paused;
        continue;
      }

      const trimmed = trimMessages(session.messages, config.maxContextChars);
      const messages = [{ role: 'system', content: buildSystemPrompt(config, { isSubagent }) }, ...trimmed];
      const tools = toolkit.definitions({ isSubagent });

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
        save(session);
        return { status: 'done', reply: assistant.content || '', session };
      }
      save(session);

      const paused = await handleToolCalls(session, unansweredToolCalls(session.messages), { isSubagent });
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
  async function run(sessionId, userMessage, { onDelta = null, signal = null } = {}) {
    if (!store) throw new Error('Agent has no session store.');
    const text = String(userMessage ?? '').trim();
    if (!text) throw new Error('Message cannot be empty.');
    let session = sessionId ? store.get(sessionId) : null;
    if (sessionId && !session) throw new Error('Session not found.');
    if (!session) session = store.create();
    if (session.pending) {
      throw new Error('This session has a pending approval. Approve or deny it before sending a new message.');
    }
    if (!session.messages.some((m) => m.role === 'user')) {
      session.title = makeTitle(text);
    }
    session.messages.push({ role: 'user', content: text });
    save(session);
    const res = await loop(session, { onDelta, signal });
    return toResult(res);
  }

  /** Continue a paused session after the user approves or denies the pending tool call. */
  async function resume(sessionId, { approvalId, approved, onDelta = null, signal = null } = {}) {
    if (!store) throw new Error('Agent has no session store.');
    const session = store.get(sessionId);
    if (!session) throw new Error('Session not found.');
    const pending = session.pending;
    if (!pending) throw new Error('No pending approval for this session.');
    if (approvalId && approvalId !== pending.id) {
      throw new Error('Approval id does not match the pending request (it may have been handled already).');
    }
    session.pending = null;

    let result;
    if (approved) {
      result = await toolkit.execute(pending.name, pending.args, { isSubagent: false });
    } else {
      result = `User denied this action: ${pending.description}. Do not retry it; ask the user how to proceed.`;
    }
    session.messages.push({
      role: 'tool',
      tool_call_id: pending.toolCallId,
      content: truncateToolResult(result, config.maxToolOutput),
    });
    save(session);
    const res = await loop(session, { onDelta, signal });
    return toResult(res);
  }

  return { run, resume, runSubagent, toolkit, config };
}

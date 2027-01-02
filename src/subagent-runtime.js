// Background subagent job manager: async spawn, steering, cancellation, persistence,
// automatic parent-chat completion messages and optional auto-deploy.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SubagentProfileStore } from './subagent-profiles.js';

export const TERMINAL_STATUSES = new Set(['completed', 'failed', 'cancelled']);
const MAX_BRIEFS = 4;

function newJobId() {
  return `job-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

function cleanTitle(text, max = 60) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return 'Subagent task';
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function extractBlockers(text) {
  const m = String(text || '').match(/(?:^|\n)\s*(?:\*\*)?blockers?(?:\*\*)?\s*[:\-]\s*([^\n]+)/i);
  return m ? m[1].trim() : null;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class SubagentRuntime {
  constructor({
    config,
    store = null,
    profiles = null,
    runJob,
    deployService = null,
    onEvent = null,
    now = () => new Date(),
  } = {}) {
    if (!config) throw new Error('SubagentRuntime requires config.');
    if (typeof runJob !== 'function') throw new Error('SubagentRuntime requires a runJob function.');
    this.config = config;
    this.store = store;
    this.profiles =
      profiles ||
      (config.agentsFile ? new SubagentProfileStore(config.agentsFile) : new SubagentProfileStore(path.resolve(config.workspaceRoot, 'data', 'agents.json')));
    this.runJob = runJob;
    this.deployService = deployService;
    this.onEvent = onEvent;
    this.now = now;
    this.sinks = new Set();
    this.file = path.resolve(
      config.subagentJobsFile || path.join(config.workspaceRoot || process.cwd(), 'data', 'subagent-jobs.json')
    );
    this.jobs = new Map();
    this._load();
  }

  setEventSink(fn) {
    if (typeof fn === 'function') this.sinks.add(fn);
    return () => this.sinks.delete(fn);
  }

  _load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      const list = Array.isArray(raw) ? raw : Array.isArray(raw?.jobs) ? raw.jobs : [];
      for (const job of list) {
        if (!job || !job.id) continue;
        // Jobs interrupted by a restart are marked failed so they don't stay "running" forever.
        if (job.status === 'running' || job.status === 'queued') {
          job.status = 'failed';
          job.error = job.error || 'Interrupted by server restart.';
          job.completedAt = job.completedAt || this.now().toISOString();
          job.progress = 'Interrupted by server restart';
        }
        this.jobs.set(job.id, job);
      }
    } catch {
      /* no persisted jobs yet */
    }
  }

  _persist() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const list = [...this.jobs.values()].map((job) => this.publicJob(job));
      const tmp = `${this.file}.tmp-${process.pid}-${Date.now()}`;
      fs.writeFileSync(tmp, `${JSON.stringify({ jobs: list }, null, 2)}\n`, 'utf8');
      fs.renameSync(tmp, this.file);
    } catch {
      /* persistence must never crash background jobs */
    }
  }

  publicJob(job) {
    if (!job) return null;
    const out = {
      id: job.id,
      title: job.title,
      goal: job.goal,
      context: job.context || '',
      file: job.file || null,
      profile: job.profile || null,
      tools: Array.isArray(job.tools) ? job.tools : null,
      parentSessionId: job.parentSessionId || null,
      status: job.status,
      progress: job.progress || '',
      result: job.result ?? null,
      error: job.error ?? null,
      blockers: job.blockers ?? null,
      deployOnComplete: Boolean(job.deployOnComplete),
      autoNotify: job.autoNotify !== false,
      deploy: job.deploy || null,
      createdAt: job.createdAt,
      startedAt: job.startedAt || null,
      completedAt: job.completedAt || null,
      updatedAt: job.updatedAt || job.createdAt,
      steers: Array.isArray(job._steers) ? job._steers.map((s) => ({ message: s.message, at: s.at })) : [],
    };
    return out;
  }

  _emit(event) {
    const payload = { ...event, at: this.now().toISOString() };
    const deliver = (fn) => {
      try {
        const r = fn(payload);
        if (r && typeof r.catch === 'function') r.catch(() => {});
      } catch {
        /* listeners must never break runtime */
      }
    };
    if (typeof this.onEvent === 'function') deliver(this.onEvent);
    for (const sink of this.sinks) deliver(sink);
  }

  _resolveProfile(name) {
    if (!name) return null;
    const key = String(name).trim();
    const profile = this.profiles?.get ? this.profiles.get(key) : null;
    if (!profile) throw new Error(`Subagent profile "${key}" not found. Create it first with create_subagent_profile.`);
    return profile;
  }

  _buildBrief(brief, ctx = {}) {
    const profileName = brief.profile || brief.agent || brief.profileId || null;
    const profile = this._resolveProfile(profileName);
    const goal = String(brief.goal || brief.task || brief.brief || brief.message || '').trim();
    if (!goal) throw new Error('brief.goal is required for each subagent brief.');
    const tools = Array.isArray(brief.tools)
      ? brief.tools.map(String)
      : profile?.allowedTools?.length
        ? profile.allowedTools.map(String)
        : null;
    return {
      title: String(brief.title || '').trim() || cleanTitle(goal),
      goal,
      context: brief.context ? String(brief.context) : '',
      file: brief.file ? String(brief.file) : null,
      profile: profile?.name || (profileName ? String(profileName) : null),
      profileObj: profile,
      tools,
      deployOnComplete: Boolean(brief.deployOnComplete),
      autoNotify: brief.autoNotify === undefined ? true : Boolean(brief.autoNotify),
      parentSessionId: ctx.parentSessionId || ctx.session?.id || null,
      autoApprove:
        typeof ctx.autoApprove === 'boolean'
          ? ctx.autoApprove
          : ctx.session
            ? Boolean(ctx.session.autoApprove)
            : Boolean(this.config.autoApprove),
    };
  }

  _createJob(briefData, extra = {}) {
    const nowIso = this.now().toISOString();
    const job = {
      id: newJobId(),
      title: briefData.title,
      goal: briefData.goal,
      context: briefData.context,
      file: briefData.file,
      profile: briefData.profile,
      tools: briefData.tools,
      parentSessionId: briefData.parentSessionId,
      status: 'queued',
      progress: 'Queued',
      result: null,
      error: null,
      blockers: null,
      deployOnComplete: briefData.deployOnComplete,
      autoNotify: briefData.autoNotify,
      deploy: null,
      autoApprove: briefData.autoApprove,
      createdAt: nowIso,
      startedAt: null,
      completedAt: null,
      updatedAt: nowIso,
      _profile: briefData.profileObj || null,
      _steers: [],
      _controller: null,
    };
    if (extra.steers?.length) job._steers.push(...extra.steers);
    this.jobs.set(job.id, job);
    return job;
  }

  /** Start one or more background jobs and return immediately with queued records. */
  spawnBriefs(briefs, ctx = {}) {
    if (!Array.isArray(briefs) || briefs.length === 0) throw new Error('briefs must be a non-empty array.');
    if (briefs.length > MAX_BRIEFS) throw new Error(`at most ${MAX_BRIEFS} subagent briefs are allowed per spawn.`);
    const prepared = briefs.map((b, i) => {
      try {
        return this._buildBrief(b || {}, ctx);
      } catch (err) {
        throw new Error(`briefs[${i}]: ${err.message}`);
      }
    });
    const jobs = prepared.map((b) => this._createJob(b));
    this._persist();
    for (const job of jobs) {
      this._emit({ type: 'subagent_job', action: 'created', job: this.publicJob(job) });
    }
    for (const job of jobs) this._schedule(job.id);
    return jobs.map((j) => this.publicJob(j));
  }

  _schedule(id) {
    const run = () => {
      this._runJob(id).catch(() => {});
    };
    if (typeof setImmediate === 'function') setImmediate(run);
    else setTimeout(run, 0);
  }

  _briefContent(job) {
    const parts = [`# Subagent brief: ${job.title}`, '', `Goal:\n${job.goal}`];
    if (job.file) parts.push('', `File:\n${job.file}`);
    if (job.context) parts.push('', `Context:\n${job.context}`);
    parts.push(
      '',
      'When done, reply with what you finished, any files/URLs, and any blockers (use a "Blockers:" line if something is blocked).'
    );
    return parts.join('\n');
  }

  consumeSteering(id) {
    const job = this.jobs.get(id);
    if (!job || !Array.isArray(job._steers) || job._steers.length === 0) return [];
    const out = job._steers.splice(0);
    this._persist();
    return out.map((s) => s.message);
  }

  reportEvent(id, event) {
    const job = this.jobs.get(id);
    if (!job || TERMINAL_STATUSES.has(job.status)) return;
    let changed = false;
    if (event?.type === 'status' && event.message) {
      job.progress = String(event.message);
      changed = true;
    } else if (event?.type === 'tool_start') {
      job.progress = `Running ${event.name || 'tool'}...`;
      changed = true;
    } else if (event?.type === 'tool_end') {
      job.progress = `${event.ok === false ? 'Tool error' : 'Tool done'}: ${event.name || 'tool'}`;
      changed = true;
    } else if (event?.type === 'approval_required') {
      job.progress = `Waiting for approval: ${event.approval?.name || 'tool'}`;
      changed = true;
    }
    if (changed) {
      job.updatedAt = this.now().toISOString();
      this._persist();
      this._emit({ type: 'subagent_job', action: 'update', job: this.publicJob(job) });
    }
  }

  async _runJob(id) {
    const job = this.jobs.get(id);
    if (!job || job.status !== 'queued') return;
    job.status = 'running';
    job.startedAt = this.now().toISOString();
    job.updatedAt = job.startedAt;
    job.progress = 'Starting...';
    this._persist();
    this._emit({ type: 'subagent_job', action: 'started', job: this.publicJob(job) });

    const controller = new AbortController();
    job._controller = controller;
    const profile = job._profile || null;
    const childSession = {
      id: `subagent:${job.id}`,
      title: job.title,
      messages: [{ role: 'user', content: this._briefContent(job) }],
      pending: null,
      todos: [],
      autoApprove: Boolean(job.autoApprove),
    };

    let outcome;
    try {
      outcome = await this.runJob({
        job,
        brief: {
          title: job.title,
          goal: job.goal,
          context: job.context,
          file: job.file,
          profile,
          tools: job.tools,
        },
        profile,
        childSession,
        signal: controller.signal,
        onEvent: (event) => this.reportEvent(job.id, event),
        getSteering: () => this.consumeSteering(job.id),
      });
    } catch (err) {
      if (job.status === 'cancelled' || controller.signal.aborted) {
        job.status = 'cancelled';
        job.progress = 'Cancelled';
        job.completedAt = job.completedAt || this.now().toISOString();
        this._persist();
        return;
      }
      outcome = { status: 'failed', error: err?.message || String(err) };
    }

    if (job.status === 'cancelled') return;

    if (outcome?.status === 'failed') {
      const message = outcome.error || outcome.reply || 'Subagent failed.';
      job.status = 'failed';
      job.error = message;
      job.result = message;
      job.blockers = extractBlockers(message);
      job.progress = 'Failed';
      job.completedAt = this.now().toISOString();
      job.updatedAt = job.completedAt;
      job._controller = null;
      this._persist();
      this._emit({ type: 'subagent_job', action: 'failed', job: this.publicJob(job) });
      await this._notifyParent(job);
      return;
    }

    let reply = outcome?.reply && String(outcome.reply).trim() ? String(outcome.reply).trim() : '(subagent returned no answer)';
    if (outcome?.status === 'max_iterations') reply = `${reply}\n[subagent stopped at its iteration limit]`;
    const files = Array.isArray(outcome?.files) ? outcome.files : [];
    if (files.length && !reply.includes(files[0])) {
      reply += `\n\nFiles:\n${files.map((f) => `- ${f}`).join('\n')}`;
    }
    job.result = reply;
    job.blockers = outcome?.blockers ?? extractBlockers(reply);
    job.status = 'completed';
    job.progress = 'Completed';
    job.completedAt = this.now().toISOString();
    job.updatedAt = job.completedAt;
    job._controller = null;

    const profileAllowsDeploy =
      profile?.deploy === true ||
      (Array.isArray(profile?.allowedTools) &&
        (profile.allowedTools.includes('deploy_service') || profile.allowedTools.includes('deploy_site')));
    if ((job.deployOnComplete || profileAllowsDeploy) && this.deployService) {
      try {
        job.deploy = await this.deployService({});
        if (job.deploy && typeof job.deploy === 'object') {
          job.deploy = { ok: true, ...job.deploy };
        }
      } catch (err) {
        job.deploy = { ok: false, error: err?.message || String(err) };
        job.blockers = job.blockers || `Deploy failed: ${job.deploy.error}`;
      }
      job.updatedAt = this.now().toISOString();
    }

    this._persist();
    this._emit({ type: 'subagent_job', action: 'completed', job: this.publicJob(job) });
    await this._notifyParent(job);
  }

  async _notifyParent(job) {
    if (job.autoNotify === false || !job.parentSessionId || !this.store) return;
    let session = null;
    try {
      session = this.store.get(job.parentSessionId);
    } catch {
      session = null;
    }
    if (!session) return;
    const message = {
      role: 'subagent',
      id: `submsg-${crypto.randomBytes(4).toString('hex')}`,
      jobId: job.id,
      title: job.title,
      profile: job.profile || null,
      status: job.status,
      content: job.result || job.error || '(no result)',
      result: job.result || job.error || '(no result)',
      error: job.error || null,
      blockers: job.blockers || null,
      deploy: job.deploy || null,
      createdAt: this.now().toISOString(),
    };
    try {
      session.messages.push(message);
      this.store.save(session);
    } catch {
      return;
    }
    this._emit({
      type: 'subagent_message',
      sessionId: session.id,
      message,
      job: this.publicJob(job),
    });
  }

  get(id) {
    return this.jobs.get(String(id)) || null;
  }

  readJob(id) {
    return this.publicJob(this.get(id));
  }

  listJobs({ status = null } = {}) {
    let list = [...this.jobs.values()];
    if (status) list = list.filter((j) => j.status === status);
    return list
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map((j) => this.publicJob(j));
  }

  steerJob(id, guidance) {
    const job = this.get(id);
    if (!job) throw new Error('Subagent job not found.');
    const message = String(guidance ?? '').trim();
    if (!message) throw new Error('message/guidance is required.');
    if (TERMINAL_STATUSES.has(job.status)) {
      return { ok: false, job: this.publicJob(job), note: `Job is already ${job.status}; use message_agent to send a follow-up brief.` };
    }
    job._steers = job._steers || [];
    job._steers.push({ message, at: this.now().toISOString() });
    job.updatedAt = this.now().toISOString();
    this._persist();
    this._emit({ type: 'subagent_job', action: 'steered', job: this.publicJob(job), guidance: message });
    return { ok: true, job: this.publicJob(job), note: 'Guidance queued for the subagent.' };
  }

  stopJob(id) {
    const job = this.get(id);
    if (!job) throw new Error('Subagent job not found.');
    if (TERMINAL_STATUSES.has(job.status)) {
      return { ok: false, job: this.publicJob(job), note: `Job is already ${job.status}.` };
    }
    job.status = 'cancelled';
    job.progress = 'Cancelled';
    job.completedAt = this.now().toISOString();
    job.updatedAt = job.completedAt;
    if (job._controller) {
      try {
        job._controller.abort();
      } catch {
        /* ignore */
      }
      job._controller = null;
    }
    this._persist();
    this._emit({ type: 'subagent_job', action: 'cancelled', job: this.publicJob(job) });
    return { ok: true, job: this.publicJob(job), note: 'Subagent cancelled.' };
  }

  /** Send a follow-up/new brief to a child job id or a saved profile name. */
  messageAgent(args = {}, ctx = {}) {
    const target = String(args.target || args.agent || args.agentId || args.childId || args.profile || args.id || '').trim();
    if (!target) throw new Error('target (child job id or profile name) is required.');
    const message = String(args.message || args.goal || args.task || args.brief || '').trim();
    if (!message) throw new Error('message/goal is required.');
    const job = this.get(target);
    if (job) {
      if (!TERMINAL_STATUSES.has(job.status)) {
        const steered = this.steerJob(job.id, message);
        return { ok: steered.ok, action: 'steered', job: steered.job, note: steered.note };
      }
      const brief = {
        title: String(args.title || '').trim() || cleanTitle(`Follow-up: ${job.title}`),
        goal: message,
        context: args.context || (job.result ? `Previous result from ${job.title}:\n${job.result}` : ''),
        file: args.file || job.file || null,
        profile: args.profile || job.profile || null,
        tools: Array.isArray(args.tools) ? args.tools : job.tools,
        deployOnComplete: args.deployOnComplete === undefined ? false : Boolean(args.deployOnComplete),
        autoNotify: args.autoNotify === undefined ? true : Boolean(args.autoNotify),
        parentSessionId: ctx.parentSessionId || job.parentSessionId || ctx.session?.id || null,
        autoApprove:
          typeof ctx.autoApprove === 'boolean'
            ? ctx.autoApprove
            : ctx.session
              ? Boolean(ctx.session.autoApprove)
              : Boolean(job.autoApprove),
      };
      const data = this._buildBrief(brief, {
        parentSessionId: brief.parentSessionId,
        autoApprove: brief.autoApprove,
      });
      const next = this._createJob(data, { steers: job._steers || [] });
      this._persist();
      this._emit({ type: 'subagent_job', action: 'created', job: this.publicJob(next) });
      this._schedule(next.id);
      return { ok: true, action: 'spawned', job: this.publicJob(next), parentJobId: job.id };
    }
    // Target is a profile name.
    const profile = this._resolveProfile(target);
    const data = this._buildBrief(
      {
        title: args.title || cleanTitle(message),
        goal: message,
        context: args.context || '',
        file: args.file || null,
        profile: profile.name,
        tools: args.tools,
        deployOnComplete: Boolean(args.deployOnComplete),
        autoNotify: args.autoNotify === undefined ? true : Boolean(args.autoNotify),
      },
      ctx
    );
    const created = this._createJob(data);
    this._persist();
    this._emit({ type: 'subagent_job', action: 'created', job: this.publicJob(created) });
    this._schedule(created.id);
    return { ok: true, action: 'spawned', job: this.publicJob(created) };
  }

  // Convenience aliases used by integrations/tests.
  list(options) {
    return this.listJobs(options);
  }
  read(id) {
    return this.readJob(id);
  }
  spawn(briefs, ctx) {
    return this.spawnBriefs(briefs, ctx);
  }
  message(args, ctx) {
    return this.messageAgent(args, ctx);
  }
  steer(id, guidance) {
    return this.steerJob(id, guidance);
  }
  stop(id) {
    return this.stopJob(id);
  }

  async waitForJob(id, { timeoutMs = 5000, intervalMs = 10 } = {}) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const job = this.get(id);
      if (!job || TERMINAL_STATUSES.has(job.status)) return this.publicJob(job);
      await sleep(intervalMs);
    }
    return this.publicJob(this.get(id));
  }
}

export function createSubagentRuntime(options) {
  return new SubagentRuntime(options);
}

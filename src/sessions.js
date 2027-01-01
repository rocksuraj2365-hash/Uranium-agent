// JSON session store: one file per session under ./data/sessions
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

export function isValidSessionId(id) {
  return typeof id === 'string' && ID_RE.test(id);
}

export function newSessionId() {
  return `s-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

export function makeTitle(text, max = 60) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'New chat';
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export class SessionStore {
  constructor(dir) {
    this.dir = path.resolve(dir);
  }

  ensureDir() {
    fs.mkdirSync(this.dir, { recursive: true });
  }

  fileFor(id) {
    if (!isValidSessionId(id)) throw new Error('Invalid session id.');
    return path.join(this.dir, `${id}.json`);
  }

  create({ id, title } = {}) {
    this.ensureDir();
    const now = new Date().toISOString();
    const session = {
      id: id && isValidSessionId(id) ? id : newSessionId(),
      title: title || 'New chat',
      createdAt: now,
      updatedAt: now,
      messages: [],
      pending: null,
      todos: [],
      autoApprove: false,
    };
    this.save(session);
    return session;
  }

  get(id) {
    if (!isValidSessionId(id)) return null;
    const file = this.fileFor(id);
    if (!fs.existsSync(file)) return null;
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!data || typeof data !== 'object' || !Array.isArray(data.messages)) return null;
      data.pending = data.pending || null;
      if (!Array.isArray(data.todos)) data.todos = [];
      data.autoApprove = Boolean(data.autoApprove);
      return data;
    } catch {
      return null;
    }
  }

  save(session) {
    if (!session || !isValidSessionId(session.id)) throw new Error('Invalid session.');
    this.ensureDir();
    session.updatedAt = new Date().toISOString();
    const file = this.fileFor(session.id);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(session, null, 2), 'utf8');
    fs.renameSync(tmp, file);
    return session;
  }

  list() {
    if (!fs.existsSync(this.dir)) return [];
    const items = [];
    for (const name of fs.readdirSync(this.dir)) {
      if (!name.endsWith('.json')) continue;
      const id = name.slice(0, -5);
      const session = this.get(id);
      if (!session) continue;
      items.push({
        id: session.id,
        title: session.title,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        messageCount: session.messages.length,
        pending: Boolean(session.pending),
        autoApprove: Boolean(session.autoApprove),
      });
    }
    return items.sort(
      (a, b) =>
        String(b.updatedAt).localeCompare(String(a.updatedAt)) ||
        String(b.createdAt).localeCompare(String(a.createdAt)) ||
        String(b.id).localeCompare(String(a.id))
    );
  }

  delete(id) {
    if (!isValidSessionId(id)) return false;
    const file = this.fileFor(id);
    if (!fs.existsSync(file)) return false;
    fs.unlinkSync(file);
    return true;
  }
}

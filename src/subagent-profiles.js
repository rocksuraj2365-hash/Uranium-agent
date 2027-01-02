// Named reusable subagent profiles stored in data/agents.json.
import fs from 'node:fs';
import path from 'node:path';

function cleanName(name) {
  return String(name ?? '').trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
}

export class SubagentProfileStore {
  constructor(file) {
    if (!file) throw new Error('SubagentProfileStore requires a file path.');
    this.file = path.resolve(file);
  }

  _read() {
    try {
      const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (Array.isArray(data)) return data;
      if (data && Array.isArray(data.profiles)) return data.profiles;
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

  get(name) {
    const key = cleanName(name);
    if (!key) return null;
    return this._read().find((p) => p.name === key || p.name === String(name).trim()) || null;
  }

  create({ name, description, systemPrompt, allowedTools, deploy } = {}) {
    const key = cleanName(name);
    if (!key) throw new Error('profile name is required (letters, numbers, - _ .).');
    const prompt = String(systemPrompt ?? '').trim();
    if (!prompt) throw new Error('systemPrompt is required.');
    const list = this._read();
    if (list.some((p) => p.name === key)) throw new Error(`Subagent profile "${key}" already exists.`);
    const profile = {
      name: key,
      description: String(description ?? '').trim(),
      systemPrompt: prompt,
      allowedTools: Array.isArray(allowedTools) ? allowedTools.map(String) : [],
      deploy: Boolean(deploy),
      createdAt: new Date().toISOString(),
    };
    list.push(profile);
    this._write(list);
    return profile;
  }

  upsert({ name, description, systemPrompt, allowedTools, deploy } = {}) {
    const key = cleanName(name);
    if (!key) throw new Error('profile name is required (letters, numbers, - _ .).');
    const prompt = String(systemPrompt ?? '').trim();
    if (!prompt) throw new Error('systemPrompt is required.');
    const list = this._read();
    const idx = list.findIndex((p) => p.name === key);
    const profile = {
      name: key,
      description: String(description ?? '').trim(),
      systemPrompt: prompt,
      allowedTools: Array.isArray(allowedTools) ? allowedTools.map(String) : [],
      deploy: Boolean(deploy),
      createdAt: idx >= 0 ? list[idx].createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    if (idx >= 0) list[idx] = profile;
    else list.push(profile);
    this._write(list);
    return profile;
  }

  delete(name) {
    const key = cleanName(name);
    const list = this._read();
    const idx = list.findIndex((p) => p.name === key);
    if (idx === -1) return false;
    list.splice(idx, 1);
    this._write(list);
    return true;
  }

  remove(name) {
    return this.delete(name);
  }
}

export function createSubagentProfileStore(file) {
  return new SubagentProfileStore(file);
}

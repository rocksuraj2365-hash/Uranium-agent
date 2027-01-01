// Skills loader: reads ./skills/<name>/SKILL.md files shipped with the app or added by the user.
import fs from 'node:fs';
import path from 'node:path';

const NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

function summarizeSkill(content) {
  const lines = String(content).split(/\r?\n/);
  const title = (lines.find((l) => /^#\s+/.test(l.trim())) || '').replace(/^#\s+/, '').trim();
  const descLine = lines
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith('#') && !l.startsWith('---'));
  return { title, description: (descLine || '').slice(0, 240) };
}

export function listSkills(skillsDir) {
  if (!fs.existsSync(skillsDir)) return 'No skills folder found. Create ./skills/<name>/SKILL.md to add one.';
  const names = fs
    .readdirSync(skillsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && NAME_RE.test(e.name))
    .map((e) => e.name)
    .filter((name) => fs.existsSync(path.join(skillsDir, name, 'SKILL.md')))
    .sort();
  if (names.length === 0) return 'No skills available yet.';
  const rows = names.map((name) => {
    let summary = { title: name, description: '' };
    try {
      summary = summarizeSkill(fs.readFileSync(path.join(skillsDir, name, 'SKILL.md'), 'utf8'));
    } catch {
      /* ignore unreadable skill */
    }
    return `- ${name}: ${summary.title || name}${summary.description ? ` — ${summary.description}` : ''}`;
  });
  return `Available skills (load with load_skill):\n${rows.join('\n')}`;
}

export function loadSkill(skillsDir, { name } = {}) {
  const clean = String(name || '').trim().replace(/^\/+|\/+$/g, '');
  if (!NAME_RE.test(clean)) throw new Error('Invalid skill name.');
  const abs = path.resolve(skillsDir, clean, 'SKILL.md');
  const rel = path.relative(path.resolve(skillsDir), abs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Skill path escapes skills directory.');
  if (!fs.existsSync(abs)) throw new Error(`Skill "${clean}" not found. Use list_skills to see available skills.`);
  const content = fs.readFileSync(abs, 'utf8');
  return `# Skill: ${clean}\n\n${content.slice(0, 20000)}`;
}

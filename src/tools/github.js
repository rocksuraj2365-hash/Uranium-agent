// GitHub REST tools. Require GITHUB_TOKEN; all writes need user approval.
const API = 'https://api.github.com';
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function requireToken(config) {
  const token = String(config?.githubToken || '').trim();
  if (!token) {
    throw new Error('GITHUB_TOKEN is not configured. Add a GitHub personal access token to .env to use GitHub tools.');
  }
  return token;
}

function cleanRepo(repo) {
  const value = String(repo || '').trim();
  if (!REPO_RE.test(value)) throw new Error('repo must look like "owner/name".');
  return value;
}

function cleanPath(filePath) {
  const value = String(filePath || '').trim().replace(/^\/+/, '');
  if (!value) throw new Error('path is required.');
  if (value.split('/').includes('..')) throw new Error('path must not contain "..".');
  return value;
}

function encodePath(value) {
  return value.split('/').map(encodeURIComponent).join('/');
}

async function ghFetch(config, fetchImpl, url, options = {}, { requireAuth = false } = {}) {
  const token = String(config?.githubToken || '').trim();
  if (requireAuth && !token) requireToken(config);
  let res;
  try {
    res = await fetchImpl(url, {
      ...options,
      headers: {
        Accept: 'application/vnd.github+json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'MaxAI-Agent',
        ...(options.headers || {}),
      },
      signal: AbortSignal.timeout(config.requestTimeoutMs || 30000),
    });
  } catch (err) {
    throw new Error(`GitHub API request failed: ${err?.message || err}`);
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const message = data?.message || text.slice(0, 300) || `HTTP ${res.status}`;
    const hint =
      res.status === 401 ? ' (check GITHUB_TOKEN)'
      : res.status === 403 && /rate limit/i.test(message) ? ' (rate limit — set GITHUB_TOKEN or try later)'
      : res.status === 404 ? ' (repo/path/ref not found, or private repo needs GITHUB_TOKEN)'
      : '';
    throw new Error(`GitHub API error (HTTP ${res.status}): ${message}${hint}`);
  }
  return data;
}

export async function githubListRepos(config, { per_page, fetchImpl = globalThis.fetch } = {}) {
  const n = Math.max(1, Math.min(Number(per_page) || 20, 100));
  const data = await ghFetch(config, fetchImpl, `${API}/user/repos?sort=updated&per_page=${n}`, {}, { requireAuth: true });
  const repos = Array.isArray(data) ? data : [];
  if (repos.length === 0) return 'No repositories found for this token.';
  return repos
    .map((r) => `- ${r.full_name}${r.private ? ' (private)' : ''} — ${r.description || 'no description'}${r.default_branch ? ` [${r.default_branch}]` : ''}`)
    .join('\n');
}

export async function githubReadFile(config, { repo, path: filePath, ref, fetchImpl = globalThis.fetch } = {}) {
  const full = cleanRepo(repo);
  const clean = cleanPath(filePath);
  const qs = ref ? `?ref=${encodeURIComponent(String(ref))}` : '';
  const data = await ghFetch(config, fetchImpl, `${API}/repos/${full}/contents/${encodePath(clean)}${qs}`);
  if (Array.isArray(data)) {
    return `Directory ${full}/${clean}:\n${data.map((e) => `- ${e.name}${e.type === 'dir' ? '/' : ''}`).join('\n')}`;
  }
  if (!data || typeof data !== 'object') return 'No content returned.';
  if (data.type !== 'file') return `Entry ${full}/${clean} is a ${data.type || 'unknown'} (not a file).`;
  if (data.encoding === 'base64' && typeof data.content === 'string') {
    const decoded = Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString('utf8');
    const capped = decoded.length > 20000 ? `${decoded.slice(0, 20000)}\n... [truncated]` : decoded;
    return `File: ${full}/${clean} (sha ${String(data.sha || '').slice(0, 12)})\n\n${capped}`;
  }
  return data.content || data.download_url || 'No readable content.';
}

export async function githubWriteFile(config, { repo, path: filePath, content, message, branch, sha, fetchImpl = globalThis.fetch } = {}) {
  const full = cleanRepo(repo);
  const clean = cleanPath(filePath);
  if (typeof content !== 'string') throw new Error('content must be a string.');
  const commitMessage = String(message || `Update ${clean}`).slice(0, 500);
  const body = {
    message: commitMessage,
    content: Buffer.from(content, 'utf8').toString('base64'),
  };
  if (branch) body.branch = String(branch);
  if (sha) body.sha = String(sha);
  const data = await ghFetch(config, fetchImpl, `${API}/repos/${full}/contents/${encodePath(clean)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, { requireAuth: true });
  const commitSha = data?.commit?.sha || '';
  const url = data?.commit?.html_url || '';
  return `Committed ${full}/${clean}${branch ? ` on ${branch}` : ''} — commit ${commitSha}${url ? ` (${url})` : ''}`;
}

export async function githubListCommits(config, { repo, per_page, sha, fetchImpl = globalThis.fetch } = {}) {
  const full = cleanRepo(repo);
  const n = Math.max(1, Math.min(Number(per_page) || 10, 50));
  const qs = new URLSearchParams({ per_page: String(n) });
  if (sha) qs.set('sha', String(sha));
  const data = await ghFetch(config, fetchImpl, `${API}/repos/${full}/commits?${qs.toString()}`);
  const commits = Array.isArray(data) ? data : [];
  if (commits.length === 0) return 'No commits found.';
  return commits
    .map((c) => `- ${String(c.sha || '').slice(0, 10)} ${String(c.commit?.message || '').split('\n')[0]} (${c.commit?.author?.name || 'unknown'})`)
    .join('\n');
}

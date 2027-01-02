/* Max AI web UI — no framework, no build step. */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const els = {
    sidebar: $('sidebar'),
    overlay: $('overlay'),
    menuBtn: $('menuBtn'),
    newChatBtn: $('newChatBtn'),
    sessionList: $('sessionList'),
    chatSessionsBlock: $('chatSessionsBlock'),
    providerBadge: $('providerBadge'),
    tokenInput: $('tokenInput'),
    tokenSave: $('tokenSave'),
    brandName: $('brandName'),
    chatTitle: $('chatTitle'),
    chatSub: $('chatSub'),
    statusDot: $('statusDot'),
    logoutBtn: $('logoutBtn'),
    banner: $('banner'),
    messages: $('messages'),
    approvalDock: $('approvalDock'),
    composer: $('composer'),
    input: $('input'),
    sendBtn: $('sendBtn'),
    srStatus: $('srStatus'),
    autoApproveChip: $('autoApproveChip'),
    filesGrid: $('filesGrid'),
    filesRefresh: $('filesRefresh'),
    sitesGrid: $('sitesGrid'),
    sitesRefresh: $('sitesRefresh'),
    gamesGrid: $('gamesGrid'),
    gamesRefresh: $('gamesRefresh'),
    gameTemplates: $('gameTemplates'),
    gameAssetForm: $('gameAssetForm'),
    gameAssetSearch: $('gameAssetSearch'),
    gameAssetCategory: $('gameAssetCategory'),
    gameAssetNote: $('gameAssetNote'),
    gameAssetsGrid: $('gameAssetsGrid'),
    gameAssetLoadAll: $('gameAssetLoadAll'),
    gameAssetSelectAll: $('gameAssetSelectAll'),
    gameAssetClearSel: $('gameAssetClearSel'),
    gameAssetSelectedCount: $('gameAssetSelectedCount'),
    gameAssetUseTarget: $('gameAssetUseTarget'),
    gameAssetUseSelected: $('gameAssetUseSelected'),
    fileSearch: $('fileSearch'),
    automationsList: $('automationsList'),
    automationForm: $('automationForm'),
    autoName: $('autoName'),
    autoSchedule: $('autoSchedule'),
    autoPrompt: $('autoPrompt'),
    memoryList: $('memoryList'),
    memoryNewBtn: $('memoryNewBtn'),
    memoryRefresh: $('memoryRefresh'),
    memoryName: $('memoryName'),
    memoryContent: $('memoryContent'),
    memoryModeBadge: $('memoryModeBadge'),
    memorySave: $('memorySave'),
    memoryDelete: $('memoryDelete'),
    memoryPreviewToggle: $('memoryPreviewToggle'),
    memoryPreview: $('memoryPreview'),
    skillsGrid: $('skillsGrid'),
    skillsRefresh: $('skillsRefresh'),
    subagentForm: $('subagentForm'),
    subName: $('subName'),
    subDescription: $('subDescription'),
    subPrompt: $('subPrompt'),
    subTools: $('subTools'),
    subDeploy: $('subDeploy'),
    subagentsList: $('subagentsList'),
    subagentsJobs: $('subagentsJobs'),
    subagentsRefresh: $('subagentsRefresh'),
    settingsForm: $('settingsForm'),
    setAutoApprove: $('setAutoApprove'),
    setTargets: $('setTargets'),
    setWebProvider: $('setWebProvider'),
    setModel: $('setModel'),
    setAgentName: $('setAgentName'),
    settingsStatus: $('settingsStatus'),
    settingsInfo: $('settingsInfo'),
    previewModal: $('previewModal'),
    previewBody: $('previewBody'),
    previewTitle: $('previewTitle'),
    previewMeta: $('previewMeta'),
    previewIcon: $('previewIcon'),
    previewDownload: $('previewDownload'),
    previewClose: $('previewClose'),
  };

  const welcomeNode = $('welcome').cloneNode(true);

  const state = {
    section: 'chat',
    sessionId: null,
    sessions: [],
    messages: [],
    pendingApproval: null,
    autoApprove: false,
    busy: false,
    token: localStorage.getItem('uranium_token') || '',
    error: null,
    live: null,
    files: [],
    fileFilter: '',
    sites: [],
    games: [],
    gameAssets: [],
    gameAssetsLoaded: false,
    gameAssetsAllLoaded: false,
    selectedAssets: new Set(),
    automations: [],
    memoryPages: [],
    memoryMode: 'idle', // idle | edit | new
    memoryCurrent: null,
    memoryShowPreview: false,
    skills: [],
    subagents: [],
    subagentJobs: [],
    subagentEventsStarted: false,
    settings: null,
  };

  const SECTION_META = {
    chat: { title: 'Chat', sub: 'tools · memory · subagents · approval guard' },
    files: { title: 'Files', sub: 'previews for images, PDF, video, audio, HTML, docs & ZIP' },
    sites: { title: 'Sites', sub: 'hosted static/SPA sites with live URLs' },
    game: { title: '3D Game', sub: 'Game Studio · Three.js games · CC0 assets' },
    web: { title: 'Web', sub: 'search · news · images · fetch' },
    automations: { title: 'Automations', sub: 'scheduled prompts' },
    memory: { title: 'Memory', sub: 'profile · preferences · topics' },
    skills: { title: 'Skills', sub: 'SKILL.md library' },
    subagents: { title: 'Subagents', sub: 'async jobs · profiles · auto-deploy' },
    settings: { title: 'Settings', sub: 'safe runtime settings' },
  };

  /* ---------------- helpers ---------------- */
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function inlineMd(s) {
    return s
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  }

  function renderMarkdown(text) {
    const raw = String(text || '');
    const parts = raw.split(/```/);
    let html = '';
    parts.forEach((part, i) => {
      if (i % 2 === 1) {
        const nl = part.indexOf('\n');
        const code = nl >= 0 ? part.slice(nl + 1) : part;
        html += `<pre><code>${escapeHtml(code.replace(/\n$/, ''))}</code></pre>`;
        return;
      }
      const lines = part.split('\n');
      const out = [];
      let listType = null;
      let para = [];
      const flushPara = () => {
        if (para.length) {
          out.push(`<p>${para.map(inlineMd).join('<br>')}</p>`);
          para = [];
        }
      };
      const closeList = () => {
        if (listType) {
          out.push(`</${listType}>`);
          listType = null;
        }
      };
      for (const line of lines) {
        const h = line.match(/^(#{1,4})\s+(.*)$/);
        const ul = line.match(/^\s*[-*]\s+(.*)$/);
        const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
        if (h) {
          flushPara();
          closeList();
          out.push(`<h${h[1].length}>${inlineMd(escapeHtml(h[2]))}</h${h[1].length}>`);
        } else if (ul) {
          flushPara();
          if (listType !== 'ul') {
            closeList();
            out.push('<ul>');
            listType = 'ul';
          }
          out.push(`<li>${inlineMd(escapeHtml(ul[1]))}</li>`);
        } else if (ol) {
          flushPara();
          if (listType !== 'ol') {
            closeList();
            out.push('<ol>');
            listType = 'ol';
          }
          out.push(`<li>${inlineMd(escapeHtml(ol[1]))}</li>`);
        } else if (/^\s*>\s?/.test(line)) {
          flushPara();
          closeList();
          out.push(`<blockquote>${inlineMd(escapeHtml(line.replace(/^\s*>\s?/, '')))}</blockquote>`);
        } else if (/^\s*(---|\*\*\*)\s*$/.test(line)) {
          flushPara();
          closeList();
          out.push('<hr>');
        } else if (line.trim() === '') {
          flushPara();
          closeList();
        } else {
          closeList();
          para.push(escapeHtml(line));
        }
      }
      flushPara();
      closeList();
      html += out.join('');
    });
    return html;
  }

  async function api(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (state.token) headers['x-agent-token'] = state.token;
    let res;
    try {
      res = await fetch(path, { ...options, headers });
    } catch {
      throw new Error('Server se connect nahi ho paya. Is `node server.js` chal raha hai?');
    }
    let data = {};
    try {
      data = await res.json();
    } catch {
      /* ignore */
    }
    if (!res.ok) {
      if (res.status === 401) {
        window.location.href = '/login';
        throw new Error('Unauthorized — login required.');
      }
      throw new Error(data.error || `Request failed (HTTP ${res.status})`);
    }
    return data;
  }

  async function fetchTextWithAuth(url) {
    const headers = {};
    if (state.token) headers['x-agent-token'] = state.token;
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`Could not load preview (HTTP ${res.status}).`);
    return res.text();
  }

  async function streamChat(path, payload, onEvent) {
    const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
    if (state.token) headers['x-agent-token'] = state.token;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 180000);
    let res;
    try {
      res = await fetch(path, { method: 'POST', headers, body: JSON.stringify(payload), signal: controller.signal });
    } catch (err) {
      clearTimeout(timer);
      if (err?.name === 'AbortError') throw new Error('Request timeout ho gaya (180s). Dobara try karo.');
      throw new Error('Server se connect nahi ho paya. Is `node server.js` chal raha hai?');
    }
    if (!res.ok) {
      let data = {};
      try {
        data = await res.json();
      } catch {
        /* ignore */
      }
      if (res.status === 401) {
        window.location.href = '/login';
        throw new Error('Unauthorized — login required.');
      }
      throw new Error(data.error || `Request failed (HTTP ${res.status})`);
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream') || !res.body) {
      clearTimeout(timer);
      return res.json();
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let donePayload = null;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buffer.indexOf('\n\n')) >= 0) {
          const chunk = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const dataLines = chunk
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trimStart());
          if (!dataLines.length) continue;
          let ev;
          try {
            ev = JSON.parse(dataLines.join('\n'));
          } catch {
            continue;
          }
          if (ev.type === 'done') {
            const { type, ...rest } = ev;
            donePayload = rest;
            continue;
          }
          if (ev.type === 'error') {
            throw new Error(ev.error || 'Stream error');
          }
          if (onEvent) onEvent(ev);
        }
      }
    } catch (err) {
      try {
        await reader.cancel();
      } catch {
        /* ignore */
      }
      if (err?.name === 'AbortError') throw new Error('Request timeout ho gaya (180s). Dobara try karo.');
      throw err;
    } finally {
      clearTimeout(timer);
      try {
        reader.releaseLock();
      } catch {
        /* ignore */
      }
    }
    if (!donePayload) throw new Error('Stream adhoori reh gayi — connection band ho gaya.');
    return donePayload;
  }

  function setSrStatus(text) {
    if (els.srStatus) els.srStatus.textContent = text;
  }

  function formatDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    return sameDay
      ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
  }

  function truncate(s, n) {
    const str = String(s ?? '');
    return str.length > n ? `${str.slice(0, n)}…` : str;
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  }

  function extOf(name) {
    return String(name || '').toLowerCase().split('.').pop() || '';
  }

  function fileIcon(name) {
    const ext = extOf(name);
    if (ext === 'zip') return '🗜️';
    if (ext === 'pdf') return '📕';
    if (['docx', 'doc'].includes(ext)) return '📝';
    if (['md', 'txt'].includes(ext)) return '📄';
    if (['xlsx', 'xls', 'csv'].includes(ext)) return '📊';
    if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) return '🖼️';
    if (['mp4', 'webm', 'mov'].includes(ext)) return '🎬';
    if (['mp3', 'wav', 'ogg', 'm4a'].includes(ext)) return '🎵';
    if (['html', 'htm'].includes(ext)) return '🌐';
    if (['js', 'mjs', 'ts', 'py', 'sh', 'json', 'css', 'xml', 'yml', 'yaml'].includes(ext)) return '⌨️';
    return '📦';
  }

  function previewKind(name) {
    const ext = extOf(name);
    if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) return 'image';
    if (ext === 'pdf') return 'pdf';
    if (['mp4', 'webm', 'mov'].includes(ext)) return 'video';
    if (['mp3', 'wav', 'ogg', 'm4a'].includes(ext)) return 'audio';
    if (['html', 'htm'].includes(ext)) return 'html';
    if (['md', 'markdown'].includes(ext)) return 'markdown';
    if (ext === 'zip') return 'zip';
    if (['txt', 'json', 'csv', 'log', 'xml', 'yaml', 'yml', 'js', 'mjs', 'ts', 'tsx', 'jsx', 'css', 'py', 'sh', 'sql', 'ini', 'conf'].includes(ext)) return 'text';
    return 'other';
  }

  function extractGeneratedPaths(text) {
    const found = new Set();
    const add = (value) => {
      const str = String(value || '');
      for (const match of str.matchAll(/generated\/[A-Za-z0-9._~%+\-]+/g)) {
        const clean = match[0].replace(/[.,;:)\]]+$/, '');
        if (clean.length > 'generated/'.length) found.add(clean);
      }
    };
    const str = String(text || '');
    add(str);
    try {
      const walk = (value, depth = 0) => {
        if (depth > 6 || value === null || value === undefined) return;
        if (typeof value === 'string') {
          add(value);
        } else if (Array.isArray(value)) {
          for (const item of value) walk(item, depth + 1);
        } else if (typeof value === 'object') {
          for (const item of Object.values(value)) walk(item, depth + 1);
        }
      };
      walk(JSON.parse(str));
    } catch {
      /* plain text result, regex already covered it */
    }
    return [...found];
  }

  function buildShotGrid(imagePaths) {
    const shots = document.createElement('div');
    shots.className = 'tool-shots';
    for (const p of imagePaths) {
      const name = p.replace(/^generated\//, '');
      const meta = state.files.find((f) => f.name === name) || {};
      const img = document.createElement('img');
      img.className = 'tool-shot';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.src = previewUrl(p);
      img.alt = name;
      img.title = `${name} — click to zoom`;
      img.tabIndex = 0;
      img.setAttribute('role', 'button');
      const open = () => openPreview(p, name, meta);
      img.addEventListener('click', open);
      img.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          open();
        }
      });
      img.addEventListener('error', () => {
        img.classList.add('tool-shot-broken');
        img.alt = `${name} (preview load nahi hui)`;
      });
      shots.appendChild(img);
    }
    return shots;
  }

  function downloadUrl(name) {
    return `/api/files/${encodeURIComponent(name)}`;
  }

  function previewUrl(path) {
    return `/api/preview/${String(path).split('/').map(encodeURIComponent).join('/')}`;
  }

  /* ---------------- preview modal ---------------- */
  function closePreview() {
    els.previewModal.classList.add('hidden');
    els.previewBody.innerHTML = '';
    els.previewBody.querySelectorAll('video, audio').forEach((m) => {
      try {
        m.pause();
      } catch {
        /* ignore */
      }
    });
  }

  async function openPreview(path, displayName, meta = {}) {
    const name = displayName || String(path).split('/').pop();
    const kind = previewKind(name);
    els.previewIcon.textContent = fileIcon(name);
    els.previewTitle.textContent = name;
    const bits = [];
    if (meta.size !== undefined) bits.push(formatBytes(meta.size));
    if (meta.mtime || meta.modifiedAt) bits.push(formatDate(meta.mtime || meta.modifiedAt));
    bits.push(kind === 'other' ? 'file' : kind);
    els.previewMeta.textContent = bits.join(' · ');
    const isGenerated = String(path).startsWith('generated/');
    if (isGenerated) {
      const base = String(path).slice('generated/'.length);
      els.previewDownload.href = downloadUrl(base);
      els.previewDownload.setAttribute('download', base);
      els.previewDownload.classList.remove('hidden');
    } else {
      els.previewDownload.href = previewUrl(path);
      els.previewDownload.setAttribute('download', name);
      els.previewDownload.classList.remove('hidden');
    }
    els.previewModal.classList.remove('hidden');
    els.previewBody.innerHTML = '<div class="preview-loading"><span class="spinner"></span> Loading preview…</div>';
    const src = previewUrl(path);

    try {
      if (kind === 'image') {
        els.previewBody.innerHTML = '';
        const img = document.createElement('img');
        img.className = 'preview-media preview-image';
        img.src = src;
        img.alt = name;
        img.addEventListener('error', () => {
          els.previewBody.innerHTML = '<div class="preview-fallback">Image load nahi hui. Download button try karo.</div>';
        });
        els.previewBody.appendChild(img);
      } else if (kind === 'pdf') {
        els.previewBody.innerHTML = '';
        const frame = document.createElement('iframe');
        frame.className = 'preview-frame';
        frame.src = src;
        frame.title = name;
        els.previewBody.appendChild(frame);
      } else if (kind === 'video') {
        els.previewBody.innerHTML = '';
        const video = document.createElement('video');
        video.className = 'preview-media preview-video';
        video.controls = true;
        video.preload = 'metadata';
        video.src = src;
        els.previewBody.appendChild(video);
      } else if (kind === 'audio') {
        els.previewBody.innerHTML = '';
        const wrap = document.createElement('div');
        wrap.className = 'preview-audio-wrap';
        const art = document.createElement('div');
        art.className = 'preview-audio-art';
        art.textContent = '🎵';
        const audio = document.createElement('audio');
        audio.className = 'preview-audio';
        audio.controls = true;
        audio.src = src;
        wrap.append(art, audio);
        els.previewBody.appendChild(wrap);
      } else if (kind === 'html') {
        const html = await fetchTextWithAuth(src);
        els.previewBody.innerHTML = '';
        const frame = document.createElement('iframe');
        frame.className = 'preview-frame preview-html';
        frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals allow-popups');
        frame.title = name;
        frame.srcdoc = html;
        els.previewBody.appendChild(frame);
      } else if (kind === 'markdown') {
        const text = await fetchTextWithAuth(src);
        els.previewBody.innerHTML = `<div class="markdown-body preview-markdown">${renderMarkdown(text)}</div>`;
      } else if (kind === 'text') {
        const text = await fetchTextWithAuth(src);
        const pre = document.createElement('pre');
        pre.className = 'preview-code';
        const code = document.createElement('code');
        code.textContent = text.length > 300000 ? `${text.slice(0, 300000)}\n… [preview truncated]` : text;
        pre.appendChild(code);
        els.previewBody.innerHTML = '';
        els.previewBody.appendChild(pre);
      } else if (kind === 'zip') {
        let entries = Array.isArray(meta.entries) ? meta.entries : null;
        if (!entries && isGenerated) {
          try {
            const base = String(path).slice('generated/'.length);
            const data = await api(`/api/files/${encodeURIComponent(base)}/meta`);
            entries = data.meta?.entries || null;
          } catch {
            entries = null;
          }
        }
        els.previewBody.innerHTML = '';
        const info = document.createElement('div');
        info.className = 'preview-zip-info';
        if (entries && entries.length) {
          info.textContent = `Archive contains ${entries.length} file${entries.length === 1 ? '' : 's'}:`;
          const list = document.createElement('ul');
          list.className = 'zip-entries';
          for (const e of entries) {
            const li = document.createElement('li');
            const nm = document.createElement('span');
            nm.textContent = e.name;
            const sz = document.createElement('span');
            sz.className = 'zip-size';
            sz.textContent = formatBytes(e.size);
            li.append(nm, sz);
            list.appendChild(li);
          }
          els.previewBody.append(info, list);
        } else {
          info.textContent = 'ZIP archive — download to extract files.';
          els.previewBody.appendChild(info);
        }
      } else {
        els.previewBody.innerHTML = `<div class="preview-fallback"><div class="preview-fallback-icon">${fileIcon(name)}</div><p>Is file type ka inline preview available nahi hai.</p><p class="muted">Download button se file le lo.</p></div>`;
      }
    } catch (err) {
      els.previewBody.innerHTML = `<div class="preview-fallback">⚠ ${escapeHtml(err.message)}</div>`;
    }
  }

  /* ---------------- navigation ---------------- */
  function closeSidebar() {
    els.sidebar.classList.remove('open');
    els.overlay.classList.add('hidden');
  }
  function openSidebar() {
    els.sidebar.classList.add('open');
    els.overlay.classList.remove('hidden');
  }

  function switchSection(name, { silent = false } = {}) {
    const section = SECTION_META[name] ? name : 'chat';
    state.section = section;
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.dataset.view === section));
    document.querySelectorAll('.nav-item, .bottom-nav-item').forEach((b) => b.classList.toggle('active', b.dataset.section === section));
    if (els.chatSessionsBlock) els.chatSessionsBlock.classList.toggle('hidden', section !== 'chat');
    const meta = SECTION_META[section];
    if (section === 'chat') {
      els.chatTitle.textContent = currentTitle();
      els.chatSub.textContent = meta.sub;
    } else {
      els.chatTitle.textContent = meta.title;
      els.chatSub.textContent = meta.sub;
    }
    closeSidebar();
    if (!silent) {
      if (section === 'files') loadFiles();
      else if (section === 'sites') loadSites();
      else if (section === 'game') { loadGames(); if (!state.gameAssetsLoaded) loadGameAssets(); }
      else if (section === 'automations') loadAutomations();
      else if (section === 'memory') loadMemory();
      else if (section === 'skills') loadSkills();
      else if (section === 'subagents') loadSubagents();
      else if (section === 'settings') loadSettings();
      else if (section === 'chat') els.input.focus();
    }
  }

  /* ---------------- files ---------------- */
  function makeFileCard(name, meta = {}, { showDelete = false, path = null } = {}) {
    const cleanName = String(name).replace(/^generated\//, '');
    const filePath = path || `generated/${cleanName}`;
    const card = document.createElement('div');
    card.className = 'file-card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.title = 'Click to preview';
    const icon = document.createElement('span');
    icon.className = 'file-icon';
    icon.textContent = fileIcon(cleanName);
    const info = document.createElement('div');
    info.className = 'file-info';
    const title = document.createElement('div');
    title.className = 'file-name';
    title.textContent = cleanName;
    const sub = document.createElement('div');
    sub.className = 'file-meta';
    const bits = [];
    if (meta.size !== undefined) bits.push(formatBytes(meta.size));
    if (meta.mtime || meta.modifiedAt) bits.push(formatDate(meta.mtime || meta.modifiedAt));
    bits.push(extOf(cleanName).toUpperCase() || 'FILE');
    sub.textContent = bits.join(' · ');
    info.append(title, sub);
    const actions = document.createElement('div');
    actions.className = 'file-card-actions';
    const previewBtn = document.createElement('button');
    previewBtn.className = 'btn btn-ghost btn-sm file-preview-btn';
    previewBtn.type = 'button';
    previewBtn.textContent = '👁 Preview';
    previewBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      openPreview(filePath, cleanName, meta);
    });
    const link = document.createElement('a');
    link.className = 'btn btn-ghost btn-sm file-download';
    link.href = downloadUrl(cleanName);
    link.setAttribute('download', cleanName);
    link.textContent = '⬇';
    link.title = 'Download';
    link.addEventListener('click', (ev) => ev.stopPropagation());
    actions.append(previewBtn, link);
    card.append(icon, info, actions);
    card.addEventListener('click', () => openPreview(filePath, cleanName, meta));
    card.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        openPreview(filePath, cleanName, meta);
      }
    });
    if (showDelete) {
      const del = document.createElement('button');
      del.className = 'file-delete';
      del.type = 'button';
      del.title = 'Delete file';
      del.textContent = '✕';
      del.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        if (!confirm(`Delete generated/${cleanName}?`)) return;
        try {
          await api(downloadUrl(cleanName), { method: 'DELETE' });
          await loadFiles();
        } catch (err) {
          showError(err.message);
        }
      });
      actions.appendChild(del);
    }
    return card;
  }

  function renderFiles() {
    if (!els.filesGrid) return;
    els.filesGrid.innerHTML = '';
    const filter = state.fileFilter.trim().toLowerCase();
    const list = state.files.filter((f) => !filter || f.name.toLowerCase().includes(filter));
    if (!state.files.length) {
      els.filesGrid.innerHTML = '<div class="empty-hint">No generated files yet. Ask Max AI to create a document, image, audio or ZIP.</div>';
      return;
    }
    if (!list.length) {
      els.filesGrid.innerHTML = '<div class="empty-hint">No files match your search.</div>';
      return;
    }
    for (const f of list) {
      els.filesGrid.appendChild(makeFileCard(f.name, f, { showDelete: true }));
    }
  }

  async function loadFiles() {
    try {
      const data = await api('/api/files');
      state.files = data.files || [];
      renderFiles();
    } catch (err) {
      if (els.filesGrid) {
        els.filesGrid.innerHTML = `<div class="empty-hint">${escapeHtml(err.message)}</div>`;
      }
    }
  }

  /* ---------------- hosted sites ---------------- */
  function siteUrl(site) {
    return site.url || `${window.location.origin}/sites/${encodeURIComponent(site.slug)}/`;
  }

  function openSitePreview(site) {
    els.previewIcon.textContent = site.kind === 'game' ? '🎮' : '🚀';
    els.previewTitle.textContent = site.title || site.slug;
    const bits = [`/${site.slug}/`];
    if (site.fileCount !== undefined) bits.push(`${site.fileCount} files`);
    if (site.size !== undefined) bits.push(formatBytes(site.size));
    if (site.updatedAt) bits.push(`updated ${formatDate(site.updatedAt)}`);
    els.previewMeta.textContent = bits.join(' · ');
    els.previewDownload.href = `/api/sites/${encodeURIComponent(site.slug)}/zip`;
    els.previewDownload.setAttribute('download', `${site.slug}.zip`);
    els.previewDownload.classList.remove('hidden');
    els.previewModal.classList.remove('hidden');
    els.previewBody.innerHTML = '';
    const frame = document.createElement('iframe');
    frame.className = 'preview-frame preview-html';
    frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals allow-popups allow-same-origin allow-pointer-lock');
    frame.title = site.title || site.slug;
    frame.src = siteUrl(site);
    els.previewBody.appendChild(frame);
  }

  function makeSiteCard(site) {
    const url = siteUrl(site);
    const card = document.createElement('div');
    card.className = 'site-card';
    const head = document.createElement('div');
    head.className = 'site-card-head';
    const icon = document.createElement('span');
    icon.className = 'site-icon';
    icon.textContent = site.kind === 'game' ? '🎮' : '🚀';
    const info = document.createElement('div');
    info.className = 'site-info';
    const title = document.createElement('div');
    title.className = 'site-title';
    title.textContent = site.title || site.slug;
    const meta = document.createElement('div');
    meta.className = 'site-meta';
    const bits = [`/${site.slug}/`];
    if (site.fileCount !== undefined) bits.push(`${site.fileCount} files`);
    if (site.size !== undefined) bits.push(formatBytes(site.size));
    if (site.updatedAt) bits.push(formatDate(site.updatedAt));
    meta.textContent = bits.join(' · ');
    info.append(title, meta);
    head.append(icon, info);

    const link = document.createElement('a');
    link.className = 'site-url';
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = url;

    const actions = document.createElement('div');
    actions.className = 'site-actions';
    const open = document.createElement('a');
    open.className = 'btn btn-primary btn-sm';
    open.href = url;
    open.target = '_blank';
    open.rel = 'noopener noreferrer';
    open.textContent = '↗ Open';
    const preview = document.createElement('button');
    preview.className = 'btn btn-ghost btn-sm';
    preview.type = 'button';
    preview.textContent = '👁 Preview';
    preview.addEventListener('click', () => openSitePreview(site));
    const copy = document.createElement('button');
    copy.className = 'btn btn-ghost btn-sm';
    copy.type = 'button';
    copy.textContent = '📋 Copy URL';
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(url);
        copy.textContent = '✓ Copied';
      } catch {
        const tmp = document.createElement('textarea');
        tmp.value = url;
        tmp.style.position = 'fixed';
        tmp.style.opacity = '0';
        document.body.appendChild(tmp);
        tmp.select();
        try { document.execCommand('copy'); copy.textContent = '✓ Copied'; } catch { copy.textContent = 'Copy failed'; }
        tmp.remove();
      }
      setTimeout(() => (copy.textContent = '📋 Copy URL'), 1500);
    });
    const del = document.createElement('button');
    del.className = 'btn btn-deny btn-sm';
    del.type = 'button';
    del.textContent = '🗑 Delete';
    del.addEventListener('click', async () => {
      if (!confirm(`Delete hosted site "${site.title || site.slug}"?`)) return;
      try {
        await api(`/api/sites/${encodeURIComponent(site.slug)}`, { method: 'DELETE' });
        await loadSites();
      } catch (err) {
        showError(err.message);
      }
    });
    actions.append(open, preview, copy, del);
    card.append(head, link, actions);
    return card;
  }

  function renderSites() {
    if (!els.sitesGrid) return;
    els.sitesGrid.innerHTML = '';
    if (!state.sites.length) {
      els.sitesGrid.innerHTML = '<div class="empty-hint">No hosted sites yet. Chat me bolo "ek portfolio website banao aur host karo".</div>';
      return;
    }
    for (const site of state.sites) els.sitesGrid.appendChild(makeSiteCard(site));
  }

  async function loadSites() {
    if (!els.sitesGrid) return;
    try {
      const data = await api('/api/sites');
      state.sites = data.sites || [];
      renderSites();
    } catch (err) {
      els.sitesGrid.innerHTML = `<div class="empty-hint">${escapeHtml(err.message)}</div>`;
    }
  }


  /* ---------------- 3D Game Studio ---------------- */
  function prefillChat(prompt) {
    switchSection('chat', { silent: true });
    els.input.value = prompt;
    autoGrow();
    els.input.focus();
    els.input.setSelectionRange(prompt.length, prompt.length);
  }

  function makeGameCard(site) {
    const url = siteUrl(site);
    const card = document.createElement('div');
    card.className = 'site-card game-card';
    const head = document.createElement('div');
    head.className = 'site-card-head';
    const icon = document.createElement('span');
    icon.className = 'site-icon game';
    icon.textContent = '🎮';
    const info = document.createElement('div');
    info.className = 'site-info';
    const title = document.createElement('div');
    title.className = 'site-title';
    title.textContent = site.title || site.slug;
    const meta = document.createElement('div');
    meta.className = 'site-meta';
    const bits = [`/${site.slug}/`];
    if (site.genre) bits.push(String(site.genre).replaceAll('-', ' '));
    if (site.theme) bits.push(site.theme);
    if (site.updatedAt) bits.push(formatDate(site.updatedAt));
    meta.textContent = bits.join(' · ');
    info.append(title, meta);
    head.append(icon, info);

    const link = document.createElement('a');
    link.className = 'site-url';
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = url;

    const actions = document.createElement('div');
    actions.className = 'site-actions';
    const play = document.createElement('a');
    play.className = 'btn btn-primary btn-sm';
    play.href = url;
    play.target = '_blank';
    play.rel = 'noopener noreferrer';
    play.textContent = '▶ Play';
    const preview = document.createElement('button');
    preview.className = 'btn btn-ghost btn-sm';
    preview.type = 'button';
    preview.textContent = '👁 Preview';
    preview.addEventListener('click', () => openSitePreview(site));
    const copy = document.createElement('button');
    copy.className = 'btn btn-ghost btn-sm';
    copy.type = 'button';
    copy.textContent = '📋 Copy URL';
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(url);
        copy.textContent = '✓ Copied';
      } catch {
        const tmp = document.createElement('textarea');
        tmp.value = url;
        tmp.style.position = 'fixed';
        tmp.style.opacity = '0';
        document.body.appendChild(tmp);
        tmp.select();
        try { document.execCommand('copy'); copy.textContent = '✓ Copied'; } catch { copy.textContent = 'Copy failed'; }
        tmp.remove();
      }
      setTimeout(() => (copy.textContent = '📋 Copy URL'), 1500);
    });
    const del = document.createElement('button');
    del.className = 'btn btn-deny btn-sm';
    del.type = 'button';
    del.textContent = '🗑 Delete';
    del.addEventListener('click', async () => {
      if (!confirm(`Delete game "${site.title || site.slug}"?`)) return;
      try {
        await api(`/api/sites/${encodeURIComponent(site.slug)}`, { method: 'DELETE' });
        await loadGames();
        await loadSites();
      } catch (err) {
        showError(err.message);
      }
    });
    actions.append(play, preview, copy, del);
    card.append(head, link, actions);
    return card;
  }

  function renderGames() {
    if (!els.gamesGrid) return;
    els.gamesGrid.innerHTML = '';
    if (!state.games.length) {
      els.gamesGrid.innerHTML = '<div class="empty-hint">No 3D games yet. Upar koi template choose karo ya chat me bolo "ek 3D runner game banao".</div>';
      return;
    }
    for (const site of state.games) els.gamesGrid.appendChild(makeGameCard(site));
    populateAssetUseTargets();
  }

  async function loadGames() {
    if (!els.gamesGrid) return;
    try {
      const data = await api('/api/sites');
      state.games = (data.sites || []).filter((s) => s.kind === 'game');
      renderGames();
    } catch (err) {
      els.gamesGrid.innerHTML = `<div class="empty-hint">${escapeHtml(err.message)}</div>`;
    }
  }

  function updateAssetSelectionUi() {
    const count = state.selectedAssets.size;
    if (els.gameAssetSelectedCount) els.gameAssetSelectedCount.textContent = `${count} selected`;
    if (els.gameAssetUseSelected) {
      els.gameAssetUseSelected.disabled = count === 0;
      els.gameAssetUseSelected.textContent = count ? `🎮 Use selected (${count})` : '🎮 Use selected';
    }
    if (els.gameAssetSelectAll) {
      const allSelected = state.gameAssets.length > 0 && state.gameAssets.every((a) => state.selectedAssets.has(a.id));
      els.gameAssetSelectAll.textContent = allSelected ? '☑ Unselect all' : '☑ Select all 300';
    }
    if (els.gameAssetsGrid) {
      els.gameAssetsGrid.querySelectorAll('.game-asset-card').forEach((card) => {
        const id = card.dataset.assetId;
        const box = card.querySelector('.game-asset-check');
        if (box) box.checked = state.selectedAssets.has(id);
        card.classList.toggle('selected', state.selectedAssets.has(id));
      });
    }
  }

  function populateAssetUseTargets() {
    if (!els.gameAssetUseTarget) return;
    const current = els.gameAssetUseTarget.value;
    els.gameAssetUseTarget.innerHTML = '<option value="">New game (build)</option>';
    for (const site of state.games || []) {
      const opt = document.createElement('option');
      opt.value = site.slug;
      opt.textContent = `Add to: ${site.title || site.slug}`;
      els.gameAssetUseTarget.appendChild(opt);
    }
    if (current && [...els.gameAssetUseTarget.options].some((o) => o.value === current)) {
      els.gameAssetUseTarget.value = current;
    }
  }

  function renderGameAssets() {
    if (!els.gameAssetsGrid) return;
    els.gameAssetsGrid.innerHTML = '';
    if (!state.gameAssets.length) {
      els.gameAssetsGrid.innerHTML = '<div class="empty-hint">Koi asset nahi mila. Try "rock", "tree", "brick" or "metal".</div>';
      updateAssetSelectionUi();
      return;
    }
    for (const asset of state.gameAssets) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'game-asset-card';
      card.dataset.assetId = asset.id;
      card.title = `Preview and use ${asset.name} in a game`;
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.className = 'game-asset-check';
      check.title = 'Select asset';
      check.setAttribute('aria-label', `Select ${asset.name || asset.id}`);
      check.checked = state.selectedAssets.has(asset.id);
      check.addEventListener('click', (ev) => ev.stopPropagation());
      check.addEventListener('change', () => {
        if (check.checked) state.selectedAssets.add(asset.id);
        else state.selectedAssets.delete(asset.id);
        updateAssetSelectionUi();
      });
      card.appendChild(check);
      const thumb = document.createElement('div');
      thumb.className = 'game-asset-thumb';
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.alt = asset.name || asset.id;
      const localThumb = `/api/game-assets/thumb/${encodeURIComponent(asset.id)}`;
      let triedLocal = false;
      img.src = asset.thumbnailProxy || localThumb;
      img.addEventListener('error', () => {
        if (!triedLocal) {
          triedLocal = true;
          img.src = localThumb;
          return;
        }
        img.remove();
        thumb.textContent = asset.type === 'textures' ? '🧱' : asset.type === 'sounds' ? '🔊' : asset.type === 'ui' ? '🎯' : '🧊';
      });
      thumb.appendChild(img);
      const name = document.createElement('div');
      name.className = 'game-asset-name';
      name.textContent = asset.name || asset.id;
      const meta = document.createElement('div');
      meta.className = 'game-asset-meta';
      const cats = (asset.categories || []).slice(0, 2).join(' · ');
      meta.textContent = `${asset.type || 'asset'}${cats ? ` · ${cats}` : ''} · ${asset.source === 'polyhaven' ? 'CC0' : 'offline'}`;
      card.append(thumb, name, meta);
      card.addEventListener('click', () => openAssetModal(asset));
      els.gameAssetsGrid.appendChild(card);
    }
    updateAssetSelectionUi();
  }

  function assetBuildPrompt(asset, existingSlug = '') {
    const id = asset.id;
    const label = `${asset.name || id}${asset.runtimeBuilder ? `, runtime builder ${asset.runtimeBuilder}` : ''}`;
    if (existingSlug) {
      return `Add the game asset "${id}" (${label}) into my existing hosted game "${existingSlug}" (sites/${existingSlug}/). Use the 3d-game-design skill, load it correctly with no errors (runtime assets via RA.build / RA.has fallback, downloaded files from ./assets/ only, no CDN/hotlink), place it in the world so it is visible and interactive, then re-publish with host_site for the same slug, verify the live URL/assets return 200, and reply with the live URL.`;
    }
    return `Build a complete playable 3D game and use the asset "${id}" (${label}) in it. Follow the 3d-game-design skill, load assets correctly with no errors (RA.build/RA.has fallback, no CDN/hotlink), bundle/download with bundle_game_assets or download_game_asset if useful, publish with create_3d_game/host_site, verify the live URL and reply with the live URL and controls.`;
  }

  function openAssetModal(asset) {
    if (!els.previewModal || !els.previewBody) return;
    els.previewIcon.textContent = asset.type === 'textures' ? '🧱' : asset.type === 'sounds' ? '🔊' : asset.type === 'ui' ? '🎯' : '🧊';
    els.previewTitle.textContent = asset.name || asset.id;
    const bits = [asset.type || 'asset', ...(asset.categories || []).slice(0, 2), asset.source === 'polyhaven' ? 'CC0' : 'offline'];
    els.previewMeta.textContent = bits.join(' · ');
    els.previewDownload.classList.add('hidden');
    els.previewBody.innerHTML = '';

    const wrap = document.createElement('div');
    wrap.className = 'asset-modal';
    const img = document.createElement('img');
    img.className = 'preview-media preview-image asset-modal-img';
    img.alt = asset.name || asset.id;
    img.src = asset.thumbnailProxy || `/api/game-assets/thumb/${encodeURIComponent(asset.id)}`;
    img.addEventListener('error', () => { img.src = `/api/game-assets/thumb/${encodeURIComponent(asset.id)}`; });
    wrap.appendChild(img);

    const info = document.createElement('div');
    info.className = 'asset-modal-info';
    const idLine = document.createElement('div');
    idLine.className = 'asset-modal-id';
    idLine.textContent = `ID: ${asset.id}${asset.runtimeBuilder ? ` · builder: ${asset.runtimeBuilder}` : ''}`;
    info.appendChild(idLine);
    const tags = document.createElement('div');
    tags.className = 'asset-modal-tags';
    tags.textContent = (asset.tags || []).slice(0, 8).map((t) => `#${t}`).join(' ');
    info.appendChild(tags);
    const hint = document.createElement('p');
    hint.className = 'asset-modal-hint';
    hint.textContent = asset.source === 'polyhaven'
      ? 'CC0 asset — Max AI isse proxy se download karke game me laga sakta hai (procedural fallback ke saath).'
      : 'Offline procedural asset — game me turant load hota hai, koi internet nahi chahiye.';
    info.appendChild(hint);

    const actions = document.createElement('div');
    actions.className = 'asset-modal-actions';
    const buildBtn = document.createElement('button');
    buildBtn.type = 'button';
    buildBtn.className = 'btn btn-primary btn-sm';
    buildBtn.textContent = '🎮 Is asset se game banao';
    buildBtn.addEventListener('click', () => {
      closePreview();
      sendMessage(assetBuildPrompt(asset));
    });
    actions.appendChild(buildBtn);

    if (state.games && state.games.length) {
      const select = document.createElement('select');
      select.className = 'asset-modal-select';
      select.setAttribute('aria-label', 'Choose existing game');
      for (const site of state.games) {
        const opt = document.createElement('option');
        opt.value = site.slug;
        opt.textContent = site.title || site.slug;
        select.appendChild(opt);
      }
      const placeBtn = document.createElement('button');
      placeBtn.type = 'button';
      placeBtn.className = 'btn btn-ghost btn-sm';
      placeBtn.textContent = '➕ Existing game me lagao';
      placeBtn.addEventListener('click', () => {
        const slug = select.value;
        closePreview();
        sendMessage(assetBuildPrompt(asset, slug));
      });
      actions.appendChild(select);
      actions.appendChild(placeBtn);
    }

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-ghost btn-sm';
    copyBtn.textContent = '📋 Copy ID';
    copyBtn.addEventListener('click', () => {
      try { navigator.clipboard.writeText(asset.id); } catch { /* ignore */ }
      copyBtn.textContent = '✓ Copied';
      setTimeout(() => { copyBtn.textContent = '📋 Copy ID'; }, 1200);
    });
    actions.appendChild(copyBtn);
    info.appendChild(actions);
    wrap.appendChild(info);
    els.previewBody.appendChild(wrap);
    els.previewModal.classList.remove('hidden');
  }

  async function loadGameAssets(query = '', category = '', { all = false } = {}) {
    if (!els.gameAssetsGrid) return;
    els.gameAssetsGrid.innerHTML = '<div class="empty-hint">Assets load ho rahe hain…</div>';
    try {
      const q = encodeURIComponent(query || '');
      const cat = encodeURIComponent(category || '');
      const limit = all ? 300 : 36;
      const data = await api(`/api/game-assets?q=${q}&type=both&category=${cat}&limit=${limit}`);
      state.gameAssets = data.assets || [];
      state.gameAssetsLoaded = true;
      state.gameAssetsAllLoaded = all && state.gameAssets.length >= 300;
      renderGameAssets();
      if (els.gameAssetNote) {
        const total = data.total ?? data.catalogCount ?? data.count ?? state.gameAssets.length;
        const shown = data.returned ?? state.gameAssets.length;
        const src = data.source === 'fallback' ? 'local catalog (offline fallback)' : data.source === 'polyhaven' ? 'catalog + live Poly Haven' : 'Max AI catalog';
        els.gameAssetNote.textContent = `${total} assets in library · showing ${shown} from ${src}. Click any asset to preview/use, ya checkbox se select karke ek saath lagao.`;
      }
    } catch (err) {
      if (els.gameAssetsGrid) els.gameAssetsGrid.innerHTML = `<div class="empty-hint">${escapeHtml(err.message)}</div>`;
    }
  }

  function selectedAssetPrompt() {
    const ids = [...state.selectedAssets];
    const slug = els.gameAssetUseTarget ? els.gameAssetUseTarget.value : '';
    const all = ids.length >= 300;
    if (!ids.length) return '';
    const idList = ids.length > 40 ? `${ids.slice(0, 40).join(', ')}, ... (${ids.length} total)` : ids.join(', ');
    if (slug) {
      return `Load ${all ? 'ALL 300' : ids.length} selected game assets (${idList}) into my existing game "${slug}" (sites/${slug}/) in one batch: call bundle_game_assets({ slug: "${slug}", ${all ? 'all: true' : `asset_ids: ${JSON.stringify(ids)}`} }) and download any Poly Haven files needed with download_game_asset. Follow the 3d-game-design skill, place the assets in the world correctly with no errors (RA.build with RA.has fallback for procedural, ./assets/ relative paths for downloaded files, no CDN/hotlink), re-publish with host_site for the same slug, verify the live URL/assets return 200, and reply with the live URL.`;
    }
    return `Build a complete playable 3D game using ${all ? 'ALL 300 assets from the library' : `these ${ids.length} selected assets: ${idList}`}. First call bundle_game_assets with ${all ? 'all: true (all 300 assets)' : `asset_ids: ${JSON.stringify(ids)}`} for the game slug; use the 3d-game-design skill, load procedural assets via RA.build/RA.has fallback, download Poly Haven assets only via download_game_asset into ./assets/ with procedural fallbacks, place assets across the world so many are visible, publish with create_3d_game/host_site, verify the live URL and reply with the live URL and controls.`;
  }

  /* ---------------- automations ---------------- */
  function renderAutomations() {
    els.automationsList.innerHTML = '';
    if (!state.automations.length) {
      els.automationsList.innerHTML = '<div class="empty-hint">No automations yet. Create one above.</div>';
      return;
    }
    for (const a of state.automations) {
      const card = document.createElement('div');
      card.className = `automation-card${a.enabled ? '' : ' disabled'}`;
      const head = document.createElement('div');
      head.className = 'automation-head';
      const title = document.createElement('div');
      title.className = 'automation-name';
      title.textContent = a.name;
      const badge = document.createElement('span');
      badge.className = `automation-badge ${a.enabled ? 'on' : 'off'}`;
      badge.textContent = a.enabled ? 'enabled' : 'disabled';
      head.append(title, badge);
      const meta = document.createElement('div');
      meta.className = 'automation-meta';
      meta.textContent = `⏱ ${a.schedule} · next: ${a.nextRunAt ? formatDate(a.nextRunAt) : '—'} · last: ${a.lastRunAt ? formatDate(a.lastRunAt) : 'never'}`;
      const prompt = document.createElement('div');
      prompt.className = 'automation-prompt';
      prompt.textContent = a.prompt;
      const actions = document.createElement('div');
      actions.className = 'automation-actions';
      const toggle = document.createElement('button');
      toggle.className = 'btn btn-ghost btn-sm';
      toggle.type = 'button';
      toggle.textContent = a.enabled ? 'Disable' : 'Enable';
      toggle.addEventListener('click', async () => {
        try {
          await api(`/api/automations/${encodeURIComponent(a.id)}`, {
            method: 'PATCH',
            body: JSON.stringify({ enabled: !a.enabled }),
          });
          await loadAutomations();
        } catch (err) {
          showError(err.message);
        }
      });
      const run = document.createElement('button');
      run.className = 'btn btn-primary btn-sm';
      run.type = 'button';
      run.textContent = state.busy ? 'Running…' : '▶ Run now';
      run.addEventListener('click', async () => {
        try {
          await api(`/api/automations/${encodeURIComponent(a.id)}/run`, { method: 'POST', body: '{}' });
          await loadAutomations();
          await loadSessions();
        } catch (err) {
          showError(err.message);
        }
      });
      const del = document.createElement('button');
      del.className = 'btn btn-deny btn-sm';
      del.type = 'button';
      del.textContent = 'Delete';
      del.addEventListener('click', async () => {
        if (!confirm(`Delete automation "${a.name}"?`)) return;
        try {
          await api(`/api/automations/${encodeURIComponent(a.id)}`, { method: 'DELETE' });
          await loadAutomations();
        } catch (err) {
          showError(err.message);
        }
      });
      actions.append(toggle, run, del);
      card.append(head, meta, prompt, actions);
      if (a.lastResult) {
        const last = document.createElement('div');
        last.className = 'automation-last';
        last.textContent = `Last result: ${truncate(String(a.lastResult).replace(/\s+/g, ' '), 180)}`;
        card.appendChild(last);
      }
      els.automationsList.appendChild(card);
    }
  }

  async function loadAutomations() {
    try {
      const data = await api('/api/automations');
      state.automations = data.automations || [];
      renderAutomations();
    } catch (err) {
      if (els.automationsList) {
        els.automationsList.innerHTML = `<div class="empty-hint">${escapeHtml(err.message)}</div>`;
      }
    }
  }

  /* ---------------- memory ---------------- */
  function renderMemoryList() {
    els.memoryList.innerHTML = '';
    if (!state.memoryPages.length) {
      els.memoryList.innerHTML = '<div class="empty-hint">Memory wiki is empty. Create a page to get started.</div>';
      return;
    }
    for (const p of state.memoryPages) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = `memory-item${state.memoryCurrent === p.name ? ' active' : ''}`;
      const top = document.createElement('div');
      top.className = 'memory-item-top';
      const icon = document.createElement('span');
      icon.textContent = p.name === 'profile.md' ? '👤' : p.name === 'preferences.md' ? '⭐' : '📝';
      const title = document.createElement('span');
      title.className = 'memory-item-title';
      title.textContent = p.title || p.name;
      top.append(icon, title);
      const name = document.createElement('div');
      name.className = 'memory-item-name';
      name.textContent = p.name;
      const prev = document.createElement('div');
      prev.className = 'memory-item-preview';
      prev.textContent = p.preview || '(empty)';
      item.append(top, name, prev);
      item.addEventListener('click', () => openMemoryPage(p.name));
      els.memoryList.appendChild(item);
    }
  }

  async function loadMemory() {
    try {
      const data = await api('/api/memory');
      state.memoryPages = data.pages || [];
      renderMemoryList();
    } catch (err) {
      els.memoryList.innerHTML = `<div class="empty-hint">${escapeHtml(err.message)}</div>`;
    }
  }

  async function openMemoryPage(name) {
    try {
      const data = await api(`/api/memory/${String(name).split('/').map(encodeURIComponent).join('/')}`);
      const page = data.page;
      state.memoryMode = 'edit';
      state.memoryCurrent = page.name;
      els.memoryName.value = page.name;
      els.memoryContent.value = page.content;
      els.memoryModeBadge.textContent = 'editing';
      els.memoryModeBadge.className = 'badge on';
      els.memoryDelete.disabled = false;
      updateMemoryPreview();
      renderMemoryList();
    } catch (err) {
      showError(err.message);
    }
  }

  function newMemoryPage() {
    state.memoryMode = 'new';
    state.memoryCurrent = null;
    els.memoryName.value = '';
    els.memoryContent.value = '# New page\n\n- ';
    els.memoryModeBadge.textContent = 'new page';
    els.memoryModeBadge.className = 'badge warn';
    els.memoryDelete.disabled = true;
    updateMemoryPreview();
    renderMemoryList();
    els.memoryName.focus();
  }

  function updateMemoryPreview() {
    if (!els.memoryPreview) return;
    els.memoryPreview.classList.toggle('hidden', !state.memoryShowPreview);
    if (state.memoryShowPreview) {
      els.memoryPreview.innerHTML = renderMarkdown(els.memoryContent.value);
    }
  }

  async function saveMemoryPage() {
    const name = els.memoryName.value.trim();
    const content = els.memoryContent.value;
    if (!name) {
      els.memoryModeBadge.textContent = 'name required';
      els.memoryName.focus();
      return;
    }
    try {
      if (state.memoryMode === 'new' || !state.memoryCurrent) {
        await api('/api/memory', { method: 'POST', body: JSON.stringify({ name, content }) });
        state.memoryMode = 'edit';
      } else {
        await api(`/api/memory/${state.memoryCurrent.split('/').map(encodeURIComponent).join('/')}`, {
          method: 'PUT',
          body: JSON.stringify({ content }),
        });
      }
      await loadMemory();
      state.memoryCurrent = name.toLowerCase().endsWith('.md') ? name : `${name}.md`;
      els.memoryModeBadge.textContent = 'saved ✓';
      els.memoryModeBadge.className = 'badge on';
      renderMemoryList();
    } catch (err) {
      els.memoryModeBadge.textContent = err.message;
      els.memoryModeBadge.className = 'badge err';
    }
  }

  async function deleteMemoryPage() {
    if (!state.memoryCurrent) return;
    if (!confirm(`Delete memory page "${state.memoryCurrent}"?`)) return;
    try {
      await api(`/api/memory/${state.memoryCurrent.split('/').map(encodeURIComponent).join('/')}`, { method: 'DELETE' });
      state.memoryMode = 'idle';
      state.memoryCurrent = null;
      els.memoryName.value = '';
      els.memoryContent.value = '';
      els.memoryModeBadge.textContent = 'select a page';
      els.memoryModeBadge.className = 'badge';
      els.memoryDelete.disabled = true;
      updateMemoryPreview();
      await loadMemory();
    } catch (err) {
      showError(err.message);
    }
  }

  /* ---------------- skills ---------------- */
  function renderSkills() {
    els.skillsGrid.innerHTML = '';
    if (!state.skills.length) {
      els.skillsGrid.innerHTML = '<div class="empty-hint">No skills found. Add skills/&lt;name&gt;/SKILL.md to create one.</div>';
      return;
    }
    for (const s of state.skills) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'skill-card';
      const head = document.createElement('div');
      head.className = 'skill-head';
      const icon = document.createElement('span');
      icon.className = 'skill-icon';
      icon.textContent = '🧩';
      const title = document.createElement('span');
      title.className = 'skill-title';
      title.textContent = s.title || s.name;
      head.append(icon, title);
      const name = document.createElement('div');
      name.className = 'skill-name';
      name.textContent = `skills/${s.name}/SKILL.md`;
      const desc = document.createElement('p');
      desc.className = 'skill-desc';
      desc.textContent = s.description || 'No description.';
      card.append(head, name, desc);
      card.addEventListener('click', () => openSkill(s.name));
      els.skillsGrid.appendChild(card);
    }
  }

  async function loadSkills() {
    try {
      const data = await api('/api/skills');
      state.skills = data.skills || [];
      renderSkills();
    } catch (err) {
      els.skillsGrid.innerHTML = `<div class="empty-hint">${escapeHtml(err.message)}</div>`;
    }
  }

  async function openSkill(name) {
    try {
      const data = await api(`/api/skills/${encodeURIComponent(name)}`);
      const skill = data.skill;
      els.previewIcon.textContent = '🧩';
      els.previewTitle.textContent = skill.title || skill.name;
      els.previewMeta.textContent = `skills/${skill.name}/SKILL.md`;
      els.previewDownload.classList.add('hidden');
      els.previewBody.innerHTML = `<div class="markdown-body preview-markdown">${renderMarkdown(skill.content)}</div>`;
      els.previewModal.classList.remove('hidden');
    } catch (err) {
      showError(err.message);
    }
  }

  /* ---------------- subagents ---------------- */
  function statusBadge(status) {
    const s = String(status || 'queued');
    const badge = document.createElement('span');
    badge.className = `job-badge job-badge-${s}`;
    badge.textContent = s;
    return badge;
  }

  function renderSubagentJobs() {
    if (!els.subagentsJobs) return;
    els.subagentsJobs.innerHTML = '';
    if (!state.subagentJobs.length) {
      els.subagentsJobs.innerHTML = '<div class="empty-hint">No subagent jobs yet. Ask Max AI to delegate a task with spawn_subagents.</div>';
      return;
    }
    for (const job of state.subagentJobs) {
      const card = document.createElement('div');
      card.className = `subagent-card subagent-job-card job-${job.status}`;
      const head = document.createElement('div');
      head.className = 'subagent-head';
      const title = document.createElement('div');
      title.className = 'subagent-name';
      title.textContent = `⚡ ${job.title || job.id}`;
      head.append(title, statusBadge(job.status));
      const meta = document.createElement('div');
      meta.className = 'subagent-job-meta';
      meta.textContent = `${job.id}${job.profile ? ` · profile: ${job.profile}` : ''}${job.deployOnComplete ? ' · auto-deploy' : ''} · ${formatDate(job.updatedAt)}`;
      const progress = document.createElement('div');
      progress.className = 'subagent-progress';
      progress.textContent = job.progress || job.status;
      card.append(head, meta, progress);
      if (job.result) {
        const preview = document.createElement('div');
        preview.className = 'subagent-result-preview';
        const text = String(job.result);
        preview.textContent = text.length > 600 ? `${text.slice(0, 600)}…` : text;
        card.appendChild(preview);
      }
      if (job.error) {
        const errEl = document.createElement('div');
        errEl.className = 'subagent-error';
        errEl.textContent = `⚠ ${job.error}`;
        card.appendChild(errEl);
      }
      if (job.deploy) {
        const dep = document.createElement('div');
        dep.className = `subagent-deploy ${job.deploy.ok === false ? 'failed' : 'ok'}`;
        dep.textContent = job.deploy.ok === false
          ? `🚀 Deploy failed: ${job.deploy.error || 'unknown error'}`
          : `🚀 Deployed${job.deploy.serviceId ? ` · ${job.deploy.serviceId}` : ''}${job.deploy.deployId ? ` · ${job.deploy.deployId}` : ''} (${job.deploy.status || 'triggered'})`;
        card.appendChild(dep);
      }
      const actions = document.createElement('div');
      actions.className = 'subagent-job-actions';
      if (job.status === 'queued' || job.status === 'running') {
        const stop = document.createElement('button');
        stop.className = 'btn btn-deny btn-sm';
        stop.type = 'button';
        stop.textContent = '⏹ Stop';
        stop.addEventListener('click', async () => {
          try {
            await api(`/api/subagents/jobs/${encodeURIComponent(job.id)}/stop`, { method: 'POST' });
            await loadSubagents();
          } catch (err) {
            showError(err.message);
          }
        });
        actions.appendChild(stop);
      }
      const msgBtn = document.createElement('button');
      msgBtn.className = 'btn btn-ghost btn-sm';
      msgBtn.type = 'button';
      msgBtn.textContent = '💬 Message';
      msgBtn.addEventListener('click', async () => {
        const message = prompt(`Message ${job.title || job.id}:`);
        if (!message || !message.trim()) return;
        try {
          await api(`/api/subagents/jobs/${encodeURIComponent(job.id)}/message`, {
            method: 'POST',
            body: JSON.stringify({ message: message.trim() }),
          });
          await loadSubagents();
        } catch (err) {
          showError(err.message);
        }
      });
      actions.appendChild(msgBtn);
      card.appendChild(actions);
      els.subagentsJobs.appendChild(card);
    }
  }

  function renderSubagents() {
    els.subagentsList.innerHTML = '';
    if (!state.subagents.length) {
      els.subagentsList.innerHTML = '<div class="empty-hint">No subagent profiles yet. Create one above.</div>';
      return;
    }
    for (const p of state.subagents) {
      const card = document.createElement('div');
      card.className = 'subagent-card';
      const head = document.createElement('div');
      head.className = 'subagent-head';
      const title = document.createElement('div');
      title.className = 'subagent-name';
      title.textContent = `🤖 ${p.name}`;
      const del = document.createElement('button');
      del.className = 'btn btn-deny btn-sm';
      del.type = 'button';
      del.textContent = 'Delete';
      del.addEventListener('click', async () => {
        if (!confirm(`Delete subagent profile "${p.name}"?`)) return;
        try {
          await api(`/api/subagents/${encodeURIComponent(p.name)}`, { method: 'DELETE' });
          await loadSubagents();
        } catch (err) {
          showError(err.message);
        }
      });
      head.append(title, del);
      const desc = document.createElement('div');
      desc.className = 'subagent-desc';
      desc.textContent = p.description || '(no description)';
      const tools = document.createElement('div');
      tools.className = 'subagent-tools';
      tools.textContent = `Tools: ${p.allowedTools && p.allowedTools.length ? p.allowedTools.join(', ') : 'default'}${p.deploy ? ' · auto-deploy ON' : ''}`;
      const prompt = document.createElement('pre');
      prompt.className = 'subagent-prompt';
      prompt.textContent = p.systemPrompt;
      card.append(head, desc, tools, prompt);
      els.subagentsList.appendChild(card);
    }
  }

  async function loadSubagentJobs() {
    try {
      const data = await api('/api/subagents/jobs');
      state.subagentJobs = data.jobs || [];
      if (Array.isArray(data.profiles) && !state.subagents.length) state.subagents = data.profiles;
      renderSubagentJobs();
    } catch {
      /* runtime may be unavailable in some contexts */
    }
  }

  async function loadSubagents() {
    try {
      const data = await api('/api/subagents');
      state.subagents = data.profiles || [];
      renderSubagents();
      await loadSubagentJobs();
    } catch (err) {
      els.subagentsList.innerHTML = `<div class="empty-hint">${escapeHtml(err.message)}</div>`;
      await loadSubagentJobs();
    }
  }

  function handleSubagentEvent(ev) {
    if (!ev || !ev.type) return;
    if (ev.type === 'subagent_job') {
      if (state.section === 'subagents') loadSubagentJobs();
      if (ev.job && !state.subagentJobs.some((j) => j.id === ev.job.id)) {
        state.subagentJobs.unshift(ev.job);
      } else if (ev.job) {
        state.subagentJobs = state.subagentJobs.map((j) => (j.id === ev.job.id ? ev.job : j));
      }
    } else if (ev.type === 'subagent_message') {
      if (ev.sessionId && ev.sessionId === state.sessionId && ev.message) {
        if (!state.messages.some((m) => m.id && m.id === ev.message.id)) {
          state.messages.push(ev.message);
          if (!state.busy) renderMessages();
        }
      }
      loadSessions();
      if (state.section === 'subagents') loadSubagentJobs();
    }
  }

  async function connectSubagentEvents() {
    if (state.subagentEventsStarted) return;
    state.subagentEventsStarted = true;
    const headers = { Accept: 'text/event-stream' };
    if (state.token) headers['x-agent-token'] = state.token;
    while (true) {
      try {
        const res = await fetch('/api/subagents/events', { headers });
        if (res.status === 401) return;
        if (!res.ok || !res.body) throw new Error('events unavailable');
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let idx;
          while ((idx = buffer.indexOf('\n\n')) >= 0) {
            const chunk = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);
            const dataLines = chunk
              .split('\n')
              .filter((line) => line.startsWith('data:'))
              .map((line) => line.slice(5).trimStart());
            if (!dataLines.length) continue;
            try {
              handleSubagentEvent(JSON.parse(dataLines.join('\n')));
            } catch {
              /* ignore malformed event */
            }
          }
        }
      } catch {
        /* reconnect below */
      }
      await new Promise((r) => setTimeout(r, 4000));
    }
  }

  /* ---------------- settings ---------------- */
  function renderSettingsInfo(s) {
    const rows = [
      ['Agent', s.agentName || 'Max AI'],
      ['Provider', s.provider || 'not configured'],
      ['Active model', s.model || '—'],
      ['Model override', s.modelOverride || 'none (default)'],
      ['Version', s.version || '—'],
      ['Auth', s.authEnabled ? 'enabled' : 'disabled (local / AUTH_DISABLED)'],
      ['Workspace', s.workspace?.root || '—'],
      ['Generated files', s.workspace?.generated || '—'],
      ['Memory folder', s.workspace?.memory || '—'],
      ['Skills folder', s.workspace?.skills || '—'],
      ['Feature flags', Object.entries(s.featureFlags || {}).map(([k, v]) => `${k}: ${v ? 'on' : 'off'}`).join(' · ')],
    ];
    els.settingsInfo.innerHTML = '';
    for (const [k, v] of rows) {
      const cell = document.createElement('div');
      cell.className = 'info-cell';
      const key = document.createElement('div');
      key.className = 'info-key';
      key.textContent = k;
      const val = document.createElement('div');
      val.className = 'info-val';
      val.textContent = String(v);
      cell.append(key, val);
      els.settingsInfo.appendChild(cell);
    }
  }

  function applySettingsToUi(s) {
    if (!s) return;
    if (s.agentName && els.brandName) els.brandName.textContent = s.agentName;
    document.title = s.agentName ? `${s.agentName} — personal agent` : 'Max AI';
    if (s.autoApprove) {
      els.chatSub.textContent = 'auto-approve ON · approval guard OFF';
    } else if (state.section === 'chat') {
      els.chatSub.textContent = SECTION_META.chat.sub;
    }
  }

  async function loadSettings() {
    try {
      const data = await api('/api/settings');
      const s = data.settings;
      state.settings = s;
      els.setAutoApprove.checked = Boolean(s.autoApprove);
      els.setTargets.value = (s.securityAllowedTargets || []).join(', ');
      els.setWebProvider.value = s.webSearchProvider || 'auto';
      els.setModel.value = s.modelOverride || '';
      els.setAgentName.value = s.agentName || '';
      renderSettingsInfo(s);
      applySettingsToUi(s);
    } catch (err) {
      els.settingsInfo.innerHTML = `<div class="empty-hint">${escapeHtml(err.message)}</div>`;
    }
  }

  async function saveSettings() {
    const payload = {
      autoApprove: Boolean(els.setAutoApprove.checked),
      securityAllowedTargets: els.setTargets.value.split(',').map((s) => s.trim()).filter(Boolean),
      webSearchProvider: els.setWebProvider.value,
      modelOverride: els.setModel.value.trim(),
      agentName: els.setAgentName.value.trim() || 'Max AI',
    };
    els.settingsStatus.textContent = 'Saving…';
    els.settingsStatus.className = 'settings-status';
    try {
      const data = await api('/api/settings', { method: 'PATCH', body: JSON.stringify(payload) });
      state.settings = data.settings;
      renderSettingsInfo(data.settings);
      applySettingsToUi(data.settings);
      els.settingsStatus.textContent = '✓ Saved';
      els.settingsStatus.className = 'settings-status ok';
      await loadHealth();
      setTimeout(() => {
        if (els.settingsStatus.textContent === '✓ Saved') {
          els.settingsStatus.textContent = '';
        }
      }, 2500);
    } catch (err) {
      els.settingsStatus.textContent = `⚠ ${err.message}`;
      els.settingsStatus.className = 'settings-status err';
    }
  }

  /* ---------------- sidebar sessions ---------------- */
  function renderSessions() {
    els.sessionList.innerHTML = '';
    if (!state.sessions.length) {
      els.sessionList.innerHTML = '<div class="empty-hint">No sessions yet.</div>';
      return;
    }
    for (const s of state.sessions) {
      const item = document.createElement('div');
      item.className = `session-item${s.id === state.sessionId ? ' active' : ''}`;
      const info = document.createElement('div');
      info.className = 'session-info';
      const title = document.createElement('div');
      title.className = 'session-title';
      title.textContent = s.title || 'New chat';
      const meta = document.createElement('div');
      meta.className = 'session-meta';
      meta.textContent = formatDate(s.updatedAt);
      if (s.pending) {
        const pill = document.createElement('span');
        pill.className = 'pending-pill';
        pill.textContent = ' • approval pending';
        meta.appendChild(pill);
      }
      info.append(title, meta);
      const del = document.createElement('button');
      del.className = 'session-del';
      del.title = 'Delete session';
      del.textContent = '✕';
      del.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        if (!confirm('Delete this session?')) return;
        try {
          await api(`/api/sessions/${encodeURIComponent(s.id)}`, { method: 'DELETE' });
          if (state.sessionId === s.id) newChat();
          await loadSessions();
        } catch (err) {
          showError(err.message);
        }
      });
      item.append(info, del);
      item.addEventListener('click', () => {
        openSession(s.id);
        closeSidebar();
        if (state.section !== 'chat') switchSection('chat', { silent: true });
      });
      els.sessionList.appendChild(item);
    }
  }

  async function loadSessions() {
    try {
      const data = await api('/api/sessions');
      state.sessions = data.sessions || [];
      renderSessions();
    } catch (err) {
      showError(err.message);
    }
  }

  /* ---------------- messages ---------------- */
  function toolCard(tc, resultMsg) {
    let args = {};
    try {
      args = JSON.parse(tc.function?.arguments || '{}');
    } catch {
      args = { raw: tc.function?.arguments };
    }
    const resultText = resultMsg ? String(resultMsg.content ?? '') : '';
    const denied = /^(User denied|Denied:|Error:)/.test(resultText);
    const argsPreview = truncate(JSON.stringify(args), 140);
    const summaryText = resultText ? truncate(resultText.replace(/\s+/g, ' ').trim(), 180) : '';

    const details = document.createElement('details');
    details.className = 'tool-card';

    const summary = document.createElement('summary');
    summary.className = 'tool-head';
    summary.innerHTML = `<span class="tool-icon">${resultMsg ? (denied ? '✕' : '✓') : '🛠️'}</span>
      <span class="tool-main">
        <span class="tool-title">
          <span class="tool-name">${escapeHtml(tc.function?.name || 'tool')}</span>
          <span class="tool-args-preview">${escapeHtml(argsPreview)}</span>
        </span>
        <span class="tool-summary">${escapeHtml(summaryText || (resultMsg ? '' : 'running…'))}</span>
      </span>
      <span class="tool-status ${denied ? 'denied' : 'ok'}">${resultMsg ? (denied ? 'blocked / error' : 'done') : 'running…'}</span>`;

    const body = document.createElement('div');
    body.className = 'tool-body';

    const label1 = document.createElement('div');
    label1.className = 'tool-label';
    label1.textContent = 'arguments';
    const pre1 = document.createElement('pre');
    pre1.className = 'tool-pre';
    pre1.textContent = JSON.stringify(args, null, 2);
    body.append(label1, pre1);

    if (resultMsg) {
      const label2 = document.createElement('div');
      label2.className = 'tool-label';
      label2.textContent = 'result';
      const pre2 = document.createElement('pre');
      pre2.className = 'tool-pre';
      pre2.textContent = resultText.length > 4000 ? `${resultText.slice(0, 4000)}\n… [truncated in UI]` : resultText;
      body.append(label2, pre2);
    }

    details.append(summary, body);

    const generated = extractGeneratedPaths(resultText);
    if (generated.length) {
      const wrap = document.createElement('div');
      wrap.className = 'tool-result-wrap';
      const imagePaths = generated.filter((p) => /\.(png|jpe?g|webp|gif)$/i.test(p));
      const shots = imagePaths.length ? buildShotGrid(imagePaths) : null;
      const cards = document.createElement('div');
      cards.className = 'file-cards';
      for (const p of generated) {
        const name = p.replace(/^generated\//, '');
        const meta = state.files.find((f) => f.name === name) || {};
        cards.appendChild(makeFileCard(name, meta, { path: p }));
      }
      wrap.append(details, ...(shots ? [shots] : []), cards);
      return wrap;
    }
    return details;
  }

  function liveToolCard(tool) {
    const card = document.createElement('div');
    card.className = `tool-card live-tool ${tool.status}`;
    const argsStr = typeof tool.args === 'string' ? tool.args : JSON.stringify(tool.args ?? {});
    const argsPreview = truncate(argsStr, 140);
    const summaryText = tool.summary ? truncate(tool.summary, 180) : tool.status === 'running' ? 'chal raha hai…' : '';
    const icon =
      tool.status === 'running'
        ? '<span class="spinner" aria-hidden="true"></span>'
        : tool.status === 'done'
          ? '✓'
          : '✕';
    const statusLabel = tool.status === 'running' ? 'running…' : tool.status === 'done' ? 'done' : 'error';

    const head = document.createElement('div');
    head.className = 'tool-head';
    head.innerHTML = `<span class="tool-icon">${icon}</span>
      <span class="tool-main">
        <span class="tool-title">
          <span class="tool-name">${escapeHtml(tool.name || 'tool')}</span>
          <span class="tool-args-preview">${escapeHtml(argsPreview)}</span>
        </span>
        <span class="tool-summary">${escapeHtml(summaryText)}</span>
      </span>
      <span class="tool-status ${tool.status}">${statusLabel}</span>`;
    card.appendChild(head);
    if (tool.status === 'done' && summaryText) {
      const liveGenerated = extractGeneratedPaths(summaryText);
      const liveImages = liveGenerated.filter((p) => /\.(png|jpe?g|webp|gif)$/i.test(p));
      if (liveImages.length) card.appendChild(buildShotGrid(liveImages));
    }
    return card;
  }

  function syncLive() {
    const existing = $('liveActivity');
    if (!state.busy || !state.live) {
      if (existing) existing.remove();
      return;
    }
    let root = existing;
    if (!root) {
      root = document.createElement('div');
      root.id = 'liveActivity';
      root.className = 'live-activity';
      root.innerHTML = `<div class="row assistant live-row">
          <div class="avatar">⚡</div>
          <div class="bubble live-bubble">
            <div class="live-status-row">
              <span class="live-orb" aria-hidden="true"></span>
              <span class="live-status shimmer-text"></span>
              <span class="typing" aria-hidden="true"><span></span><span></span><span></span></span>
            </div>
          </div>
        </div>
        <div class="live-tools"></div>`;
      els.messages.appendChild(root);
    }
    const statusEl = root.querySelector('.live-status');
    const statusText = state.live.status || 'Soch raha hoon...';
    if (statusEl.textContent !== statusText) statusEl.textContent = statusText;

    const toolsEl = root.querySelector('.live-tools');
    const sig = JSON.stringify(state.live.tools.map((t) => [t.id, t.status, t.summary]));
    if (toolsEl.dataset.sig !== sig) {
      toolsEl.dataset.sig = sig;
      toolsEl.innerHTML = '';
      for (const tool of state.live.tools) toolsEl.appendChild(liveToolCard(tool));
    }
    scrollToBottom();
  }

  function handleStreamEvent(ev) {
    if (!state.live) state.live = { status: 'Soch raha hoon...', tools: [] };
    if (ev.type === 'status') {
      const msg = String(ev.message || '');
      if (/^Thinking/i.test(msg)) state.live.status = 'Soch raha hoon...';
      else if (/^Calling tool/i.test(msg)) state.live.status = 'Tool chala raha hoon...';
      else if (/^Calling \d+ tools/i.test(msg)) state.live.status = 'Tools chala raha hoon...';
      else if (/^Writing reply/i.test(msg)) state.live.status = 'Jawab likh raha hoon...';
      else state.live.status = msg || state.live.status;
      setSrStatus(state.live.status);
      syncLive();
    } else if (ev.type === 'tool_start') {
      state.live.status = `Tool chala raha hoon: ${ev.name || 'tool'}`;
      state.live.tools.push({
        id: `${Date.now()}-${state.live.tools.length}`,
        name: ev.name || 'tool',
        args: ev.args,
        status: 'running',
        summary: '',
      });
      setSrStatus(state.live.status);
      syncLive();
    } else if (ev.type === 'tool_end') {
      const list = state.live.tools;
      let tool = null;
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].status === 'running' && (!ev.name || list[i].name === ev.name)) {
          tool = list[i];
          break;
        }
      }
      if (!tool) {
        for (let i = list.length - 1; i >= 0; i--) {
          if (list[i].status === 'running') {
            tool = list[i];
            break;
          }
        }
      }
      if (tool) {
        tool.status = ev.ok ? 'done' : 'error';
        tool.summary = ev.summary || '';
      }
      state.live.status = ev.ok
        ? 'Result mil gaya — aage soch raha hoon...'
        : 'Tool me error aaya — sambhal raha hoon...';
      if (ev.summary && /generated\//.test(String(ev.summary))) loadFiles();
      setSrStatus(state.live.status);
      syncLive();
    } else if (ev.type === 'approval_resolved') {
      if (typeof ev.autoApprove === 'boolean') state.autoApprove = ev.autoApprove;
      if (state.pendingApproval && (!ev.id || state.pendingApproval.id === ev.id)) {
        state.pendingApproval = null;
        renderApproval();
        updateComposerState();
      }
      renderAutoApproveChip();
    } else if (ev.type === 'approval_required') {
      state.live.status = 'Aapke approval ka intezaar hai...';
      if (ev.approval) state.pendingApproval = ev.approval;
      setSrStatus(state.live.status);
      syncLive();
      renderApproval();
      updateComposerState();
    }
  }

  function renderMessages() {
    els.messages.innerHTML = '';
    if (state.messages.length === 0 && !state.busy && !state.pendingApproval && !state.error) {
      els.messages.appendChild(welcomeNode.cloneNode(true));
      bindChips();
      return;
    }

    const results = new Map();
    for (const m of state.messages) {
      if (m.role === 'tool' && m.tool_call_id) results.set(m.tool_call_id, m);
    }

    for (const m of state.messages) {
      if (m.role === 'user') {
        const row = document.createElement('div');
        row.className = 'row user';
        const bubble = document.createElement('div');
        bubble.className = 'bubble';
        bubble.textContent = m.content;
        row.appendChild(bubble);
        els.messages.appendChild(row);
      } else if (m.role === 'subagent') {
        const card = document.createElement('div');
        card.className = `subagent-result-card status-${m.status || 'completed'}`;
        const head = document.createElement('div');
        head.className = 'subagent-result-head';
        const title = document.createElement('div');
        title.className = 'subagent-result-title';
        title.textContent = `🤖 Subagent: ${m.title || 'Task'}`;
        head.append(title, statusBadge(m.status || 'completed'));
        const meta = document.createElement('div');
        meta.className = 'subagent-result-meta';
        meta.textContent = `${m.profile ? `profile: ${m.profile} · ` : ''}${m.jobId || ''}${m.createdAt ? ` · ${formatDate(m.createdAt)}` : ''}`;
        const body = document.createElement('div');
        body.className = 'subagent-result-body markdown-body';
        body.innerHTML = renderMarkdown(m.content || m.result || '');
        card.append(head, meta, body);
        if (m.blockers) {
          const blockers = document.createElement('div');
          blockers.className = 'subagent-result-blockers';
          blockers.textContent = `⚠ Blockers: ${m.blockers}`;
          card.appendChild(blockers);
        }
        if (m.deploy) {
          const dep = document.createElement('div');
          dep.className = `subagent-deploy ${m.deploy.ok === false ? 'failed' : 'ok'}`;
          dep.textContent = m.deploy.ok === false
            ? `🚀 Deploy failed: ${m.deploy.error || 'unknown error'}`
            : `🚀 Auto-deployed${m.deploy.serviceId ? ` · ${m.deploy.serviceId}` : ''}${m.deploy.status ? ` · ${m.deploy.status}` : ''}`;
          card.appendChild(dep);
        }
        els.messages.appendChild(card);
      } else if (m.role === 'assistant') {
        if (m.content && m.content.trim()) {
          const row = document.createElement('div');
          row.className = 'row assistant';
          const avatar = document.createElement('div');
          avatar.className = 'avatar';
          avatar.textContent = '⚡';
          const bubble = document.createElement('div');
          bubble.className = 'bubble';
          bubble.innerHTML = renderMarkdown(m.content);
          row.append(avatar, bubble);
          els.messages.appendChild(row);
        }
        if (Array.isArray(m.tool_calls)) {
          for (const tc of m.tool_calls) {
            els.messages.appendChild(toolCard(tc, results.get(tc.id)));
          }
        }
      }
    }

    if (state.error) {
      const err = document.createElement('div');
      err.className = 'error-bubble';
      err.textContent = `⚠ ${state.error}`;
      els.messages.appendChild(err);
    }

    syncLive();
    scrollToBottom();
  }

  function scrollToBottom() {
    requestAnimationFrame(() => {
      els.messages.scrollTop = els.messages.scrollHeight;
    });
  }

  function renderApproval() {
    const a = state.pendingApproval;
    if (!a) {
      els.approvalDock.classList.add('hidden');
      els.approvalDock.innerHTML = '';
      return;
    }
    els.approvalDock.classList.remove('hidden');
    els.approvalDock.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'approval-card';

    const title = document.createElement('div');
    title.className = 'approval-title';
    title.textContent = `⚠ Approval needed — ${a.name || 'tool'}`;

    const desc = document.createElement('div');
    desc.className = 'approval-desc';
    desc.textContent = a.description || 'The agent wants to run a risky action.';

    const reasons = document.createElement('div');
    reasons.className = 'approval-reasons';
    reasons.textContent = `Why it's flagged: ${(a.reasons || ['risky action']).join(', ')}`;

    card.append(title, desc, reasons);

    if (a.args && a.args.command) {
      const pre = document.createElement('pre');
      pre.className = 'tool-pre';
      pre.textContent = a.args.command;
      card.appendChild(pre);
    }

    const actions = document.createElement('div');
    actions.className = 'approval-actions';
    const approveBtn = document.createElement('button');
    approveBtn.className = 'btn btn-approve';
    approveBtn.textContent = '✓ Approve & run';
    approveBtn.disabled = state.busy;
    approveBtn.addEventListener('click', () => decide(true));

    const approveAllBtn = document.createElement('button');
    approveAllBtn.className = 'btn btn-approve-all';
    approveAllBtn.textContent = '✓✓ Approve All';
    approveAllBtn.title = 'Approve this action and auto-approve the rest of this session';
    approveAllBtn.disabled = state.busy;
    approveAllBtn.addEventListener('click', () => decide(true, true));

    const denyBtn = document.createElement('button');
    denyBtn.className = 'btn btn-deny';
    denyBtn.textContent = '✕ Deny';
    denyBtn.disabled = state.busy;
    denyBtn.addEventListener('click', () => decide(false));

    actions.append(approveBtn, approveAllBtn, denyBtn);
    card.appendChild(actions);
    els.approvalDock.appendChild(card);
  }

  function renderAutoApproveChip() {
    if (!els.autoApproveChip) return;
    els.autoApproveChip.classList.toggle('hidden', !state.autoApprove);
    els.autoApproveChip.textContent = 'Auto-approve ON ✕';
  }

  async function disableAutoApprove() {
    if (!state.sessionId) {
      state.autoApprove = false;
      renderAutoApproveChip();
      return;
    }
    try {
      const data = await api(`/api/sessions/${encodeURIComponent(state.sessionId)}/auto-approve`, {
        method: 'POST',
        body: JSON.stringify({ enabled: false }),
      });
      state.autoApprove = Boolean(data.autoApprove);
      renderAutoApproveChip();
    } catch (err) {
      showError(err.message);
    }
  }

  function updateComposerState() {
    const blocked = state.busy || Boolean(state.pendingApproval);
    els.input.disabled = blocked;
    els.sendBtn.disabled = blocked;
    if (state.pendingApproval) {
      els.input.placeholder = 'Approve or deny the pending action first…';
    } else {
      els.input.placeholder = 'Message Max AI…  (Enter to send, Shift+Enter for new line)';
    }
  }

  function refresh() {
    renderMessages();
    renderApproval();
    updateComposerState();
    renderAutoApproveChip();
    if (state.section === 'chat') els.chatTitle.textContent = currentTitle();
  }

  function currentTitle() {
    const s = state.sessions.find((x) => x.id === state.sessionId);
    if (s?.title) return s.title;
    const firstUser = state.messages.find((m) => m.role === 'user');
    return firstUser ? truncate(firstUser.content, 48) : 'New chat';
  }

  function showError(message) {
    state.error = message;
    state.busy = false;
    els.statusDot.className = 'status-dot err';
    refresh();
    if (state.section !== 'chat') {
      // Still surface errors in chat view next time it is opened.
      els.banner.textContent = `⚠ ${message}`;
      els.banner.classList.remove('hidden');
    }
  }

  /* ---------------- actions ---------------- */
  function newChat() {
    state.sessionId = null;
    state.messages = [];
    state.pendingApproval = null;
    state.autoApprove = false;
    state.error = null;
    state.busy = false;
    state.live = null;
    refresh();
    renderSessions();
    els.input.focus();
  }

  async function openSession(id) {
    try {
      const data = await api(`/api/sessions/${encodeURIComponent(id)}`);
      const s = data.session;
      state.sessionId = s.id;
      state.messages = s.messages || [];
      state.autoApprove = Boolean(s.autoApprove);
      state.pendingApproval = s.pending
        ? {
            id: s.pending.id,
            name: s.pending.name,
            args: s.pending.args,
            description: s.pending.description,
            reasons: s.pending.reasons,
          }
        : null;
      state.error = null;
      state.busy = false;
      state.live = null;
      renderSessions();
      refresh();
      els.statusDot.className = 'status-dot ok';
    } catch (err) {
      showError(err.message);
    }
  }

  function applyResult(data) {
    if (data.sessionId) state.sessionId = data.sessionId;
    if (Array.isArray(data.messages)) state.messages = data.messages;
    if (typeof data.autoApprove === 'boolean') state.autoApprove = data.autoApprove;
    state.pendingApproval = data.approval || null;
    state.error = null;
    state.busy = false;
    if (data.title) {
      const s = state.sessions.find((x) => x.id === state.sessionId);
      if (s) s.title = data.title;
    }
    loadFiles();
  }

  async function sendMessage(text) {
    const message = String(text || '').trim();
    if (!message || state.busy || state.pendingApproval) return;
    if (state.section !== 'chat') switchSection('chat', { silent: true });
    state.error = null;
    state.busy = true;
    state.live = { status: 'Soch raha hoon...', tools: [] };
    state.messages.push({ role: 'user', content: message });
    els.input.value = '';
    autoGrow();
    refresh();
    setSrStatus('Soch raha hoon...');
    els.statusDot.className = 'status-dot busy';
    try {
      const data = await streamChat(
        '/api/chat',
        { sessionId: state.sessionId, message },
        handleStreamEvent
      );
      state.live = null;
      applyResult(data);
      els.statusDot.className = 'status-dot ok';
      await loadSessions();
      refresh();
      els.input.focus();
    } catch (err) {
      state.busy = false;
      state.live = null;
      state.error = err.message;
      els.statusDot.className = 'status-dot err';
      refresh();
    }
  }

  async function reloadSessionAfterError(fallbackApproval = null) {
    try {
      if (!state.sessionId) return;
      const data = await api(`/api/sessions/${encodeURIComponent(state.sessionId)}`);
      const s = data.session;
      state.messages = s.messages || [];
      state.pendingApproval = s.pending
        ? {
            id: s.pending.id,
            toolCallId: s.pending.toolCallId,
            name: s.pending.name,
            args: s.pending.args,
            description: s.pending.description,
            reasons: s.pending.reasons,
          }
        : null;
    } catch {
      if (fallbackApproval && !state.pendingApproval) state.pendingApproval = fallbackApproval;
    }
  }

  async function decide(approved, approveAll = false) {
    const a = state.pendingApproval;
    if (!a || state.busy) return;
    state.busy = true;
    state.error = null;
    if (approved && approveAll) state.autoApprove = true;
    state.pendingApproval = null;
    state.live = {
      status: approved
        ? approveAll
          ? 'Approve All — is session me auto-approve ON hai...'
          : 'Approval de diya — tool chala raha hoon...'
        : 'Action deny kar diya...',
      tools: [],
    };
    renderApproval();
    updateComposerState();
    renderMessages();
    setSrStatus(state.live.status);
    els.statusDot.className = 'status-dot busy';
    try {
      const data = await streamChat(
        '/api/approve',
        { sessionId: state.sessionId, approvalId: a.id, approved, approveAll: Boolean(approved && approveAll) },
        handleStreamEvent
      );
      state.live = null;
      applyResult(data);
      els.statusDot.className = 'status-dot ok';
      await loadSessions();
      refresh();
      els.input.focus();
    } catch (err) {
      state.busy = false;
      state.live = null;
      state.error = err.message;
      await reloadSessionAfterError(a);
      els.statusDot.className = 'status-dot err';
      refresh();
    }
  }

  /* ---------------- boot ---------------- */
  function autoGrow() {
    els.input.style.height = 'auto';
    els.input.style.height = `${Math.min(els.input.scrollHeight, 180)}px`;
  }

  function bindChips() {
    els.messages.querySelectorAll('.chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const prompt = chip.getAttribute('data-prompt');
        if (prompt) sendMessage(prompt);
      });
    });
  }

  async function loadHealth() {
    try {
      const res = await fetch('/health');
      const data = await res.json();
      if (data.authEnabled && els.logoutBtn) els.logoutBtn.classList.remove('hidden');
      if (data.provider) {
        els.providerBadge.innerHTML = `<b>${escapeHtml(data.provider)}</b> / ${escapeHtml(data.model || '')}`;
        els.statusDot.className = 'status-dot ok';
        els.banner.classList.add('hidden');
      } else {
        els.providerBadge.textContent = 'provider not configured';
        els.statusDot.className = 'status-dot err';
        els.banner.textContent = `⚠ ${data.providerError || 'No AI provider configured'} — .env me GEMINI_API_KEY ya GROK_API_KEY daalo aur server restart karo.`;
        els.banner.classList.remove('hidden');
      }
      if (state.section === 'chat') {
        if (data.autoApprove) els.chatSub.textContent = 'auto-approve ON · approval guard OFF';
        else if (!state.settings?.agentName) els.chatSub.textContent = SECTION_META.chat.sub;
      }
    } catch {
      els.providerBadge.textContent = 'server offline';
      els.statusDot.className = 'status-dot err';
    }
  }

  /* ---------------- event wiring ---------------- */
  document.querySelectorAll('.nav-item, .bottom-nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchSection(btn.dataset.section));
  });
  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => switchSection(btn.dataset.goto));
  });

  els.composer.addEventListener('submit', (ev) => {
    ev.preventDefault();
    sendMessage(els.input.value);
  });

  els.input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      sendMessage(els.input.value);
    }
  });
  els.input.addEventListener('input', autoGrow);

  els.newChatBtn.addEventListener('click', () => {
    newChat();
    closeSidebar();
  });
  if (els.autoApproveChip) {
    els.autoApproveChip.addEventListener('click', disableAutoApprove);
  }
  els.menuBtn.addEventListener('click', openSidebar);
  els.overlay.addEventListener('click', closeSidebar);
  if (els.logoutBtn) {
    els.logoutBtn.addEventListener('click', async () => {
      try {
        await fetch('/api/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
      } catch {
        /* ignore */
      }
      window.location.href = '/login';
    });
  }

  els.tokenInput.value = state.token;
  els.tokenSave.addEventListener('click', () => {
    state.token = els.tokenInput.value.trim();
    localStorage.setItem('uranium_token', state.token);
    els.tokenSave.textContent = 'Saved';
    setTimeout(() => (els.tokenSave.textContent = 'Save'), 1200);
    loadSessions();
  });

  if (els.filesRefresh) els.filesRefresh.addEventListener('click', loadFiles);
  if (els.sitesRefresh) els.sitesRefresh.addEventListener('click', loadSites);
  if (els.fileSearch) {
    els.fileSearch.addEventListener('input', () => {
      state.fileFilter = els.fileSearch.value;
      renderFiles();
    });
  }
  if (els.subagentsRefresh) els.subagentsRefresh.addEventListener('click', loadSubagents);
  if (els.skillsRefresh) els.skillsRefresh.addEventListener('click', loadSkills);
  if (els.memoryRefresh) els.memoryRefresh.addEventListener('click', loadMemory);
  if (els.memoryNewBtn) els.memoryNewBtn.addEventListener('click', newMemoryPage);
  if (els.memorySave) els.memorySave.addEventListener('click', saveMemoryPage);
  if (els.memoryDelete) els.memoryDelete.addEventListener('click', deleteMemoryPage);
  if (els.memoryPreviewToggle) {
    els.memoryPreviewToggle.addEventListener('click', () => {
      state.memoryShowPreview = !state.memoryShowPreview;
      els.memoryPreviewToggle.textContent = state.memoryShowPreview ? '✏️ Edit' : '👁 Preview';
      updateMemoryPreview();
    });
  }
  if (els.memoryContent) els.memoryContent.addEventListener('input', updateMemoryPreview);

  if (els.automationForm) {
    els.automationForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const payload = {
        name: els.autoName.value.trim(),
        schedule: els.autoSchedule.value.trim(),
        prompt: els.autoPrompt.value.trim(),
      };
      if (!payload.name || !payload.schedule || !payload.prompt) return;
      try {
        await api('/api/automations', { method: 'POST', body: JSON.stringify(payload) });
        els.automationForm.reset();
        await loadAutomations();
      } catch (err) {
        showError(err.message);
      }
    });
  }

  if (els.subagentForm) {
    els.subagentForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const payload = {
        name: els.subName.value.trim(),
        description: els.subDescription.value.trim(),
        systemPrompt: els.subPrompt.value.trim(),
        allowedTools: els.subTools.value.split(',').map((t) => t.trim()).filter(Boolean),
        deploy: Boolean(els.subDeploy && els.subDeploy.checked),
      };
      if (!payload.name || !payload.systemPrompt) return;
      try {
        await api('/api/subagents', { method: 'POST', body: JSON.stringify(payload) });
        els.subagentForm.reset();
        await loadSubagents();
      } catch (err) {
        showError(err.message);
      }
    });
  }

  if (els.settingsForm) {
    els.settingsForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      saveSettings();
    });
  }

  document.querySelectorAll('.web-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const prompt = chip.getAttribute('data-prompt');
      if (prompt) {
        switchSection('chat', { silent: true });
        sendMessage(prompt);
      }
    });
  });


  if (els.gamesRefresh) els.gamesRefresh.addEventListener('click', loadGames);
  if (els.gameTemplates) {
    els.gameTemplates.querySelectorAll('.game-template').forEach((btn) => {
      btn.addEventListener('click', () => sendMessage(btn.dataset.prompt || 'Build a complete playable 3D game with create_3d_game.'));
    });
  }
  document.querySelectorAll('[data-game-prompt]').forEach((btn) => {
    btn.addEventListener('click', () => sendMessage(btn.getAttribute('data-game-prompt')));
  });
  if (els.gameAssetForm) {
    els.gameAssetForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      loadGameAssets(els.gameAssetSearch ? els.gameAssetSearch.value : '', els.gameAssetCategory ? els.gameAssetCategory.value : '');
    });
  }
  if (els.gameAssetCategory) {
    els.gameAssetCategory.addEventListener('change', () => {
      loadGameAssets(els.gameAssetSearch ? els.gameAssetSearch.value : '', els.gameAssetCategory.value);
    });
  }
  if (els.gameAssetLoadAll) {
    els.gameAssetLoadAll.addEventListener('click', () => loadGameAssets('', '', { all: true }));
  }
  if (els.gameAssetSelectAll) {
    els.gameAssetSelectAll.addEventListener('click', async () => {
      const allSelected = state.gameAssets.length > 0 && state.gameAssets.every((a) => state.selectedAssets.has(a.id));
      if (allSelected) {
        state.selectedAssets.clear();
        updateAssetSelectionUi();
        return;
      }
      if (!state.gameAssetsAllLoaded) await loadGameAssets('', '', { all: true });
      for (const asset of state.gameAssets) state.selectedAssets.add(asset.id);
      updateAssetSelectionUi();
    });
  }
  if (els.gameAssetClearSel) {
    els.gameAssetClearSel.addEventListener('click', () => {
      state.selectedAssets.clear();
      updateAssetSelectionUi();
    });
  }
  if (els.gameAssetUseSelected) {
    els.gameAssetUseSelected.addEventListener('click', () => {
      const prompt = selectedAssetPrompt();
      if (prompt) sendMessage(prompt);
    });
  }
  if (els.previewClose) els.previewClose.addEventListener('click', closePreview);
  if (els.previewModal) {
    els.previewModal.addEventListener('click', (ev) => {
      if (ev.target === els.previewModal) closePreview();
    });
  }
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && !els.previewModal.classList.contains('hidden')) closePreview();
  });

  bindChips();
  loadHealth();
  loadSessions();
  loadFiles();
  loadSites();
  loadAutomations();
  loadSettings();
  connectSubagentEvents();
  setInterval(() => {
    if (state.section === 'subagents') loadSubagentJobs();
  }, 4000);
  refresh();
  els.input.focus();
})();

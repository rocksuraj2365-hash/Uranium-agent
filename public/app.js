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
    providerBadge: $('providerBadge'),
    tokenInput: $('tokenInput'),
    tokenSave: $('tokenSave'),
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
    filesBtn: $('filesBtn'),
    autoBtn: $('autoBtn'),
    autoApproveChip: $('autoApproveChip'),
    webBtn: $('webBtn'),
    webPanel: $('webPanel'),
    webClose: $('webClose'),
    panelBackdrop: $('panelBackdrop'),
    filesPanel: $('filesPanel'),
    filesClose: $('filesClose'),
    filesRefresh: $('filesRefresh'),
    filesList: $('filesList'),
    automationsPanel: $('automationsPanel'),
    autoClose: $('autoClose'),
    automationForm: $('automationForm'),
    autoName: $('autoName'),
    autoSchedule: $('autoSchedule'),
    autoPrompt: $('autoPrompt'),
    automationsList: $('automationsList'),
  };

  const welcomeNode = $('welcome').cloneNode(true);

  const state = {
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
    automations: [],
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
        const h = line.match(/^(#{1,3})\s+(.*)$/);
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

  function fileIcon(name) {
    const ext = String(name || '').toLowerCase().split('.').pop();
    if (ext === 'zip') return '🗜️';
    if (ext === 'pdf') return '📕';
    if (['docx', 'doc', 'md', 'txt'].includes(ext)) return '📄';
    if (['xlsx', 'xls', 'csv'].includes(ext)) return '📊';
    if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return '🖼️';
    if (['mp3', 'wav', 'ogg'].includes(ext)) return '🎵';
    return '📦';
  }

  function extractGeneratedPaths(text) {
    const found = new Set();
    const str = String(text || '');
    for (const match of str.matchAll(/generated\/[A-Za-z0-9._\-]+/g)) {
      found.add(match[0]);
    }
    return [...found];
  }

  function downloadUrl(name) {
    return `/api/files/${encodeURIComponent(name)}`;
  }

  function makeFileCard(name, meta = {}, { showDelete = false } = {}) {
    const cleanName = String(name).replace(/^generated\//, '');
    const card = document.createElement('div');
    card.className = 'file-card';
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
    sub.textContent = bits.join(' · ') || 'generated file';
    info.append(title, sub);
    const link = document.createElement('a');
    link.className = 'btn btn-ghost btn-sm file-download';
    link.href = downloadUrl(cleanName);
    link.setAttribute('download', cleanName);
    link.textContent = '⬇ Download';
    card.append(icon, info, link);
    if (showDelete) {
      const del = document.createElement('button');
      del.className = 'file-delete';
      del.type = 'button';
      del.title = 'Delete file';
      del.textContent = '✕';
      del.addEventListener('click', async () => {
        if (!confirm(`Delete generated/${cleanName}?`)) return;
        try {
          await api(downloadUrl(cleanName), { method: 'DELETE' });
          await loadFiles();
        } catch (err) {
          showError(err.message);
        }
      });
      card.appendChild(del);
    }
    return card;
  }

  function renderFiles() {
    els.filesList.innerHTML = '';
    if (!state.files.length) {
      els.filesList.innerHTML = '<div class="empty-hint">No generated files yet. Ask Max AI to create a document, image or ZIP.</div>';
      return;
    }
    for (const f of state.files) {
      els.filesList.appendChild(makeFileCard(f.name, f, { showDelete: true }));
    }
  }

  async function loadFiles() {
    try {
      const data = await api('/api/files');
      state.files = data.files || [];
      renderFiles();
    } catch (err) {
      if (els.filesList) {
        els.filesList.innerHTML = `<div class="empty-hint">${escapeHtml(err.message)}</div>`;
      }
    }
  }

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

  function closePanels() {
    els.filesPanel.classList.add('hidden');
    els.automationsPanel.classList.add('hidden');
    if (els.webPanel) els.webPanel.classList.add('hidden');
    els.panelBackdrop.classList.add('hidden');
  }

  function openPanel(which) {
    closePanels();
    if (which === 'files') {
      els.filesPanel.classList.remove('hidden');
      loadFiles();
    } else if (which === 'web') {
      if (els.webPanel) els.webPanel.classList.remove('hidden');
    } else {
      els.automationsPanel.classList.remove('hidden');
      loadAutomations();
    }
    els.panelBackdrop.classList.remove('hidden');
  }

  /* ---------------- sidebar ---------------- */
  function openSidebar() {
    els.sidebar.classList.add('open');
    els.overlay.classList.remove('hidden');
  }
  function closeSidebar() {
    els.sidebar.classList.remove('open');
    els.overlay.classList.add('hidden');
  }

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
      const cards = document.createElement('div');
      cards.className = 'file-cards';
      for (const p of generated) {
        const name = p.replace(/^generated\//, '');
        const meta = state.files.find((f) => f.name === name) || {};
        cards.appendChild(makeFileCard(name, meta));
      }
      wrap.append(details, cards);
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

    // map tool_call_id -> tool result message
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
    els.chatTitle.textContent = currentTitle();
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
    // Hide the approval card immediately so it never stays stuck after Approve/Deny.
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
      els.chatSub.textContent = data.autoApprove
        ? 'AUTO_APPROVE=1 · approval guard OFF'
        : 'tools · memory · subagents · approval guard ON';
    } catch {
      els.providerBadge.textContent = 'server offline';
      els.statusDot.className = 'status-dot err';
    }
  }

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

  if (els.filesBtn) els.filesBtn.addEventListener('click', () => openPanel('files'));
  if (els.autoBtn) els.autoBtn.addEventListener('click', () => openPanel('automations'));
  if (els.webBtn) els.webBtn.addEventListener('click', () => openPanel('web'));
  if (els.filesClose) els.filesClose.addEventListener('click', closePanels);
  if (els.autoClose) els.autoClose.addEventListener('click', closePanels);
  if (els.webClose) els.webClose.addEventListener('click', closePanels);
  document.querySelectorAll('.web-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      closePanels();
      const prompt = chip.getAttribute('data-prompt');
      if (prompt) sendMessage(prompt);
    });
  });
  if (els.panelBackdrop) els.panelBackdrop.addEventListener('click', closePanels);
  if (els.filesRefresh) els.filesRefresh.addEventListener('click', loadFiles);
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

  bindChips();
  loadHealth();
  loadSessions();
  loadFiles();
  loadAutomations();
  refresh();
  els.input.focus();
})();

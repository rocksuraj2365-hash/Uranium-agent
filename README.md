# ⚡ Max AI

**Apna khud ka personal AI agent — apni Gemini ya xAI Grok API key ke saath.**
Chat UI + CLI, tool-calling loop, memory wiki, skills, documents, images, speech, GitHub tools, subagents aur risky actions ke liye approval guard — sab kuch ek chhote self-hosted Node.js app me. Zero runtime dependencies (sirf Node.js built-ins).

> Inspired by CREAO's Reo. Built for people who want their own agent harness on their own machine with their own API key.
> Repo name aur env var names compatibility ke liye waise hi rakhe gaye hain.

---

## ✨ Features

- **Do providers, ek interface** — Gemini (`generativelanguage.googleapis.com/v1beta/openai`) aur xAI Grok (`api.x.ai/v1`), dono OpenAI-compatible chat completions + tool calling use karte hain.
- **Max AI system prompt** — calm/professional identity, user ki language me reply (Hinglish included), concise answer-first style, memory-first workflow, todo plans, safety rules (no secrets, no credential harvesting, no offensive security against third parties, no platform abuse, confirm risky actions) plus authorized security testing locked to `SECURITY_ALLOWED_TARGETS`.
- **67 built-in tools** — bash, file tools, ZIP delivery, robust web search/news/images/fetch, generic HTTP, memory wiki, todos, images, TTS, documents (PDF/DOCX/XLSX/MD), PDF text extraction, skills, GitHub, async background subagents + named profiles, Render deploy (`deploy_service`, `deploy_site`), automations/scheduling, built-in static/SPA website hosting (`host_site`, `list_sites`, `delete_site`), **3D Game Studio** (`create_3d_game`, `search_game_assets`, `download_game_asset`, `list_3d_games`, `generate_game_asset`), and 8 scope-locked authorized security tools.
- **Built-in hosting** — Max AI kisi bhi website/app ko bana kar turant publicly host kar sakta hai. Sites `sites/<slug>/` me store hote hain (metadata `data/sites.json`), public URL `https://<host>/sites/<slug>/`, SPA fallback, ZIP download, secret-file blocking, 25MB limit, optional GitHub sync. Dashboard me **Sites** section se Open/Preview/Copy/Delete.
- **3D Game Studio (v2, 300 assets)** — `create_3d_game` ek complete, polished playable Three.js game scaffold karta hai: genres **`battle-royale`** (hilly terrain, loot crates, bots, shrinking storm, minimap, weapon viewmodel, tracers) aur **`survival`** (day/night, gathering, crafting/building, hunger, campfire, night zombies, 3-night win) ke saath `runner`, `platformer`, `fps`, `arena`, `maze`, `tower-defense`, `sandbox`. Har game me keyboard + mouse + touch controls, HUD/score, restart, win/lose ya endless loop, lighting/shadows, fog/sky dome, ACES tone mapping, particles, procedural textures, locally vendored Three.js aur **116 offline procedural runtime assets** (`public/game-assets/runtime-assets.js`, site me `assets/runtime-assets.js`) hote hain — no CDN.
- **Game Asset Library (300 entries)** — `src/game-assets.js` me 164 Poly Haven CC0 models/textures + 116 procedural Three.js builders + 10 UI sprites + 10 sound cues. `search_game_assets` / `get_game_asset` / `bundle_game_assets` / `download_game_asset` catalog + Max AI proxy use karte hain. Endpoints: `GET /api/game-assets?q=&type=&category=&limit=` (count = 300, categories), `GET /api/game-assets/thumb/:id` (Poly Haven thumbnail proxy + disk cache `data/asset-cache/thumbs/`, short timeout, local SVG fallback), `GET /api/game-assets/file/:id` (proxy + disk cache `data/asset-cache/files/`, `?url=` public HTTPS only). Dashboard me **3D Game** section: interactive Three.js hero, 8 templates (Battle Royale + Survival included), My 3D Games with genre, aur searchable/filterable asset library with proxy thumbnails. Standalone asset gallery + live Three.js preview: `/game-assets/` (`public/game-assets/index.html`). Playbook: `skills/3d-game-design/SKILL.md`.
- **Full dashboard UI** — sidebar/top nav sections: **Chat, Files, Sites, 3D Game, Web, Automations, Memory, Skills, Subagents, Settings** (mobile par collapsible drawer + bottom nav). Files section me grid cards, search, preview/download/delete aur rich preview modal: images (`<img>`), PDF (`<iframe>`), video/audio with Range, HTML/websites sandboxed iframe, markdown renderer, code/text, ZIP entry list (via `/api/files/<name>/meta`). Chat ke generated file cards bhi same preview modal kholte hain.
- **Runtime settings** — `GET/PATCH /api/settings` safe non-secret settings `data/settings.json` me persist karta hai (`autoApprove`, `securityAllowedTargets`, `webSearchProvider`, `modelOverride`, `agentName`). Secret API keys kabhi expose ya accept nahi hote; settings request time par config/tools/provider me apply hote hain (restart ki zaroorat nahi).
- **Memory wiki UI + API** — `GET/POST /api/memory`, `GET/PUT/DELETE /api/memory/<name>` (safe `.md` names, path traversal blocked). Dashboard me pages list, markdown editor, live preview, create/delete.
- **Skills browser** — `GET /api/skills` (frontmatter name/description), `GET /api/skills/<name>` — cards click karke `SKILL.md` markdown view karo.
- **Async subagents + auto-deploy** — `spawn_subagents` background jobs start karta hai aur turant queued child ids return karta hai; parent turn block nahi hota. Completion par result automatically parent chat session me `subagent` card ke roop me append hota hai (persisted + SSE `subagent_message` event), aur brief me `deployOnComplete:true` ya profile me deploy enabled ho to `deploy_service` se Render deploy auto-trigger hota hai. Tools: `spawn_subagents`, `message_agent`, `read_subagent`, `steer_subagent`, `stop_subagent`, `list_subagents`, `deploy_service`, `deploy_site`. Jobs `data/subagent-jobs.json` me persist hote hain.
- **Subagent jobs API + UI** — `GET /api/subagents/jobs`, `GET /api/subagents/jobs/:id`, `POST /api/subagents/jobs`, `POST /api/subagents/jobs/:id/stop`, `POST /api/subagents/jobs/:id/message`, `GET /api/subagents/events` (SSE). Subagents section me active/completed jobs, status badges, progress, result preview, Stop/Message actions aur profiles CRUD (`GET/POST /api/subagents`, `DELETE /api/subagents/<name>`, `data/agents.json`). Chat me subagent completion distinct card ke roop me dikhta hai.
- **File preview API** — `GET /api/preview/<path>` workspace ke andar safe files inline serve karta hai correct `Content-Type` + `Content-Disposition: inline` ke saath, video/audio ke liye HTTP Range (206) support, aur `.env`/settings/sessions/dotfiles blocked.
- **File delivery + ZIP** — `create_zip` selected files/folders (ya poora workspace) ko zero-dependency ZIP me `generated/<name>.zip` par save karta hai. Generated files UI me downloadable cards aur Files panel se download/delete ho sakte hain (`GET /api/files`, `GET /api/files/<name>`, `DELETE /api/files/<name>`).
- **Automations / scheduling** — persistent scheduled prompts (`data/automations.json`), cron 5-field ya `every N minutes`. In-process scheduler (server ke saath, every 30s) due automations ko `agent.run` se chalata hai aur JSONL log `data/automation-runs.log` me likhta hai. Tools + HTTP API + UI Automations panel.
- **Memory wiki** — `memory/profile.md`, `memory/preferences.md`, `memory/topics/<name>.md` + legacy `memory/*.md`.
- **Skills** — `./skills/<name>/SKILL.md` playbooks (`list_skills`, `load_skill`); 3 example skills shipped: `pdf-report`, `code-review`, `research-brief`.
- **Approval guard** — risky bash commands, GitHub writes aur non-GET `http_request` pause hokar user se permission maangte hain. Approval card me **Approve All** button hai jo pending action approve karta hai aur us session ke baaki risky tools ke liye auto-approve ON kar deta hai (UI chip se off kar sakte ho; naya session default OFF). `AUTO_APPROVE=1` globally bypass karta hai (not recommended). Har tool call SSE par `tool_start` / `tool_end` events deta hai.
- **Workspace sandbox** — har file tool sirf `WORKSPACE_ROOT` ke andar kaam karta hai. `../`, absolute paths aur symlink escapes block hote hain. Network tools localhost/private IPs block karte hain (SSRF guard).
- **Subagents (sync + async)** — `spawn_subagent` synchronous child answers ke liye (up to 4 parallel, optional tool allowlist/profile) backwards compatible hai. `spawn_subagents` background jobs queued karke parent ko turant reply/continue karne deta hai; `message_agent` follow-up/steer bhejta hai, `read_subagent` status/result deta hai, `steer_subagent` running job me guidance inject karta hai, `stop_subagent` cancel karta hai, `list_subagents` jobs/profiles dikhata hai. Profiles `data/agents.json` me (`create_subagent_profile`, `list_subagent_profiles`, `run_subagent_profile`) with optional `deploy` flag. Child risky tools approval policy follow karte hain (autoApprove OFF par denied) aur nested subagents nahi bana sakte.
- **Sessions** — `./data/sessions/<id>.json` me persist hote hain, pending approval, todo list aur per-session `autoApprove` flag bhi — server restart ke baad bhi resume hota hai.
- **Web UI** — dark, responsive, mobile-friendly chat page: session list, tool-call cards, approval buttons, aur live animated progress SSE ke through.
- **CLI** — one-shot `node cli.js "prompt"` ya interactive mode.
- **Tests** — `npm test` (mock provider, koi API key nahi chahiye).

---

## 🚀 Quick Start

**Requirement:** Node.js **>= 20** (Node 20/22/24 sab chalega). Zero runtime dependencies hain, lekin `npm install` safe hai.

```bash
git clone https://github.com/rocksuraj2365-hash/Uranium-agent.git
cd Uranium-agent

cp .env.example .env
# .env kholo aur ek key daalo:
#   GEMINI_API_KEY=...      (https://aistudio.google.com/apikey se free milti hai)
#   ya GROK_API_KEY=...     (https://console.x.ai se)
```

```bash
# CLI (one-shot)
node cli.js "Mera naam Rocks hai, yaad rakho"

# CLI (interactive)
node cli.js

# Web UI
node server.js
# browser me kholo: http://localhost:3000
```

### Gemini example

```env
AI_PROVIDER=gemini
GEMINI_API_KEY=AIza...your-key
GEMINI_MODEL=gemini-3.5-flash-lite
IMAGE_MODEL=gemini-2.5-flash-image
TTS_MODEL=gemini-2.5-flash-preview-tts
# Agar koi model unavailable/quota-limited ho to tool apne aap fallback model try karta hai.
```

### Grok (xAI) example

```env
AI_PROVIDER=grok
GROK_API_KEY=xai-...your-key
GROK_MODEL=grok-4
```

`AI_PROVIDER` khali chhod do to app auto-select karega: agar `GEMINI_API_KEY` hai to Gemini, warna `GROK_API_KEY` hai to Grok. Dono ho to Gemini jeetega (explicit set karna better hai).

> ⚠️ `.env` kabhi commit mat karo — `.gitignore` me already ignored hai. App logs me keys kabhi print nahi hoti, aur bash tool child process se `*_API_KEY`, `*_TOKEN`, `*_SECRET` env vars hata deta hai.

---

## 🧰 Tools

| Tool | Kya karta hai | Approval? |
|---|---|---|
| `bash` | Shell command workspace ke andar; timeout (default 30s, max 120s) + output cap | ✅ risky commands par |
| `read_file` | File padho line numbers ke saath (offset/limit) | ❌ |
| `write_file` | Nayi file banao ya overwrite karo (parent dirs auto) | ❌ |
| `edit_file` | Exact `old_text` → `new_text` replace (unique match ya `replace_all`) | ❌ |
| `delete_file` | Workspace me ek file delete karo (directories nahi) | ✅ |
| `list_dir` | Directory listing with sizes | ❌ |
| `grep` | Regex content search (glob filter, ignore_case, max_results) | ❌ |
| `find` | Glob se files dhoondo (`**/*.js` etc.) | ❌ |
| `create_zip` | Selected files/folders (ya whole workspace) ko `generated/<name>.zip` me zip karo; path, size, file count return | ❌ |
| `list_generated_files` | `generated/` ki files size + mtime ke saath list karo | ❌ |
| `web_search` | Robust fallback: DuckDuckGo → Bing → Wikipedia (free, no key needed) → Brave/Tavily if keys set; options `site`, `region`, `max_results` | ❌ |
| `web_news_search` | Recent news via Bing News RSS / Google News RSS + web-search fallback | ❌ |
| `web_image_search` | Free images via Wikimedia Commons / Openverse (image URL + source page) | ❌ |
| `web_fetch` | Public page → clean markdown-ish text; safe redirects, charset handling, size cap, timeout, PDF text extraction | ❌ |
| `http_request` | Direct HTTP GET/POST/PUT/PATCH/DELETE; SSRF guard + redirect validation | ✅ non-GET par |
| `remember` | Legacy: fact ko `./memory/facts.md` (ya custom file) me save karo | ❌ |
| `recall` | Legacy memory files me keywords se search karo | ❌ |
| `remember_fact` | Memory wiki me `memory/topics/<topic>.md` par dated note save karo | ❌ |
| `recall_facts` | Poori memory wiki (profile/preferences/topics/notes) me search | ❌ |
| `update_profile` | `memory/profile.md`, `memory/preferences.md` ya topic page update/replace | ❌ |
| `read_memory_index` | Memory wiki ka index (files, note counts, last update) | ❌ |
| `todo_write` | Session plan checklist save/replace karo | ❌ |
| `todo_read` | Current session plan padho | ❌ |
| `generate_image` | Gemini image model se image banao, `generated/` me save | ❌ |
| `text_to_speech` | Gemini TTS se audio (WAV/MP3) banao, `generated/` me save | ❌ |
| `create_document` | Valid PDF / DOCX / XLSX / MD file `generated/` me banao | ❌ |
| `read_pdf` | Workspace PDF se text extract karo | ❌ |
| `extract_text` | PDF ya text/markdown/JSON file se text nikalo | ❌ |
| `create_3d_game` | Complete playable Three.js game (`battle-royale`, `survival`, runner, platformer, fps, arena, maze, tower-defense, sandbox) `sites/<slug>/` me scaffold + publish karo, live URL return | ❌ |
| `search_game_assets` | Poly Haven CC0 models/textures search (timeout + curated fallback) | ❌ |
| `download_game_asset` | CC0 asset ko game site ke `assets/` me safely download karo (public HTTPS only, 20MB limit) | ❌ |
| `get_game_asset` | Ek asset ki full details ya 300-asset catalog summary (count, categories, featured) | ❌ |
| `bundle_game_assets` | Selected assets ko game site me bundle karo (`assets/runtime-assets.js` + `assets/bundle.json`) | ❌ |
| `list_3d_games` | Hosted 3D games (`kind: game`) list karo | ❌ |
| `generate_game_asset` | Gemini image se game texture/sprite banao aur site assets me save karo | ❌ |
| `list_skills` | `./skills` ke available skills list karo | ❌ |
| `load_skill` | Skill ka poora `SKILL.md` load karo | ❌ |
| `github_list_repos` | `GITHUB_TOKEN` ke accessible repos list karo | ❌ |
| `github_read_file` | Repo se file padho ya directory list karo (public repos token ke bina bhi) | ❌ |
| `github_write_file` | Repo me file create/update karo (API commit) | ✅ |
| `github_list_commits` | Repo ke recent commits list karo (public repos token ke bina bhi) | ❌ |
| `spawn_subagent` | 1 ya parallel up to 4 child agents (optional per-child tool allowlist ya `profile` name); result me file outputs | ❌ (child me risky tools denied) |
| `create_subagent_profile` | Named reusable subagent profile `data/agents.json` me save karo | ❌ |
| `list_subagent_profiles` | Saved subagent profiles list karo | ❌ |
| `run_subagent_profile` | Saved profile ko task ke saath chalao | ❌ (child me risky tools denied) |
| `spawn_subagents` | Background me 1–4 subagent jobs start karo (queued ids turant return; completion par parent chat me result) | ❌ (child me nested blocked) |
| `message_agent` | Child job id ya profile ko follow-up/new brief bhejo (running job steer hota hai) | ❌ |
| `read_subagent` | Subagent job ka status + latest result padho | ❌ |
| `steer_subagent` | Running/queued job me guidance inject karo | ❌ |
| `stop_subagent` | Queued/running subagent job cancel karo | ❌ |
| `list_subagents` | Jobs (status/results) aur profiles list karo | ❌ |
| `deploy_service` | Render service deploy trigger karo (`RENDER_API_KEY`/`RENDER_SERVICE_ID`, commitId optional, brief poll + `/health`) | ❌ |
| `deploy_site` | `host_site` alias — website/SPA/game publish ya update karo | ❌ |
| `create_automation` | Scheduled prompt banao (cron 5-field ya `every N minutes`) | ❌ |
| `list_automations` | Saari automations list karo | ❌ |
| `update_automation` | Automation enable/disable ya edit karo | ❌ |
| `delete_automation` | Automation delete karo | ❌ |
| `run_automation_now` | Automation ko turant chalao aur result lo | ❌ |
| `dns_lookup` | Basic DNS recon A/AAAA/MX/TXT/NS (any public host) | ❌ |
| `whois_lookup` | Basic WHOIS (CLI ya RDAP fallback; any public host) | ❌ |
| `tls_info` | Basic TLS cert subject/issuer/validity/SANs + TLS versions (any public host) | ❌ |
| `headers_check` | Basic HTTP response headers + missing security headers (any public host) | ❌ |
| `port_scan` | Basic common-port TCP scan (any public host; max 50 ports, 2s timeout) | ✅ |
| `web_fingerprint` | Basic title/server/tech hints + robots.txt/sitemap.xml (any public host) | ❌ |
| `dir_scan` | **Authorized-only** ~50-path wordlist scan, rate-limited | ✅ |
| `input_probe` | **Authorized-only** non-destructive SQLi/XSS detection (GET/POST, safe payloads) | ✅ |

### 🔐 Scoped security policy

Max AI ek ethical security-testing assistant hai. `SECURITY_ALLOWED_TARGETS` (default `rozhost.in,*.rozhost.in`) **authorized scope** hai jahan full toolkit (active testing included) allowed hai.

- **Authorized scope (`SECURITY_ALLOWED_TARGETS`)**: saare 8 security tools + security CLIs allowed (non-destructive, approval ke saath).
- **Koi bhi doosra public target**: sirf basic recon/port scan allowed — `dns_lookup`, `whois_lookup`, `tls_info`, `headers_check`, `web_fingerprint`, `port_scan`. `dir_scan` aur `input_probe` clear error ke saath refuse hote hain: `Only basic recon/port scan allowed on non-authorized targets; exploitation/active testing requires authorized scope (SECURITY_ALLOWED_TARGETS)`.
- **Private IP / localhost / link-local**: har tool aur bash guard ke liye hamesha blocked (`Out of scope — only authorized targets allowed`).
- **Bash risk guard**: `sqlmap`, `nikto`, `nmap`, `whatweb`, `gobuster`, `ffuf` jaise security CLIs non-authorized target par refuse hote hain (command string se URL/host extract karke check hota hai), aur authorized target par bhi approval maangte hain.
- Har security tool call `data/security-audit.log` me ek JSON line append karta hai (`timestamp`, `tool`, `target`, `summary`).
- `port_scan`, `dir_scan` aur `input_probe` approval maangte hain (jab tak session auto-approve ya `AUTO_APPROVE=1` ON na ho) aur SSE par `tool_start`/`tool_end` events dete hain.
- `input_probe` sirf non-destructive detection payloads bhejta hai (evidence return karta hai, exploitation nahi).
- Docker image me real CLIs installed hain: `nmap`, `sqlmap`, `nikto`, `whatweb`, `gobuster`, `ffuf` (bash se available, approval guard ke saath). Never attack third-party sites; no DoS/brute-force/mass exploitation; always confirm authorization.

Docker build/run (deploy nahi karta):

```bash
docker build -t max-ai .
docker run --rm -p 3000:3000 --env-file .env -e HOST=0.0.0.0 max-ai
```

`render.yaml` optional Render Docker blueprint ke liye included hai.

### 📁 Files, Automations & Subagent profiles

**Files API**
- `GET /api/files` — `generated/` ki files (`name`, `size`, `mtime`, `path`, `url`, `previewUrl`, `type`)
- `GET /api/files/<name>` — file download (`Content-Disposition: attachment`), safe path check (traversal blocked)
- `GET /api/files/<name>/meta` — file metadata + ZIP entry list (best-effort central directory parser)
- `DELETE /api/files/<name>` — generated file delete
- `GET /api/preview/<path>` — workspace file inline preview (images, PDF, HTML, markdown, code/text, video/audio with Range; `.env`, `data/settings.json`, sessions, dotfiles blocked)
- `GET/PATCH /api/settings` — non-secret runtime settings persisted in `data/settings.json`
- `GET/POST /api/memory`, `GET/PUT/DELETE /api/memory/<name>` — memory wiki pages
- `GET /api/skills`, `GET /api/skills/<name>` — skills list + SKILL.md content
- `GET /api/game-assets?q=&type=&category=&limit=` — 300-asset catalog search (Poly Haven CC0 + procedural builders + UI/sounds), `count`/`total` = 300, includes categories
- `GET /api/game-assets/thumb/:id` — proxy + disk-cached Poly Haven thumbnail with short timeout and local SVG fallback (procedural assets always local SVG)
- `GET /api/game-assets/file/:id?url=&kind=` — proxy + disk-cached asset file (public HTTPS only, SSRF guard, size limit); procedural ids return a runtime builder descriptor
- `GET/POST /api/subagents`, `DELETE /api/subagents/<name>` — subagent profiles
- `GET /api/subagents/jobs`, `GET /api/subagents/jobs/:id`, `POST /api/subagents/jobs`, `POST /api/subagents/jobs/:id/stop`, `POST /api/subagents/jobs/:id/message`, `GET /api/subagents/events` — async subagent jobs + SSE completion events
- UI me chat tool results ke neeche downloadable file cards + topbar **Files** panel.

**Automations API**
- `GET /api/automations` — list
- `POST /api/automations` — create `{name, schedule, prompt, enabled?}`
- `PATCH /api/automations/:id` — enable/disable/edit
- `DELETE /api/automations/:id` — delete
- `POST /api/automations/:id/run` — run now
- Store: `data/automations.json`; run log: `data/automation-runs.log`; scheduler server start par ON (30s tick), tests me manually `tick()`.

**Subagent profiles + async jobs**
- Profiles stored in `data/agents.json` as `{name, description, systemPrompt, allowedTools, deploy}`.
- `spawn_subagent` me `profile` (ya `tasks[].profile`) pass karo; profile ka `systemPrompt` + `allowedTools` child par apply hote hain.
- Async jobs stored in `data/subagent-jobs.json` with statuses `queued`, `running`, `completed`, `failed`, `cancelled`. Completion results are appended to the parent session as `role:"subagent"` messages and broadcast over `GET /api/subagents/events`.
- Auto-deploy: pass `deployOnComplete:true` in a brief or set `deploy:true` / allow `deploy_service` on the profile. Requires `RENDER_API_KEY` in Render environment (default service `srv-dcrirqks728c73cri0og`, owner `tea-dbagddnbtjjs73f2p600`). Missing key returns a clear error; keys are never logged or exposed.

### Approval guard kaise kaam karta hai

`bash` command risky hai agar usme delete/write/state-change ho — jaise `rm`, `mv`, `cp`, `chmod`, `sudo`, `git push`, `git reset`, `npm publish`, `curl ... | sh`, `>` / `>>` file redirect, `tee`, `touch`, `mkdir`, `sed -i`, `kill`, `shutdown`, etc. (`2>&1` aur `> /dev/null` harmless maane jaate hain.) `github_write_file` aur `http_request` ke non-GET methods bhi approval maangte hain.

Risky action aane par agent **ruk jaata hai** (kuch execute nahi hota), session me pending approval save hota hai, aur UI/SSE par `approval_required` event jaata hai. Aap approve ya deny karte ho, phir agent wahi se continue karta hai (SSE `approval_resolved` event + `tool_start`/`tool_end`/`done`). Deny karne par agent us action ko retry nahi karta. Pending approval tool chalane se pehle clear + persist hota hai, aur same session par double-approve single-flight guard se block hota hai (409), taaki action repeat na ho. UI approval card click karte hi turant hat jaata hai aur error par session state server se reload hoti hai.

**Approve All (per-session auto-approve):**
- Approval card me **✓✓ Approve All** button hai: `POST /api/approve` with `{sessionId, approvalId, approved:true, approveAll:true}` pending action approve karta hai aur `session.autoApprove = true` set karke persist karta hai, taaki us session ke baaki risky tools bina puche chalein.
- Session flag `GET /api/sessions/:id` me `autoApprove` ke roop me expose hota hai; UI me **Auto-approve ON ✕** chip dikhta hai.
- Off karne ke liye `POST /api/sessions/:id/auto-approve` with `{enabled:false}` (ya UI chip click). Naya session default `autoApprove: false` ke saath banta hai.
- Deny karna ya `approveAll` ke bina approve karna flag ON nahi karta. SSE `approval_resolved` event me `autoApprove` state bhi aati hai.

`AUTO_APPROVE=1` globally sab approvals bypass kar deta hai — sirf trusted local use ke liye.

---

## 🧠 Memory wiki

`memory/` folder me plain markdown:

```
memory/
  profile.md          # user identity, role, timezone, projects
  preferences.md      # language, tone, reply style
  topics/
    projects.md
    goals.md
  facts.md            # legacy remember tool
```

- `remember_fact` → `topics/<topic>.md` (default `general`)
- `update_profile` → `profile.md` / `preferences.md` / `topics/<name>.md` (append ya replace)
- `recall_facts` → sabhi memory files me keyword search
- `read_memory_index` → index overview

Files gitignored hain (except `memory/README.md`) taaki personal data commit na ho.

---

## 🎯 Skills

`./skills/<name>/SKILL.md` me instruction playbooks rakho. Agent task match hone par `list_skills` → `load_skill` call karta hai aur skill follow karta hai.

Shipped examples:
- `skills/pdf-report/SKILL.md` — research/notes se clean PDF report
- `skills/code-review/SKILL.md` — structured code review (bugs, security, tests)
- `skills/research-brief/SKILL.md` — source-backed research brief
- `skills/3d-game-design/SKILL.md` — complete Three.js 3D game design + publishing playbook

Naya skill add karna: `skills/my-skill/SKILL.md` banao (heading + short description + steps). `SKILLS_DIR` se folder override kar sakte ho.

---

## 🔐 Environment variables

| Variable | Purpose |
|---|---|
| `AI_PROVIDER` | `gemini` ya `grok` (khali = auto) |
| `GEMINI_API_KEY` / `GROK_API_KEY` | Provider API keys |
| `GEMINI_MODEL` / `GROK_MODEL` | Chat model names |
| `IMAGE_MODEL` / `IMAGE_MODELS` | Gemini image model (default `gemini-2.5-flash-image`) + optional comma-separated fallback models |
| `TTS_MODEL` / `TTS_MODELS` | Gemini TTS model (default `gemini-2.5-flash-preview-tts`) + optional comma-separated fallback models |
| `GITHUB_TOKEN` | Optional; GitHub tools enable karta hai |
| `WORKSPACE_ROOT` | Sandbox root (default current dir) |
| `GENERATED_DIR` / `MEMORY_DIR` / `SKILLS_DIR` | Optional folder overrides |
| `SITES_DIR` / `SITES_FILE` | Optional hosted sites folder / metadata file (defaults `sites/` and `data/sites.json`) |
| `PUBLIC_URL` | Public base URL for live site links (default request origin, fallback `https://max-ai-z6f6.onrender.com`) |
| `HOSTING_REPO` | Optional GitHub repo (`owner/name`) to sync hosted sites into (needs `GITHUB_TOKEN`) |
| `AUTOMATIONS_ENABLED` | `1` = server ke saath scheduler start (default `1`) |
| `AUTOMATION_INTERVAL_MS` | Scheduler tick interval (default `30000`) |
| `AUTOMATIONS_FILE` / `AGENTS_FILE` / `AUTOMATION_LOG_FILE` | Optional storage overrides |
| `AUTO_APPROVE` | `1` = approvals bypass (not recommended) |
| `MAX_ITERATIONS`, `MAX_TOOL_OUTPUT`, `MAX_CONTEXT_CHARS` | Agent loop limits |
| `ACCESS_TOKEN` / `AGENT_TOKEN` | Web UI/API auth token |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional Google OAuth login |
| `AUTH_DISABLED` | `1` = disable auth (only if you know what you're doing) |
| `WEB_SEARCH_PROVIDER` | `auto` (default), `ddg`, `bing`, `wikipedia`, `brave` ya `tavily` |
| `WEB_SEARCH_REGION` | Optional search/news region hint (e.g. `en-IN`, `en-US`) |
| `BRAVE_API_KEY` / `TAVILY_API_KEY` | Optional search keys (free DDG → Bing → Wikipedia fallback works without keys) |
| `SECURITY_ALLOWED_TARGETS` | Comma-separated authorized domains/wildcards (default `rozhost.in,*.rozhost.in`); runtime override via Settings |
| `AGENT_NAME` | Optional agent display name (default `Max AI`); runtime override via Settings |
| `SETTINGS_FILE` | Optional settings file path (default `data/settings.json`) |
| `PORT`, `HOST` | Server bind settings |

`GITHUB_TOKEN` na ho to `github_list_repos` / `github_write_file` clear error dete hain, lekin public repo reads/commits anonymous kaam karte hain (rate-limited). `generate_image` / `text_to_speech` ke liye `GEMINI_API_KEY` chahiye; Grok-only setup me clear error aata hai. Agar ek Gemini image/TTS model unavailable ya quota-limited ho, tool fallback model names try karta hai.

### 🌐 Web tools

- **Web section** dashboard sidebar me **Web** section ke andar sab web tools, options aur example prompts documented hain.
- `web_search` free chain: DuckDuckGo HTML/Lite (browser headers, POST+GET) → Bing HTML → Wikipedia API; agar `BRAVE_API_KEY` / `TAVILY_API_KEY` set hain to pehle paid provider try hota hai aur fail hone par free chain par fallback hota hai. `WEB_SEARCH_PROVIDER=auto|ddg|bing|wikipedia|brave|tavily` se force kar sakte ho.
- `web_search` options: `site` (site: filter), `region` (e.g. `en-IN`), `max_results` / `count` (1–10).
- `web_news_search`: Bing News RSS → Google News RSS → general web fallback.
- `web_image_search`: Wikimedia Commons API → Openverse API.
- `web_fetch`: manual redirect validation (SSRF guard har hop par), browser User-Agent, charset detection (header/meta), 2MB body cap, timeout, HTML→markdown cleanup, PDF text extraction (`application/pdf` ya `%PDF-` magic).

---

## 🚀 Built-in Website Hosting

Ask Max AI in chat: **"ek portfolio website banao aur host karo"** — woh complete HTML/CSS/JS (ya React/Vite build output) files banata hai, `host_site` call karta hai, aur turant ek live public URL deta hai.

- **Store:** `sites/<slug>/` (slug: 2–48 lowercase letters/numbers/hyphens), metadata `data/sites.json` (`slug`, `title`, `createdAt`, `updatedAt`, `entry`, `size`, `fileCount`). Startup par metadata load hota hai.
- **Public serving (no auth):**
  - `GET /sites/:slug/` — `index.html` default, correct content types, cache headers, `HEAD` supported.
  - `GET /sites/:slug/some/route` — extensionless routes SPA fallback to `index.html`; missing files with extensions return 404.
  - `GET /sites` — simple public index of hosted sites.
  - Directory traversal (`..`, encoded `%2e%2e`, symlinks) blocked.
- **API (dashboard auth applies when `ACCESS_TOKEN` is set):**
  - `GET /api/sites` — list sites with live URLs.
  - `POST /api/sites` — create/update with `{slug?, title, files:[{path, content}]}` (`content` text ya `{base64}` for binary) **or** `{slug?, title, directory}` (workspace folder).
  - `GET /api/sites/:slug` — metadata + file list; `DELETE /api/sites/:slug` — remove site.
  - `GET /api/sites/:slug/zip` — download site as ZIP; `POST /api/sites/:slug/redeploy` — update/redeploy.
  - Validation: path safety, 25MB total limit, max 4000 files, secret files (`.env*`, `*.pem`, `*.key`, credentials, `.git`, `node_modules`) blocked.
- **Agent tools:** `host_site` (files[] or workspace directory, auto-slug from title, returns `{url, slug, files, note}`), `list_sites`, `delete_site`. Hosting tools are safe and don't need approval. Live URL format: `<PUBLIC_URL or request origin>/sites/<slug>/`.
- **Static/SPA only:** HTML/CSS/JS, React/Vite build output (`dist/`) and static assets work. No arbitrary server processes are spawned — dynamic Node/Python servers are intentionally not supported.
- **Persistence note:** Render free tier ka filesystem ephemeral hai — redeploy/restart par local `sites/` aur `data/sites.json` mit sakte hain. Permanent rakhne ke liye `HOSTING_REPO` + `GITHUB_TOKEN` set karo; sites best-effort (non-blocking) GitHub repo me sync hote hain.

---

## 🖥️ Deployment

Render/Vercel par manual deploy ho sakta hai. Docker (`Dockerfile`) ya optional `render.yaml` blueprint use kar sakte ho. Max AI ke paas ab `deploy_service` tool hai: Render API key `RENDER_API_KEY` (Render Environment me set karo) aur `RENDER_SERVICE_ID` (default `srv-dcrirqks728c73cri0og`) ke saath `POST https://api.render.com/v1/services/<id>/deploys` trigger karta hai, briefly deploy status + `/health` verify karta hai, aur key kabhi expose nahi karta. Subagent briefs `deployOnComplete` ke saath ya deploy-enabled profile auto-deploy kar sakte hain. Deploy karne se pehle `.env`/dashboard me keys aur `ACCESS_TOKEN` set karo. Production me auth ke bina app fail-closed rehta hai (jab tak `AUTH_DISABLED=1` explicitly set na ho).

---

## 🧪 Tests

```bash
npm install
npm test
node --check server.js
```

Tests mock provider use karte hain — koi API key nahi chahiye. 154 tests cover async subagent jobs (immediate queued return, completion message into parent session, steer/stop/message, persistence, auto-deploy), deploy_service Render request mocking + missing key, deploy_site alias, subagent jobs/SSE API, memory wiki, todo, skills, GitHub mocked fetch, http_request SSRF guard, document generation, image/TTS fallback, web search provider fallback/news/images/web_fetch PDF+charset+redirects, prompt, branding, ZIP/file delivery + files API, settings GET/PATCH persistence + secret rejection, memory/skills/subagents APIs, preview content-type/Range/traversal blocking, built-in hosting (create/list/serve/delete, SPA fallback, traversal blocking, slug validation, size limit, host_site tools), automation cron/store/scheduler, subagent profiles, aur full SSE approve/deny approval cycles (single-flight, pending clear).

---

## 📁 Project layout

```
server.js              # HTTP server + SSE + auth
cli.js                 # CLI
src/agent.js           # agent loop, approvals, subagents + profiles + file outputs
src/automations.js     # cron matcher, automation store, scheduler
src/subagent-profiles.js # named reusable subagent profiles store
src/subagent-runtime.js # async subagent job manager (queue, steer/stop, persistence, completion callback, auto-deploy)
src/prompt.js          # Max AI system prompt
src/provider.js        # Gemini/Grok OpenAI-compatible client
src/config.js          # env config
src/settings.js        # runtime settings store + validation (data/settings.json)
src/hosting.js         # built-in static/SPA hosting store, serving resolver, ZIP, optional GitHub sync
src/wiki.js            # memory wiki + skills browser helpers
src/sessions.js        # JSON session store
src/tools/             # tool registry + implementations (files.js = ZIP delivery, hosting.js = host_site/list_sites/delete_site, deploy.js = deploy_service/deploy_site, game.js = 3D Game Studio, game-templates.js = game scaffolding, automations.js, subagents.js, security.js)
src/game-assets.js     # 300-entry game asset catalog, SVG thumbnails, proxy + disk-cache helpers
public/game-assets/    # runtime-assets.js = 116 offline procedural Three.js asset builders
templates/game/        # complete Three.js game runtime template (index.html, styles.css, runtime.js)
public/vendor/         # vendored Three.js module (offline, no CDN)
public/game-studio.js  # interactive Three.js Game Studio hero viewport
Dockerfile             # Debian bookworm + Node 20 + pentest CLIs
skills/                # example SKILL.md playbooks
public/                # chat UI + login page
memory/                # memory wiki (gitignored content)
test/                  # node --test suites
```

---

## 📄 License

MIT

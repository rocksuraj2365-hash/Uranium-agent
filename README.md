# ⚡ Uranium Agent

**Apna khud ka personal AI agent — apni Gemini ya xAI Grok API key ke saath.**  
Chat UI + CLI, tool-calling loop, bash, file tools, web search/fetch, memory files, subagents aur risky actions ke liye approval guard — sab kuch ek chhote self-hosted Node.js app me. Zero runtime dependencies (sirf Node.js built-ins).

> Inspired by CREAO's Reo. Built for people who want their own agent harness on their own machine with their own API key.

---

## ✨ Features

- **Do providers, ek interface** — Gemini (`generativelanguage.googleapis.com/v1beta/openai`) aur xAI Grok (`api.x.ai/v1`), dono OpenAI-compatible chat completions + tool calling use karte hain.
- **Streaming + non-streaming** — `STREAM=1` se CLI me live tokens.
- **Timeouts + retries** — 429/5xx/network errors par exponential backoff, clear error messages (401 = key galat, 429 = quota, etc.).
- **13 local tools** — `bash`, `read_file`, `write_file`, `edit_file`, `list_dir`, `grep`, `find`, `web_search`, `web_fetch`, `remember`, `recall`, `spawn_subagent`, `generate_image` (optional).
- **Approval guard** — risky bash commands (delete, write, `git push`, `curl | sh`, etc.) pause aur user se permission maangte hain. `AUTO_APPROVE=1` se bypass (not recommended).
- **Workspace sandbox** — har file tool sirf `WORKSPACE_ROOT` ke andar kaam karta hai. `../`, absolute paths aur symlink escapes block hote hain.
- **Memory files** — `./memory/*.md` me facts save/recall hote hain (plain markdown, khud bhi edit kar sakte ho).
- **Subagents** — `spawn_subagent` ek child agent chalata hai apne prompt ke saath; child ke paas file/web/memory tools hote hain lekin risky bash aur nested subagents nahi.
- **Sessions** — `./data/sessions/<id>.json` me persist hote hain, pending approval bhi — server restart ke baad bhi resume hota hai.
- **Web UI** — dark, responsive, mobile-friendly chat page: session list, tool-call cards, approval buttons, aur **live animated progress** (thinking status, running tool cards with spinner → check/error, collapsible result summary) SSE ke through real time update hota hai.
- **CLI** — one-shot `node cli.js "prompt"` ya interactive mode.
- **Tests** — `npm test` (78 tests, mock provider, koi API key nahi chahiye).

---

## 🚀 Quick Start

**Requirement:** Node.js **>= 20** (Node 20/22/24 sab chalega). Koi `npm install` ki zaroorat nahi kyunki zero dependencies hain, lekin `npm install` safe hai.

```bash
git clone https://github.com/rocksuraj2365-hash/uranium-agent.git
cd uranium-agent

cp .env.example .env
# .env kholo aur ek key daalo:
#   GEMINI_API_KEY=...      (https://aistudio.google.com/apikey se free milti hai)
#   ya GROK_API_KEY=...     (https://console.x.ai se)
```

Bas! Ab ya CLI chalao ya web UI:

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
| `list_dir` | Directory listing with sizes | ❌ |
| `grep` | Regex content search (glob filter, ignore_case, max_results) | ❌ |
| `find` | Glob se files dhoondo (`**/*.js` etc.) | ❌ |
| `web_search` | Tavily key → Brave key → free DuckDuckGo HTML (no paid key needed) | ❌ |
| `web_fetch` | Public page fetch karke readable markdown-ish text (localhost/private IP blocked) | ❌ |
| `remember` | Fact ko `./memory/facts.md` (ya custom file) me save karo | ❌ |
| `recall` | Memory files me keywords se search karo | ❌ |
| `spawn_subagent` | Child agent ko focused task do, uska final answer wapas lo | ❌ (child me risky bash denied) |
| `generate_image` | Optional: xAI Grok image generation (`ENABLE_IMAGE_TOOL=1`), warna skip notice | ❌ |

### Approval guard kaise kaam karta hai

`bash` command risky hai agar usme delete/write/state-change ho — jaise `rm`, `mv`, `cp`, `chmod`, `sudo`, `git push`, `git reset`, `npm publish`, `curl ... | sh`, `>` / `>>` file redirect, `tee`, `touch`, `mkdir`, `sed -i`, `kill`, `shutdown`, etc. (`2>&1` aur `> /dev/null` harmless maane jaate hain.)

Risky command aane par agent **ruk jaata hai** (kuch execute nahi hota) aur approval maangta hai:

- **CLI:** `Run this? [y/N]`
- **Web UI:** approval card with **✓ Approve & run** / **✕ Deny** buttons
- **API:** response me `status: "pending_approval"` + `approval` object; phir `POST /api/approve` with `{ sessionId, approvalId, approved }`

Deny karne par model ko bataya jaata hai "user denied", aur wo aage badh jaata hai. `AUTO_APPROVE=1` sirf local trusted use ke liye hai.

---

## 🖥️ CLI

```bash
node cli.js "prompt"                 # one-shot, nayi session
node cli.js -s <sessionId> "prompt"  # saved session continue karo
node cli.js                          # interactive chat
node cli.js --help
```

Interactive commands: `/new`, `/sessions`, `/session <id>`, `/history`, `/help`, `/exit`.

Streaming on karne ke liye `.env` me `STREAM=1` ya `node cli.js --stream "prompt"`.

---

## 🌐 Web UI + API

```bash
node server.js
# default: http://127.0.0.1:3000
```

Default bind `127.0.0.1` hai (sirf local). Bahar expose karna ho to `HOST=0.0.0.0` + `ACCESS_TOKEN=<random-secret>` set karo. Browser me `/login` par token daalo (30-day HttpOnly signed cookie milta hai) aur header me **Logout** button aa jayega. Scripts/CLI `/api/*` calls me `Authorization: Bearer <ACCESS_TOKEN>` bhej sakte hain (legacy `x-agent-token` bhi chalta hai). `GET /health`, `GET /login`, `POST /api/login`, `POST /api/logout`, `/auth/google*` aur `/styles.css` public hain; baaki sab routes protected hain.

**Google OAuth (optional):** `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` set karo (Google Cloud Console me OAuth Web Client banao aur redirect URI `https://<host>/auth/google/callback` add karo). `/login` par **Sign in with Google** button aa jayega; sirf `ALLOWED_EMAILS` (comma-separated, default `rocksuraj2365@gmail.com`) wale accounts allowed hain. `GOOGLE_REDIRECT_URI` optional hai (default `https://<request host>/auth/google/callback`). Login state CSRF ke liye 10-min HttpOnly cookie me rehta hai; id_token Google tokeninfo se verify hota hai (`aud`, `email_verified`) aur same signed session cookie set hoti hai.

Production me (`NODE_ENV=production` ya Render) `ACCESS_TOKEN` **ya** `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` me se koi bhi configured na ho to app **fail closed** karta hai — har route 503 deta hai. Locally bina auth ke app chalta hai (warning log hoti hai) — public internet par bina auth ke mat kholo, bash tool ke paas shell access hai.

### Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | `{ ok, provider, model, providerError, autoApprove, workspace, uptimeSeconds }` |
| `GET` | `/api/sessions` | Session summaries (newest first) |
| `POST` | `/api/sessions` | Nayi empty session banao |
| `GET` | `/api/sessions/:id` | Full session with messages + pending approval |
| `DELETE` | `/api/sessions/:id` | Session delete karo |
| `POST` | `/api/chat` | `{ sessionId?, message }` → `{ sessionId, status, reply, approval, messages, title }`; `Accept: text/event-stream` ya `stream: true` se SSE events |
| `POST` | `/api/approve` | `{ sessionId, approvalId, approved }` → chat jaisa response; SSE bhi supported |
| `GET` | `/login` | Login page (public) |
| `POST` | `/api/login` | `{ token }` → sets 30-day HttpOnly signed cookie (rate-limited: 10 attempts / IP / 10 min) |
| `POST` | `/api/logout` | Clears auth cookie |
| `GET` | `/auth/google` | Starts Google OAuth consent (state cookie + redirect) |
| `GET` | `/auth/google/callback` | Validates state + code, checks allowlist, sets session cookie |

`status` values: `done`, `pending_approval`, `max_iterations`.

**Live SSE streaming:** `POST /api/chat` (aur `/api/approve`) par header `Accept: text/event-stream` bhejo (ya body me `stream: true`). Server `data: {...}\n\n` JSON events bhejta hai: `status`, `tool_start` (`{ name, args }` — args truncated/redacted), `tool_end` (`{ name, ok, summary }`), `approval_required`, `done` (full JSON response payload) aur `error`. Bina SSE header ke purana JSON response waisa hi milta hai. UI in events ko live activity bubble aur animated tool cards me dikhata hai.

Example:

```bash
curl -s http://localhost:3000/api/chat \
  -H 'Authorization: Bearer <ACCESS_TOKEN>' \
  -H 'Content-Type: application/json' \
  -d '{"message":"List the files in this workspace"}'
```

---

## ⚙️ Configuration (`.env`)

| Variable | Default | Description |
|---|---|---|
| `AI_PROVIDER` | auto | `gemini` ya `grok` |
| `GEMINI_API_KEY` | — | Google AI Studio key |
| `GROK_API_KEY` | — | xAI key |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini model name |
| `GROK_MODEL` | `grok-4` | Grok model name (e.g. `grok-3`) |
| `GEMINI_BASE_URL` / `GROK_BASE_URL` | official URLs | Override only if needed |
| `STREAM` | `0` | `1` = stream assistant text |
| `REQUEST_TIMEOUT_MS` | `90000` | Per-request timeout |
| `MAX_RETRIES` | `2` | Retries on 429/5xx/network errors |
| `WORKSPACE_ROOT` | cwd | Sandbox root for all file/bash tools |
| `MAX_ITERATIONS` | `12` | Max agent loop steps per turn |
| `MAX_TOOL_OUTPUT` | `8000` | Tool result truncation (chars) |
| `MAX_CONTEXT_CHARS` | `120000` | Old turns trim threshold |
| `AUTO_APPROVE` | `0` | `1` = risky bash bina approval (⚠️) |
| `PORT` / `HOST` | `3000` / `127.0.0.1` | Server bind |
| `ACCESS_TOKEN` | empty | Auth token for UI + API. Production needs this OR Google OAuth. Generate with `openssl rand -hex 32`. |
| `AGENT_TOKEN` | empty | Legacy alias for `ACCESS_TOKEN` (still accepted) |
| `GOOGLE_CLIENT_ID` | empty | Google OAuth Web Client ID (enables Google sign-in with secret) |
| `GOOGLE_CLIENT_SECRET` | empty | Google OAuth Web Client secret |
| `GOOGLE_REDIRECT_URI` | `https://<host>/auth/google/callback` | Optional OAuth redirect URI override |
| `ALLOWED_EMAILS` | `rocksuraj2365@gmail.com` | Comma-separated Google email allowlist |
| `BRAVE_API_KEY` / `TAVILY_API_KEY` | empty | Optional better web search |
| `ENABLE_IMAGE_TOOL` | `0` | `1` = Grok image generation tool |

---

## 🧪 Tests

```bash
npm test          # 78 tests, mock provider — koi API key nahi chahiye
npm run check     # node --check on cli.js + server.js
```

Kya cover hota hai:

- **Provider** — auto-select, payload building, headers, SSE stream assembly, retry on 429, no retry on 401, friendly errors, `.env` parsing.
- **Tools** — schema validation, sandbox path checks (including symlink escape), file tools, bash risk classification, timeout/output cap, env secret stripping, memory, HTML→text, DuckDuckGo parsing, web fetch/search.
- **Agent** — text reply, tool loop, approval pause/deny/approve, multiple tool calls + multiple approvals, `AUTO_APPROVE`, subagent (including blocked risky bash), max iterations, malformed args, provider errors, context trimming, `onEvent` progress events + secret-safe tool previews.
- **Sessions** — CRUD, persistence, invalid ids.
- **Server** — `/health`, static UI, chat/sessions/approve endpoints, SSE event sequence (status/tool_start/tool_end/done + approval resume) with auth, non-stream JSON, missing-provider 503.
- **Auth** — no token → 401/redirect, login wrong/right, signed cookie auth, bearer auth, `/health` public, logout, login rate limit (429), production fail-closed 503.
- **Google OAuth** — consent redirect + state cookie, callback CSRF state rejection, code exchange + tokeninfo verification, allowlist accept/reject, email_verified/aud checks, Google-only production mode.

Real API ke saath manual smoke test ke liye `.env` me apni key daalo aur chalao:

```bash
node cli.js "Say hi in Hinglish and list the files here using the bash tool"
```

---

## 📁 Project Structure

```
uranium-agent/
├── cli.js                 # CLI entry (one-shot + interactive)
├── server.js              # HTTP server + JSON API + static UI
├── package.json
├── .env.example
├── .gitignore
├── README.md
├── LICENSE
├── public/
│   ├── index.html         # chat page
│   ├── login.html         # login page
│   ├── styles.css         # dark responsive theme
│   └── app.js             # UI logic (no framework)
├── src/
│   ├── agent.js           # agent loop, approval pause/resume, subagents
│   ├── auth.js            # signed cookie sessions, bearer auth, login rate limit
│   ├── google-oauth.js    # Google OAuth consent, token exchange, id_token verification
│   ├── config.js          # env -> config, provider auto-select
│   ├── env.js             # tiny .env parser
│   ├── prompt.js          # system prompt
│   ├── provider.js        # OpenAI-compatible client (Gemini/Grok), SSE, retries
│   ├── sessions.js        # JSON session store
│   └── tools/
│       ├── index.js       # tool schemas + registry + approval rules
│       ├── bash.js        # shell exec, risk classifier, timeout, output cap
│       ├── fs-tools.js    # read/write/edit/list/grep/find
│       ├── sandbox.js     # workspace path checks + glob
│       ├── web.js         # web_search + web_fetch + HTML->text
│       ├── memory.js      # remember/recall in ./memory/*.md
│       └── image.js       # optional generate_image
├── memory/
│   └── README.md
├── data/                  # sessions/ created at runtime (gitignored)
└── test/
    ├── helpers.js
    ├── provider.test.js
    ├── tools.test.js
    ├── agent.test.js
    ├── sessions.test.js
    ├── auth.test.js
    ├── google-auth.test.js
    └── server.test.js
```

---

## 🔒 Safety Notes

- **Sandbox:** file tools `WORKSPACE_ROOT` ke bahar nahi ja sakte (`..`, absolute path, symlink escape sab rejected). `bash` ka `cwd` bhi sandboxed hai, lekin **shell command khud** workspace ke bahar bhi files touch kar sakti hai agar user approve kar de — isliye approval guard important hai.
- **Approval:** destructive/write commands bina approval ke nahi chalte (jab tak `AUTO_APPROVE=1` na ho).
- **Secrets:** `.env` gitignored; app keys log nahi karta; bash child env se secret-looking variables strip hote hain.
- **Web fetch:** sirf `http/https` public hosts; localhost aur private IP ranges blocked (basic SSRF guard).
- **Output caps:** bash output, tool results, web pages, context — sab limited hain.
- **Auth:** `ACCESS_TOKEN` ya Google OAuth (`GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`) set karo (production me ek mandatory — warna 503 fail closed). Browser `/login` se signed HttpOnly cookie (30 days), API scripts `Authorization: Bearer <ACCESS_TOKEN>`. Login 10 attempts / IP / 10 min tak limited hai. Google login sirf `ALLOWED_EMAILS` wale accounts ke liye hai.
- **Limits:** ye ek single-user personal agent hai, multi-user hardened server nahi. Public deploy par `ACCESS_TOKEN` + HTTPS (Render) use karo, aur `AUTO_APPROVE=1` kabhi public par mat chalao.

---

## 🚧 Not Included (yet)

- Voice / image input, TTS
- Built-in scheduler / cron runs
- MCP (Model Context Protocol) client
- Vector embeddings / semantic memory search (abhi keyword search hai)
- Native Gemini-only features (grounding, file upload) — sirf OpenAI-compatible layer use hoti hai
- Docker image / one-click deploy config
- Per-user accounts in web UI (single-user + shared `ACCESS_TOKEN`)

---

## 📄 License

MIT — see [LICENSE](LICENSE).

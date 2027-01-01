# Memory

Max AI keeps durable notes as plain markdown in this folder:

- `profile.md` — who the user is (name, role, timezone, projects)
- `preferences.md` — how the user likes replies (language, tone, format)
- `topics/<name>.md` — topic-specific notes (projects, people, goals, ...)
- `facts.md` — legacy simple memory written by the old `remember` tool

Tools:
- `remember_fact` appends a dated note to `topics/<topic>.md` (default `general`)
- `update_profile` updates `profile.md`, `preferences.md` or a topic page
- `recall_facts` searches the whole memory wiki
- `read_memory_index` lists all memory files with note counts
- `remember` / `recall` remain for legacy `facts.md` / custom files

You can edit these files by hand — the agent reads the same files. Never store
secrets, API keys or passwords in memory.

# Research Brief

Produce a concise, source-backed brief on a topic.

## When to use
The user asks "research X", "latest news about Y", "compare A and B" or needs a quick factual overview.

## Steps
1. Restate the question and scope. Ask one clarifying question only if the scope is truly ambiguous.
2. Run 2-4 focused web_search queries. Open the most relevant results with web_fetch and read them.
3. Prefer primary sources (official docs, changelogs, papers, government/company pages). Note publication dates.
4. Write the brief with:
   - Bottom line up front (3-5 bullets)
   - Key details grouped by theme
   - Conflicts or uncertainties, clearly labelled
   - Sources list with the exact URLs you read
5. Never fill gaps from memory when the page could not be read — say what could not be verified.
6. If the user wants a file, save it with create_document (md or pdf) under generated/.

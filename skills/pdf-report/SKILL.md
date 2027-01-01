# PDF Report

Create a clean, well-structured PDF report from notes, research or data.

## When to use
The user asks for a report, summary, proposal, invoice-style document or any printable PDF.

## Steps
1. Clarify the goal, audience and key sections if they are not obvious. Ask one question at a time.
2. Gather facts with web_search / web_fetch or workspace files. Never invent numbers or citations.
3. Draft the outline with todo_write, then write the content in markdown-ish text:
   - Title and short executive summary
   - 2-4 sections with clear headings
   - Bullet points for lists, short paragraphs for explanations
   - Sources/links at the end when research was used
4. Call create_document with `format: "pdf"`, a descriptive `filename`, `title` and the full `content`.
5. Verify the returned path exists and report it to the user. Mention that tables/visual charts are limited in the built-in PDF writer.

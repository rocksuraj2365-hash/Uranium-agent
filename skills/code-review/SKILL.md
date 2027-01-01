# Code Review

Review code for correctness, security, maintainability and missing tests.

## When to use
The user asks to review a file, a diff, a pull request or a small repository.

## Steps
1. Locate the files (list_dir / find / github_read_file). Read the full relevant files before judging.
2. Check in this order:
   - Bugs and broken edge cases (null/undefined, error handling, race conditions)
   - Security: secrets in code, injection, path traversal, SSRF, unsafe eval, missing auth
   - Input validation and resource limits
   - Tests: are important paths covered? Do tests actually assert behaviour?
   - Readability and duplication (only report things worth fixing)
3. Run available checks if safe (node --check, npm test). Do not run risky bash without approval.
4. Report findings grouped by severity (critical / high / medium / low), each with file:line, why it matters and a concrete fix.
5. If there are no real issues, say so plainly instead of inventing nitpicks.

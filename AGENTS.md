# Agent instructions

Before any task in this repo, read CLAUDE.md (project context, verified facts, gotchas, status, open items) and PLAN.md (full spec). NEXT_PROMPTS.md has the prompt-by-prompt history and the owner's remaining manual steps. These apply to every coding agent, not only Claude.

After each task: `npm test`, `npm run typecheck`, `npm run deploy` (it runs the tests first), verify on the live URL (`npm run audit` checks every brand), update the Status table in CLAUDE.md, commit, and report what you verified.

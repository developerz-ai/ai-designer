---
description: Run the full local gate — lint + typecheck + unit + integration. Run before declaring a change done or opening a PR.
---

You are running `/verify`. Goal: prove the change is green before claiming success.

Run `bun run verify`: the same steps as CI's Lint, Typecheck and Test jobs, in one vitest pool. While
iterating, `bun run check` (no tests) and `bun run test:changed` are the fast subsets.

If anything fails:
1. Read the error.
2. Fix the root cause — do NOT silence the check or weaken a type.
3. Re-run from the top.

If `src/entrypoints/sidepanel/**` changed, also `bun run build` and confirm the side panel bundle is produced. Type-check passing ≠ the UI working.

Report: each step's result and the final `build/chrome-mv3` build size if you built.

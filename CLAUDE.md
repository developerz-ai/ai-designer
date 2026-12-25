# CLAUDE.md

Developerz.ai Designer — Chrome MV3 extension. Chat with an agent → it live-edits the page DOM/CSS in real time → on Ship, hands a changeset over MCP to developerz.ai which makes the real code change and opens a PR.

v0 design loop shipped (chat → live edits → changeset → ship/report; slices 01–16). Docs: `docs/idea/`, `docs/architecture/`.

## Stack

Bun + TypeScript + WXT + SolidJS + SCSS. Agent: AI SDK 7 (`ai`, `ToolLoopAgent`) + OpenAI-compatible provider (`@ai-sdk/openai-compatible`, BYOK, runtime config). Handoff: MCP via `@ai-sdk/mcp` (`createMCPClient`, Streamable HTTP) or MD-report download (fallback). Validate: Zod. Lint/format: Biome. Tests: Vitest (unit+integration) + Playwright (E2E). See `docs/reference/agent-sdk.md`.

## MV3 three worlds — load-bearing

- **Keys + network ONLY in the service worker** (`src/entrypoints/background.ts`). NEVER put the OpenRouter key or MCP tokens in a content script — it shares the page's world.
- **DOM access ONLY in the content script** (`src/entrypoints/content.ts`). Service worker has no DOM; proxy all page reads/writes via the typed message bus.
- **UI ONLY in the side panel** (`src/entrypoints/sidepanel/`). Own origin, CSP-clean.
- Messages between worlds: Zod-validated in `src/shared/`. No `any` across the bus.
- No remote code, no `eval` — Solid is prebuilt to static JS.

## SolidJS + SRP

- One component = one `.tsx` + co-located `.scss`. Same basename.
- One module = one responsibility. Small files. Split when a file does two things.
- NO business logic in components. Logic lives in `src/agent/`, `src/dom/`, `src/mcp/`, `src/changeset/`. Components render + dispatch only.
- State via signals/stores (`createSignal`, `createStore`) — NEVER prop-drill more than one level; lift to a store.
- Derive with `createMemo`; side effects in `createEffect`. No manual DOM in components.

## Module map (by world)

| Module | World | Responsibility |
|--------|-------|-----------------|
| `src/agent/` | SW | Loop (`ToolLoopAgent`), provider + config, readiness, modes (copy/debug), session, budget, history store, browser-control tools |
| `src/dom/` | Content | Read/mutate primitives, selector engine, picker overlay, recorder, diagnostics (viewport/scroll/perf), identity/describe, charts/widget recipes, responsive scanner |
| `src/mcp/` | SW | MCP client + manager, auth (API key / OAuth+PKCE), server store, handoff routing (MCP task or MD-report fallback) |
| `src/changeset/` | SW | Store (undo/redo), Markdown report renderer (`toMarkdown`), session record |
| `src/entrypoints/sidepanel/` | Panel | Solid SPA (chat, MCP, history, settings) + stores (chat, mcp, readiness, settings) |
| `src/entrypoints/background.ts` | SW | Loop bootstrap, message-bus host, overlay-step relay, session restore |
| `src/entrypoints/content.ts` | Content | DOM bridge (isolated), picker mount, overlay mount, recorder relay |
| `src/entrypoints/injected.content.ts` | MAIN | Page-facts + chart-lib bridge + page-ops (framework state, `window` path reads, `pageCall`). **No secrets, ever** — but no longer read-only: `pageCall` invokes page-owned functions by path, never by code string. No `eval`/`new Function`/`<script>`; path guard on EVERY segment (so `window.fetch` / `document.cookie` are refused, not just a bare `fetch` root) + identity check against aliased `eval`/`Function` (not a network sandbox: an invoked page function can do what the page can); hostile-page-safe result marshalling |
| `src/shared/` | all | Zod schemas (messages, changeset, report, overlay), port/relay plumbing |
| `src/entrypoints/sidepanel/components/Icon.tsx` | Panel | Hand-drawn inline SVG glyph set from `icon-registry.ts` (no icon package, no remote fetch, no `innerHTML`, CSP-clean) |

## SCSS

- Co-located with the component. Scope to a root class (`.chat-panel { ... }`); BEM-ish for children.
- Tokens (colors, spacing, radius) in `src/styles/_tokens.scss`. NEVER hardcode a hex/px that's a token.

## Finding code: ulsp

Ask the `ulsp` MCP server before a grep and read loop: `explore` for where something is and how it works, `relations` for who calls it. Before you change a symbol run `impact`, and fix the cause its callers share. Grep stays right for strings, comments and config.

## Commands

| | |
|--|--|
| dev | `bun run dev` (WXT, HMR) · `bun run dev:firefox` |
| build | `bun run build` · release: `bun run release` (build + zip, minified) |
| local | `bun run local` — install/prepare if needed, build, print load-unpacked path (`--firefox`, `--check`, `--zip`) |
| test | `bun run test` · unit: `test:unit` · integration: `test:integration` · e2e: `test:e2e` · only what your diff touches: `test:changed` |
| live | `bun run debug:live` — loads the BUILT extension in real Chromium, configures the provider through the real Settings UI with the key from `.env`, runs a real turn on a real page, and prints the SW/panel/page consoles plus a per-turn agent trace (tool calls + latency + token spend). Flags: `--say`, `--url`, `--model`, `--overlay`, `--repeat N`, `--no-turn` (spends nothing), `--headed`. See `.env.example`. |
| check | `bun run typecheck` (tsgo) · `bun run lint` (fix: `lint:fix`) |
| gate | `bun run check` (lint+typecheck, concurrent) · `bun run verify` (+ tests) · `bun run gate` (+ build + e2e) |

Parallelism: vitest uses every core, playwright ~1 worker per 3 cores. Throttle with
`DZ_TEST_WORKERS` / `DZ_E2E_WORKERS`. `typecheck` runs **tsgo** (the native TS port, ~6x
faster than tsc); `typecheck:tsc` still runs stock tsc if you need to bisect a disagreement.

## Before a PR

- `bun run verify` clean (lint + typecheck + unit + integration).
- New module → add a unit test. New cross-world flow → add an integration test.

## Readiness + Start

Before chatting, the agent checks readiness via a truth table: provider + model configured + host permission granted + MCP backends (if any) reachable. UI shows status via ReadinessDropdown (Leo-style pill) with a Fix deep-link per failing row; only provider + model gate Start — host permission + MCP are advisory rows. User clicks Start → loop boots. Modes: copy / debug / none — pinned via `UserMessage.mode` or inferred from the message text (`src/agent/modes.ts`); no mode picker UI. Browse is a tool, not a mode. Ship routes to MCP task create (if backend connected) or Markdown report download (fallback; `.md` to the download folder).

## Outputs

- **Live edits** → changeset (undo/redo) + agent-authored report (identity + findings)
- **On Ship** → MCP task to ai-dev/backend (if connected) → real PR in ~minutes; OR `.md` download (standalone usage, paste into coding agent)
- **History** → last 10 sessions + reports (ring buffer, `chrome.storage.local`)

## Don't

- Commit secrets/keys. BYOK — keys live in `chrome.storage.local`, encrypted, never in the repo.
- Persist live page mutations to any server. Only durable output = changeset + report → PR or report `.md`.
- Auto-ship. "Ship" is user-triggered.

House style for docs/config: lead with the rule, fragments over sentences, tables for structured data, no meta-framing — `github.com/sebyx07/claude-code-bible` ch.11.

## Note

Do not use git worktrees — work directly in this checkout. If a task is big enough to need subagents, run them as a team in this same checkout: split the work into disjoint pieces so no two agents touch the same files.

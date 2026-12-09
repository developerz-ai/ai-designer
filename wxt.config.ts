import solid from '@solidjs/vite-plugin';
import { defineConfig } from 'wxt';
import { extensionId, publicKeyBase64 } from './scripts/crx-key';

// Pin the extension ID by baking the public half of the signing key into the manifest.
// Without it every fresh profile / rebuild gets a random ID, and the OAuth redirect
// (https://<id>.chromiumapp.org/, src/mcp/auth.ts) registered with an MCP provider stops
// matching. Chrome-only: MV2/Firefox has no `key` field and would warn on it.
const CRX_PUBLIC_KEY = publicKeyBase64();
if (CRX_PUBLIC_KEY) {
  console.info(`\x1b[2mextension id: ${extensionId(CRX_PUBLIC_KEY)}\x1b[0m`);
}

// The git tag is the version. WXT otherwise falls back to package.json, so tagging v1.4.0
// would have shipped a manifest still reading 1.0.0 — and the Chrome Web Store rejects an
// upload whose version isn't higher than the published one. GITHUB_REF_NAME is only trusted
// when it parses as a version (it is "main" on a branch push); EXT_VERSION forces it locally.
const TAG = (process.env.EXT_VERSION ?? process.env.GITHUB_REF_NAME ?? '').replace(/^v/, '');
const RELEASE_VERSION = /^\d+(\.\d+){0,3}([-+][0-9A-Za-z.-]+)?$/.test(TAG) ? TAG : null;
// Chrome's `version` is 1-4 dot-separated integers — a `-beta.1` suffix is invalid there,
// so it lives in `version_name`, which is free-form and what the UI actually displays.
const MANIFEST_VERSION = RELEASE_VERSION?.match(/^\d+(\.\d+){0,3}/)?.[0];
const VERSION_FIELDS =
  MANIFEST_VERSION && RELEASE_VERSION
    ? {
        version: MANIFEST_VERSION,
        ...(RELEASE_VERSION === MANIFEST_VERSION ? {} : { version_name: RELEASE_VERSION }),
      }
    : {};

// WXT config — https://wxt.dev/api/config.html
// Release builds are tree-shaken + minified + css-optimized via the vite block below.
export default defineConfig({
  srcDir: 'src',
  // Not WXT's default `.output` — a dotdir is hidden by editors (VSCode `files.exclude`),
  // by `ls`, and by actions/upload-artifact. Build output you have to load unpacked
  // should be visible. Targets land in build/<browser>-mv<n>; zips + .crx at build/.
  outDir: 'build',
  // Assets live in src/public; WXT's publicDir defaults to <root>/public, so without
  // this the icons (manifest `icons`) and /logo.png are missing from the build and
  // Chrome refuses to load the unpacked extension ("Could not load icon").
  publicDir: 'src/public',
  // @wxt-dev/i18n: type-safe browser.i18n wrapper. Messages live in src/locales/<lang>.yml;
  // `wxt prepare` generates _locales/ + the typed `#i18n` module. default_locale below is
  // required for the manifest __MSG_*__ substitutions to resolve.
  modules: ['@wxt-dev/i18n/module'],
  // `wxt zip -b firefox` also emits a SOURCES zip for AMO review, packed from the repo root. It does
  // not read .gitignore: a local run packed keys/designer.pem — the signing key that IS the
  // extension ID — plus any local .env / .env.* with a provider key. test/unit/zip-sources.test.ts pins this.
  zip: {
    excludeSources: ['keys/**', '**/*.pem', '.env', '.env.*'],
  },
  manifest: ({ browser }) => ({
    ...VERSION_FIELDS,
    // `key` pins the ID for local/self-hosted builds. The Chrome Web Store assigns its own
    // key, so store uploads omit it — see CWS_UPLOAD=1 below and docs/RELEASING.md.
    ...(browser === 'chrome' && CRX_PUBLIC_KEY && !process.env.CWS_UPLOAD
      ? { key: CRX_PUBLIC_KEY }
      : {}),
    // Firefox: a stable add-on ID (#180) — without it AMO cannot pin the listing and every
    // signed upload would mint a new identity. Chrome ignores the block; gate it anyway so
    // the CWS upload carries nothing AMO-shaped.
    ...(browser === 'firefox'
      ? { browser_specific_settings: { gecko: { id: 'designer@developerz.ai' } } }
      : {}),
    // Localized via src/locales/en.yml (top-level flat keys → generated _locales messages).
    default_locale: 'en',
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    // Side panel is the durable UI surface — survives page navigation.
    // Source entry: src/entrypoints/sidepanel/index.html; this is the source config path.
    // WXT generates the emitted path: validate build/chrome-mv3/manifest.json and its
    // side_panel.default_path target via test/e2e/smoke.spec.ts, not a hardcoded URL.
    side_panel: {
      default_path: 'sidepanel/index.html',
    },
    // Clicking this toolbar action opens/toggles the side panel — wired via
    // `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` in the service worker
    // (src/entrypoints/background.ts), not through a manifest flag.
    action: {
      default_title: '__MSG_actionTitle__',
    },
    // Least-privilege permissions — each retained entry gates a concrete, in-use
    // `chrome.*` surface.
    //   sidePanel      — chrome.sidePanel.*: the durable side-panel UI surface.
    //   storage        — chrome.storage.{session,local}: agent/mcp/changeset
    //                    stores persist SW state across ephemeral restarts.
    //   activeTab      — host grant for the user's current tab on explicit action;
    //                    lets the content script run without a broad <all_urls> grant.
    //   tabs           — chrome.tabs.* (query/capture/navigate): ~27 background.ts
    //                    calls + tab tools. SW-only — not exposed to the page.
    //   identity       — chrome.identity.{launchWebAuthFlow,getRedirectURL}:
    //                    OAuth 2.0 PKCE for MCP backends; tokens never touch the page.
    //   webNavigation  — chrome.webNavigation.getAllFrames: frame-tree enumeration
    //                    so the agent can target a specific iframe. SW-only.
    //   debugger       — chrome.debugger.* (attach/sendCommand/detach): CDP
    //                    Emulation.setDeviceMetricsOverride for true device emulation. SW-only.
    //   scripting      — chrome.scripting.executeScript: re-inject the declared content
    //                    scripts into tabs that were ALREADY OPEN when the extension was
    //                    installed/updated/reloaded. Without it those tabs carry no content
    //                    script until the user happens to reload them, and every DOM tool
    //                    fails with "Receiving end does not exist" — which reads as a broken
    //                    extension. See background.ts `reinjectAllTabs`. SW-only; it injects
    //                    only what the manifest already declares, never remote code.
    // NOTE: keep this list comment-free — test/unit/manifest-invariant.test.ts parses the
    // array as text, and an inline comment lands in the parsed permission set. The trailing
    // `.filter` is outside the brackets for the same reason: it drops `sidePanel` from the
    // Firefox build (#174 — not a Firefox permission, and AMO review flags unknown ones) while
    // the text parser still sees the full granted surface, which is what that test guards.
    // Firefox needs nothing added in exchange: WXT already translates `side_panel` above into
    // `sidebar_action`, and background.ts guards `chrome.sidePanel` on API presence.
    permissions: [
      'sidePanel',
      'storage',
      'activeTab',
      'tabs',
      'identity',
      'webNavigation',
      'debugger',
      'scripting',
    ].filter((p) => browser === 'chrome' || (p !== 'sidePanel' && p !== 'debugger')),
    // OpenRouter is the BYOK model endpoint; the service worker calls it directly,
    // so it needs a static host grant (CORS-exempt). Page hosts stay opt-in below.
    // No crash-report host: crash reporting is off (#212), so the extension asks for no grant
    // to reach an error tracker. test/unit/public-tree.test.ts keeps it that way.
    host_permissions: ['https://openrouter.ai/*'],
    //
    // `<all_urls>` stays OPTIONAL, not static, and that is load-bearing. Listing it under
    // `host_permissions` puts the extension into Chrome's "broad host access" class, where Chrome
    // WITHHOLDS host permissions by default — `chrome.permissions.contains` then reads false even
    // for the statically-declared `https://openrouter.ai/*`, so saving a provider starts prompting
    // for a grant it already had (verified against a loaded build: every settings E2E hangs on a
    // never-settling `permissions.request`).
    //
    // It still has to be GRANTABLE in one click, because `chrome.tabs.captureVisibleTab` — the
    // whole vision loop (`screenshot`, `responsiveCapture`, `inspectVisually`) — needs either it or
    // a live `activeTab` grant, and `activeTab` is revoked the moment the tab navigates. That is
    // what the readiness panel's "Page access" row is: it reports the real state and its Grant
    // button raises the prompt from inside the click (src/entrypoints/sidepanel/stores/readiness.ts).
    optional_host_permissions: ['<all_urls>'],
    icons: {
      '16': '/icon/icon-16.png',
      '32': '/icon/icon-32.png',
      '48': '/icon/icon-48.png',
      '128': '/icon/icon-128.png',
    },
  }),
  vite: ({ mode }) => ({
    // `wxt build --mode development` (-> build/chrome-mv3-dev, see `bun run build:dev`) bundles
    // Solid's development build: it throws REACTIVE_WRITE_IN_OWNED_SCOPE and the other
    // diagnostics that production strips. `wxt build` forces NODE_ENV=production, so the
    // `development` export condition has to be asked for.
    resolve: mode === 'development' ? { conditions: ['module', 'browser', 'development'] } : {},
    // Solid 2 removed the `solid-js/web`, `solid-js/store`, `solid-js/html` and `solid-js/h`
    // subpaths. @wxt-dev/module-solid loads vite-plugin-solid (Solid 1), whose config hook
    // resolves those removed paths, so `wxt build` dies with four "is not exported" errors
    // before compiling any component. @solidjs/vite-plugin is the Solid 2 compiler and is
    // already used by vitest.config.ts; wire it here so the extension build compiles JSX with
    // the same runtime (the side panel renders from @solidjs/web, not solid-js/web).
    // `ssr: false` keeps the client/DOM output. HMR is a no-op in a build; in dev it serves
    // the side panel's own module graph, so the default refresh runtime is fine.
    plugins: solid({ ssr: false }),
    // `wxt prepare`/`wxt dev` import every entrypoint through vite-node. When the wxt CLI
    // runs under Bun (Windows dev boxes without Node — Bun's .exe shims execute node-shebang
    // bins with Bun itself), vite-node externalizes zod and native-imports it. Bun exposes
    // `__esModule` on EVERY ESM namespace object, so vite-node's interopModule() mistakes
    // zod's `default` export (the `z` namespace re-export) for a transpiled-CJS module and
    // swaps the real namespace for it — which has no `z`, so `import { z } from 'zod'`
    // arrives undefined and prepare dies in src/shared/attachments.ts. Inlining zod keeps it
    // on vite-node's own evaluator (no native-import interop). SSR options never reach the
    // extension build (client-only), and the cost on Node runners is one processed dep.
    ssr: { noExternal: ['zod'] },
    build: {
      target: 'esnext',
      minify: 'esbuild',
      cssMinify: true,
      sourcemap: false,
      rollupOptions: {
        treeshake: true,
      },
    },
  }),
});

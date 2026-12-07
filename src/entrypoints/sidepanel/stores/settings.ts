import { createStore, flush } from 'solid-js';
import { i18n } from '#i18n';
import { ensureHostAccess } from '@/shared/host-permissions';
import {
  type BudgetPreset,
  DEFAULT_BUDGET_PRESET,
  GetProviderResult,
  type ModelOption,
  ModelsResult,
  OkResult,
  SaveProviderResult,
} from '@/shared/messages';
import { request } from './bus';

// Settings store: the single source of UI truth for the provider config (base URL +
// BYOK key + model). All service-worker dispatch happens in these actions so
// SettingsPanel stays render + dispatch only (CLAUDE.md "SolidJS + SRP"). The key
// value itself never lives here — it's typed in the panel and crosses panel->SW once
// per save/refresh call, never persisted to this store (CLAUDE.md "MV3 three worlds").

export type ProviderPreset = 'openrouter' | 'openai' | 'custom';
export type SaveStatus = 'idle' | 'saving' | 'valid' | 'invalid';

interface PresetDef {
  id: ProviderPreset;
  label: string;
  baseURL: string | null; // null = user-entered (custom)
}

// Ordered for the dropdown. `baseURL: null` (custom) is the fallback when a saved
// config's baseURL doesn't match a known preset.
export const PRESETS: PresetDef[] = [
  {
    id: 'openrouter',
    label: i18n.t('settings.preset.openrouter'),
    baseURL: 'https://openrouter.ai/api/v1',
  },
  { id: 'openai', label: i18n.t('settings.preset.openai'), baseURL: 'https://api.openai.com/v1' },
  { id: 'custom', label: i18n.t('settings.preset.custom'), baseURL: null },
];

// The turn-budget tiers, ordered for the dropdown: the shipped default first, then the opt-in
// cost controls ascending. The preset → ceilings mapping is agent policy (`src/agent/budget.ts`
// `budgetForPreset`, SW-side); this table is only the panel's presentation of the same ids —
// labels + the per-tier hint the panel shows under the control (BYOK: higher tiers spend more of
// the user's own API budget per turn; `unlimited` has no ceilings at all, so the hint says
// plainly that Stop is the only guard).
interface BudgetPresetDef {
  id: BudgetPreset;
  label: string;
  hint: string;
}

export const BUDGET_PRESETS: BudgetPresetDef[] = [
  {
    id: 'unlimited',
    label: i18n.t('settings.budget.preset.unlimited'),
    hint: i18n.t('settings.budget.hint.unlimited'),
  },
  {
    id: 'standard',
    label: i18n.t('settings.budget.preset.standard'),
    hint: i18n.t('settings.budget.hint.standard'),
  },
  {
    id: 'high',
    label: i18n.t('settings.budget.preset.high'),
    hint: i18n.t('settings.budget.hint.high'),
  },
  {
    id: 'max',
    label: i18n.t('settings.budget.preset.max'),
    hint: i18n.t('settings.budget.hint.max'),
  },
];

interface SettingsState {
  preset: ProviderPreset;
  baseURL: string;
  // The baseURL a config was last successfully persisted under. Used to tell whether
  // a `list-models` refresh can rely on the SW's saved (decrypted) key or must carry
  // an explicit, not-yet-saved endpoint.
  savedBaseURL: string | null;
  hasKey: boolean;
  model: string | null;
  // The user's per-turn budget tier (see BUDGET_PRESETS above). Persisted with the provider
  // config on Save; a config saved before the field existed hydrates to the shipped default.
  budgetPreset: BudgetPreset;
  models: ModelOption[];
  modelsLoading: boolean;
  saveStatus: SaveStatus;
  error: string | null;
}

// PRESETS is a non-empty literal above; the fallback here only satisfies
// noUncheckedIndexedAccess, it never actually applies.
const firstPreset: PresetDef = PRESETS[0] ?? {
  id: 'openrouter',
  label: 'OpenRouter',
  baseURL: null,
};

const [settings, set] = createStore<SettingsState>({
  preset: firstPreset.id,
  baseURL: firstPreset.baseURL ?? '',
  savedBaseURL: null,
  hasKey: false,
  model: null,
  budgetPreset: DEFAULT_BUDGET_PRESET,
  models: [],
  modelsLoading: false,
  saveStatus: 'idle',
  error: null,
});

export { settings };

/** Solid 2's store setter takes only a draft-mutating callback (no direct value or
 *  `set(key, value)` form). Apply a partial update as a single draft assignment. */
function patch(patchValue: Partial<SettingsState>): void {
  // Solid 2 batches store writes until a microtask; actions in this store read the state they
  // just wrote synchronously (e.g. `saveProvider` reads baseURL/budgetPreset right after the
  // preset/pick patches). Committing inside `flush` keeps those reads and the RPC payloads
  // observing the new values.
  flush(() => set((draft) => Object.assign(draft, patchValue)));
}

function presetForBaseURL(baseURL: string): ProviderPreset {
  const match = PRESETS.find((p) => p.baseURL === baseURL);
  return match?.id ?? 'custom';
}

/** What a model-list refresh may do to `settings.error`. `keepError` is the post-Save refresh:
 *  the save's own verdict ("key rejected", "host unreachable") is the more specific message, and
 *  a refresh that cleared it — or replaced it with a generic list failure — hid why Save failed. */
interface RefreshOptions {
  keepError?: boolean;
}

/** Load the saved config (if any) + key presence on mount; pull the model list when a
 *  key is already stored. */
export async function hydrate(opts: RefreshOptions = {}): Promise<void> {
  try {
    const r = await request({ type: 'get-provider' }, GetProviderResult);
    if (r.config) {
      patch({
        preset: presetForBaseURL(r.config.baseURL),
        baseURL: r.config.baseURL,
        savedBaseURL: r.config.baseURL,
        model: r.config.model,
        // Absent on a config saved before budget presets existed ⇒ the shipped default
        // ('unlimited' — see DEFAULT_BUDGET_PRESET in src/shared/messages.ts).
        budgetPreset: r.config.budgetPreset ?? DEFAULT_BUDGET_PRESET,
        hasKey: r.hasKey ?? false,
      });
    } else {
      patch({ hasKey: r.hasKey ?? false });
    }
    if (r.hasKey) await loadModels(undefined, opts);
  } catch (e) {
    patch({ error: errMsg(e) });
  }
}

/** Switch preset: known presets fill in the base URL immediately; Custom leaves the
 *  current value editable. The model list is stale for the new endpoint until Refresh. */
export function selectPreset(preset: ProviderPreset): void {
  const def = PRESETS.find((p) => p.id === preset);
  patch({
    preset,
    baseURL: def?.baseURL ?? settings.baseURL,
    models: [],
    model: null,
    saveStatus: 'idle',
    error: null,
  });
}

/** Custom-preset base URL edits (ignored for known presets — their URL is fixed). */
export function setCustomBaseURL(url: string): void {
  if (settings.preset !== 'custom') return;
  patch({ baseURL: url, models: [], saveStatus: 'idle' });
}

/** Optimistic model pick from the dropdown; persisted together with the rest of the
 *  config on Save (there's no partial-save RPC — `save-provider` takes the full
 *  config, see src/shared/messages.ts). */
export function pickModel(model: string): void {
  patch({ model });
}

/** Optimistic budget-tier pick from the dropdown; persisted with the rest of the config on Save
 *  (same rule as {@link pickModel} — `save-provider` takes the full config). */
export function pickBudgetPreset(preset: BudgetPreset): void {
  patch({ budgetPreset: preset });
}

/** The hint line for the CURRENTLY selected tier — the panel renders this verbatim, so the
 *  tier → copy mapping stays in the store (components render + dispatch only). Reactive: reads
 *  `settings.budgetPreset`, so a JSX call site re-renders on a pick. */
export function budgetPresetHint(): string {
  return (
    BUDGET_PRESETS.find((p) => p.id === settings.budgetPreset)?.hint ??
    i18n.t('settings.budget.hint.unlimited')
  );
}

/** Fetch the model list for the current base URL. Reuses the SW's saved (decrypted)
 *  key when the base URL is unchanged from what's persisted; otherwise (a not-yet-saved
 *  endpoint, or a freshly typed key) carries an explicit endpoint so the panel can
 *  populate the dropdown before Save. */
export async function loadModels(apiKeyText?: string, opts: RefreshOptions = {}): Promise<void> {
  const typed = apiKeyText?.trim();
  const canUseSaved = !typed && settings.hasKey && settings.baseURL === settings.savedBaseURL;
  // A kept error outranks whatever this refresh reports; otherwise the refresh owns the line.
  const kept = opts.keepError ? settings.error : null;
  patch({ modelsLoading: true, error: kept });
  try {
    const r = await request(
      canUseSaved
        ? { type: 'list-models' }
        : { type: 'list-models', baseURL: settings.baseURL, apiKey: typed || undefined },
      ModelsResult,
    );
    const models = r.models ?? [];
    // Adopt the model the dropdown is ALREADY showing when nothing is chosen yet: a `<select>`
    // with no selected option displays its first one, so leaving `model` null meant the panel
    // showed "GPT-4o mini" while Save stayed disabled on `!settings.model` — and re-picking the
    // displayed entry fires no `change` event, so a fresh install could only escape by choosing a
    // model it didn't want (#165 S2). Never overrides an existing choice (a saved model missing
    // from a filtered list stays the user's).
    const first = models[0];
    patch({
      models,
      error: kept ?? r.error ?? null,
      ...(settings.model === null && first ? { model: first.id } : {}),
    });
  } catch (e) {
    patch({ error: kept ?? errMsg(e) });
  } finally {
    patch({ modelsLoading: false });
  }
}

/** Validate + persist the full provider config (base URL + key + model). A blank key
 *  leaves any existing stored key intact (see config-store.ts). Re-hydrates afterward
 *  so `hasKey`/`savedBaseURL`/`model` reflect what the SW actually persisted, rather
 *  than guessing from the RPC result (a custom-host permission denial saves nothing).
 *
 *  A not-yet-granted custom host needs `chrome.permissions.request`, which only succeeds
 *  called synchronously within a live user gesture — it does NOT survive the hop across
 *  `chrome.runtime.sendMessage` to the service worker (see shared/host-permissions.ts). So
 *  the grant is requested here, inside the Save click, before the RPC ever goes out; the SW
 *  re-checks (a no-op once this has granted it) before persisting. */
export async function saveProvider(apiKeyText: string, model: string): Promise<void> {
  const trimmedModel = model.trim();
  if (!trimmedModel) {
    patch({ error: i18n.t('settings.error.noModel') });
    return;
  }
  const preset = PRESETS.find((p) => p.id === settings.preset);
  patch({ saveStatus: 'saving', error: null });
  const access = await ensureHostAccess(settings.baseURL);
  if (!access.ok) {
    // A user denial renders the localized message; other failures (invalid URL, a thrown
    // request) keep ensureHostAccess's detailed `error`. Parity with mcp addServer (#158),
    // which classifies denials via HostAccess.reason — the i18n fallback was unreachable
    // before (every failure branch sets `error`).
    patch({
      saveStatus: 'invalid',
      error:
        access.reason === 'denied' ? i18n.t('settings.error.hostDenied') : (access.error ?? null),
    });
    return;
  }
  try {
    const r = await request(
      {
        type: 'save-provider',
        config: {
          baseURL: settings.baseURL,
          apiKey: apiKeyText.trim() || undefined,
          model: trimmedModel,
          label: preset && preset.id !== 'custom' ? preset.label : undefined,
          budgetPreset: settings.budgetPreset,
        },
      },
      SaveProviderResult,
    );
    patch({
      saveStatus: r.valid ? 'valid' : 'invalid',
      error: r.valid ? null : (r.error ?? i18n.t('settings.error.unreachable')),
    });
    await hydrate({ keepError: true });
  } catch (e) {
    patch({ saveStatus: 'invalid', error: errMsg(e) });
  }
}

/** Composer's inline model quick-switch — persists immediately via the legacy
 *  `set-model` RPC (background.ts keeps the rest of the saved config, see its handler)
 *  rather than routing through the full `saveProvider` form flow. */
export async function switchModel(model: string): Promise<void> {
  const previous = settings.model;
  patch({ model, error: null });
  try {
    // `{ ok: false }` satisfies `OkResult`: a refused switch must roll the picker back, or it
    // shows a model the next turn will not use.
    const r = await request({ type: 'set-model', model }, OkResult);
    if (!r.ok)
      patch({ model: previous, error: r.error ?? 'Could not switch the model. Try again.' });
  } catch (e) {
    patch({ model: previous, error: errMsg(e) });
  }
}

/** Forget the stored config + key entirely. */
export async function clearProvider(): Promise<void> {
  try {
    // A refused clear left the key stored: resetting the form to "no key" would claim otherwise.
    const r = await request({ type: 'clear-openrouter-key' }, OkResult);
    if (!r.ok) {
      patch({ error: r.error ?? 'Could not clear the saved provider. Try again.' });
      return;
    }
  } catch (e) {
    patch({ error: errMsg(e) });
    return;
  }
  patch({
    preset: firstPreset.id,
    baseURL: firstPreset.baseURL ?? '',
    savedBaseURL: null,
    hasKey: false,
    model: null,
    budgetPreset: DEFAULT_BUDGET_PRESET,
    models: [],
    saveStatus: 'idle',
    error: null,
  });
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

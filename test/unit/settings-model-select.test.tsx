import { fireEvent, screen, waitFor } from '@solidjs/testing-library';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Each spec uses a fresh Solid graph, so its cleanup must come from that same graph. */
async function cleanupFresh(): Promise<void> {
  const { cleanup } = await import('@solidjs/testing-library');
  cleanup();
}

/** vi.resetModules() loads a fresh Solid graph; a statically imported flush targets the old one.
 *  Solid 2 applies store writes on a microtask, so DOM reads after a write need a fresh flush. */
async function flushFresh(): Promise<void> {
  const { flush: fresh } = await import('solid-js');
  fresh();
}

/** Solid 2 delegates click to the render container; testing-library's fireEvent.click does not
 *  bubble to it under jsdom, so dispatch a bubbling MouseEvent and drain the queued effects. */
async function clickAndFlush(button: HTMLElement): Promise<void> {
  button.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }),
  );
  await flushFresh();
}

import type { PanelToSw } from '@/shared/messages';

// First-run setup has to be completable, and the model the panel DISPLAYS has to be the model the
// store holds — the divergence that made a fresh install unable to Save (#165 S2). The control is
// now a combobox (ModelCombobox.tsx) rather than a `<select>`, which adds a second requirement:
// a model id that `/models` never listed (a brand-new one like `minimax/hailuo-3`, or anything
// behind a gateway with an incomplete catalogue) must be typeable/pasteable. Asserted through
// roles and the input's own value — what the user sees and what the store holds are one fact.

const MODELS = [
  { id: 'openai/gpt-4o-mini', name: 'GPT-4o mini' },
  { id: 'anthropic/claude-sonnet', name: 'Claude Sonnet' },
];

function installChromeFake(provider: { config?: { baseURL: string; model: string } }) {
  const sendMessage = vi.fn(async (raw: unknown) => {
    const msg = raw as PanelToSw;
    switch (msg.type) {
      case 'get-provider':
        return provider.config ? { ok: true, config: provider.config, hasKey: true } : { ok: true };
      case 'list-models':
        return { ok: true, models: MODELS };
      default:
        return { ok: true };
    }
  });
  (globalThis as { chrome?: unknown }).chrome = {
    runtime: { sendMessage },
    permissions: {
      request: vi.fn().mockResolvedValue(true),
      contains: vi.fn().mockResolvedValue(true),
    },
  };
  return sendMessage;
}

const modelInput = () => screen.getByRole('combobox', { name: 'Model' }) as HTMLInputElement;

/** Mount a panel over a FRESH module graph: `stores/settings.ts` is a module singleton, so a
 *  panel re-rendered over the previous spec's store would start with its models and its pick. */
async function mountPanel(): Promise<void> {
  const [{ SettingsPanel }, { render: freshRender }] = await Promise.all([
    import('@/entrypoints/sidepanel/components/SettingsPanel'),
    // The renderer must come from the SAME post-reset graph as the component: Solid 2 delegates
    // click through the container registered by render(), so a stale renderer leaves the fresh
    // component's handlers unreachable.
    import('@solidjs/testing-library'),
  ]);
  freshRender(() => <SettingsPanel />);
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(async () => {
  await cleanupFresh();
  (globalThis as { chrome?: unknown }).chrome = undefined;
  vi.restoreAllMocks();
});

describe('SettingsPanel model combobox', () => {
  it('a fresh install can Save the model the field is showing', async () => {
    installChromeFake({}); // no saved provider, no key
    await mountPanel();

    await clickAndFlush(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(modelInput().value).toBe('openai/gpt-4o-mini'));
    await flushFresh();

    // The displayed model IS the stored one, so Save is actionable without hunting for the
    // "pick a different model, then pick back" workaround.
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('filters the list as you type and commits the option you click', async () => {
    installChromeFake({});
    await mountPanel();
    await clickAndFlush(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(modelInput().value).toBe('openai/gpt-4o-mini'));
    await flushFresh();

    fireEvent.input(modelInput(), { target: { value: 'sonnet' } });
    await flushFresh();
    // Only the matching model survives the filter (plus the "use what you typed" row).
    expect(screen.getByText('Claude Sonnet')).toBeVisible();
    expect(screen.queryByText('GPT-4o mini')).toBeNull();

    await clickAndFlush(screen.getByText('Claude Sonnet'));
    expect(modelInput().value).toBe('anthropic/claude-sonnet');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('accepts a pasted model id the endpoint never listed', async () => {
    const sendMessage = installChromeFake({});
    await mountPanel();
    await clickAndFlush(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(modelInput().value).toBe('openai/gpt-4o-mini'));
    await flushFresh();

    // A brand-new id absent from /models: the whole point of the free-text half of the control.
    fireEvent.input(modelInput(), { target: { value: 'minimax/hailuo-3' } });
    await flushFresh();
    fireEvent.keyDown(modelInput(), { key: 'Enter' });
    await flushFresh();

    expect(modelInput().value).toBe('minimax/hailuo-3');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    await clickAndFlush(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'save-provider',
          config: expect.objectContaining({ model: 'minimax/hailuo-3' }),
        }),
      ),
    );
  });

  it('commits a pasted id on blur too — clicking Save must not discard it', async () => {
    const sendMessage = installChromeFake({});
    await mountPanel();

    fireEvent.input(modelInput(), { target: { value: 'minimax/hailuo-3' } });
    await flushFresh();
    fireEvent.blur(modelInput());
    await flushFresh();

    expect(modelInput().value).toBe('minimax/hailuo-3');
    await clickAndFlush(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'save-provider',
          config: expect.objectContaining({ model: 'minimax/hailuo-3' }),
        }),
      ),
    );
  });

  it('a saved model survives the list load — the default only fills an empty choice', async () => {
    installChromeFake({
      config: { baseURL: 'https://openrouter.ai/api/v1', model: 'anthropic/claude-sonnet' },
    });
    await mountPanel();

    await waitFor(() => expect(modelInput().value).toBe('anthropic/claude-sonnet'));
    await flushFresh();
  });
});

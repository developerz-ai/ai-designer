// ModelPicker is the inline model quick-switch, split out of Composer (#165). It reads
// `stores/settings` and dispatches `switchModel` itself — zero props — so the store is mocked
// here rather than injected. What matters is the menu contract, not pixels: the trigger is gated
// on there being models at all, `aria-expanded` tracks the menu, the menu is genuinely absent
// from the DOM when closed (a hidden-but-present menu keeps its items focusable and in the
// accessibility tree), selection both dispatches and closes, and Escape closes AND returns focus
// to the trigger instead of dropping it on `<body>`.
import { fireEvent, render, screen, waitFor } from '@solidjs/testing-library';
import { flush, onSettled, type StoreSetter } from 'solid-js';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { ModelPicker, nextMenuIndex } from '@/entrypoints/sidepanel/components/chat/ModelPicker';
import * as settingsStore from '@/entrypoints/sidepanel/stores/settings';

interface FakeSettings {
  model: string | null;
  models: { id: string; name: string }[];
}

// The factory runs on first import of the mocked module, so it may build the real Solid store it
// stands in for — the component only reacts if `settings` is genuinely reactive.
vi.mock('@/entrypoints/sidepanel/stores/settings', async () => {
  const { createStore } = await import('solid-js');
  const [settings, setSettings] = createStore<FakeSettings>({ model: null, models: [] });
  return { settings, switchModel: vi.fn(), __setSettings: setSettings };
});

const mocked = settingsStore as unknown as {
  settings: FakeSettings;
  switchModel: Mock;
  __setSettings: StoreSetter<FakeSettings>;
};

// Solid 2 runs user-effect APPLY phases on a microtask, not inside `flush()`: a click that
// opens the menu schedules the focus effect, so the assertion has to wait for the scheduler.
const settle = (): Promise<void> => new Promise<void>((resolve) => onSettled(() => resolve()));

const MODELS = [
  { id: 'anthropic/claude-opus-4', name: 'Claude Opus 4' },
  { id: 'openai/gpt-5', name: 'GPT-5' },
  { id: 'google/gemini-3-pro', name: 'Gemini 3 Pro' },
];

// Menu items carry `role="menuitemradio"`, which replaces their implicit button role — so the
// only `button` in this subtree is always the trigger, open or closed.
function trigger(): HTMLElement {
  return screen.getByRole('button');
}

beforeEach(() => {
  mocked.__setSettings((draft) => {
    draft.model = null;
    draft.models = [];
  });
  flush();
  mocked.switchModel.mockClear();
});

describe('nextMenuIndex', () => {
  it('wraps in both directions and honours Home/End', () => {
    expect(nextMenuIndex('ArrowDown', 0, 3)).toBe(1);
    expect(nextMenuIndex('ArrowDown', 2, 3)).toBe(0);
    expect(nextMenuIndex('ArrowUp', 0, 3)).toBe(2);
    expect(nextMenuIndex('ArrowUp', 2, 3)).toBe(1);
    expect(nextMenuIndex('Home', 2, 3)).toBe(0);
    expect(nextMenuIndex('End', 0, 3)).toBe(2);
  });

  it('is null for keys that are not a move, and for an empty menu', () => {
    expect(nextMenuIndex('a', 0, 3)).toBeNull();
    expect(nextMenuIndex('Enter', 0, 3)).toBeNull();
    expect(nextMenuIndex('ArrowDown', 0, 0)).toBeNull();
  });
});

describe('ModelPicker', () => {
  it('disables the trigger while no models are loaded', () => {
    render(() => <ModelPicker />);
    expect(trigger()).toBeDisabled();
  });

  it('enables the trigger and shows the current model once models load', () => {
    render(() => <ModelPicker />);
    mocked.__setSettings((draft) => {
      draft.models = MODELS;
      draft.model = 'openai/gpt-5';
    });
    flush();

    expect(trigger()).toBeEnabled();
    expect(trigger()).toHaveTextContent('openai/gpt-5');
  });

  it('keeps the menu out of the DOM until opened, and flips aria-expanded', () => {
    mocked.__setSettings((draft) => {
      draft.models = MODELS;
      draft.model = null;
    });
    flush();
    render(() => <ModelPicker />);

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(screen.getByRole('button'));
    flush();

    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(MODELS.length);
    expect(screen.getByRole('button', { expanded: true })).toHaveAttribute('aria-expanded', 'true');
  });

  it('announces the trigger as a menu button pointing at the open menu', () => {
    mocked.__setSettings((draft) => {
      draft.models = MODELS;
      draft.model = null;
    });
    flush();
    render(() => <ModelPicker />);
    const t = screen.getByRole('button');
    expect(t).toHaveAttribute('aria-haspopup', 'menu');

    fireEvent.click(t);
    flush();
    expect(t.getAttribute('aria-controls')).toBe(screen.getByRole('menu').id);
  });

  it('marks only the selected model as checked', () => {
    mocked.__setSettings((draft) => {
      draft.models = MODELS;
      draft.model = 'openai/gpt-5';
    });
    flush();
    render(() => <ModelPicker />);
    fireEvent.click(screen.getByRole('button'));
    flush();

    const checked = screen
      .getAllByRole('menuitemradio')
      .filter((i) => i.getAttribute('aria-checked') === 'true');
    expect(checked).toHaveLength(1);
    expect(checked[0]).toHaveTextContent('GPT-5');
  });

  it('dispatches switchModel and closes when an item is chosen', async () => {
    mocked.__setSettings((draft) => {
      draft.models = MODELS;
      draft.model = null;
    });
    flush();
    render(() => <ModelPicker />);
    fireEvent.click(screen.getByRole('button'));
    flush();

    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Gemini 3 Pro' }));
    flush();

    expect(mocked.switchModel).toHaveBeenCalledExactlyOnceWith('google/gemini-3-pro');
    // Closing now runs an exit animation, so the popover is held in the DOM for the length of it
    // (`presence.ts`) and marked `is-leaving` rather than being torn out on the same tick. What
    // matters for the contract is that it stops being interactive immediately and then goes.
    expect(screen.getByRole('menu').closest('.dz-modelpicker__popover')).toHaveClass('is-leaving');
    await vi.waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });

  // The catalogue can run to ~300 entries, so the menu opens onto its SEARCH field — a keystroke
  // there should narrow the list, not scroll it. The current model is still the row the first
  // arrow press lands on (below); it just doesn't steal the cursor on open.
  it('opens with focus on the search field, not on a row', async () => {
    mocked.__setSettings((draft) => {
      draft.models = MODELS;
      draft.model = 'google/gemini-3-pro';
    });
    flush();
    render(() => <ModelPicker />);
    fireEvent.click(screen.getByRole('button', { name: 'google/gemini-3-pro' }));
    flush();
    await settle();
    await settle();

    expect(screen.getByRole('textbox')).toHaveFocus();
  });

  it('narrows the list as you type, and Enter takes the top match', () => {
    mocked.__setSettings((draft) => {
      draft.models = MODELS;
      draft.model = null;
    });
    flush();
    render(() => <ModelPicker />);
    fireEvent.click(screen.getByRole('button'));
    flush();

    const search = screen.getByRole('textbox');
    fireEvent.input(search, { target: { value: 'gemini' } });
    flush();

    expect(screen.getAllByRole('menuitemradio')).toHaveLength(1);
    fireEvent.keyDown(search, { key: 'Enter' });
    flush();
    expect(mocked.switchModel).toHaveBeenCalledExactlyOnceWith('google/gemini-3-pro');
  });

  it('moves focus between items with the arrow keys, wrapping at the end', async () => {
    mocked.__setSettings((draft) => {
      draft.models = MODELS;
      draft.model = null;
    });
    flush();
    render(() => <ModelPicker />);
    fireEvent.click(screen.getByRole('button'));
    flush();
    const menu = screen.getByRole('menu');

    // Focus starts in the search field; the first arrow press is what moves it onto a row.
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'ArrowDown' });
    flush();
    await waitFor(() => expect(screen.getByRole('menuitemradio', { name: 'GPT-5' })).toHaveFocus());
    fireEvent.keyDown(menu, { key: 'Home' });
    flush();
    await waitFor(() =>
      expect(screen.getByRole('menuitemradio', { name: 'Claude Opus 4' })).toHaveFocus(),
    );
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    flush();
    await waitFor(() => expect(screen.getByRole('menuitemradio', { name: 'GPT-5' })).toHaveFocus());
    fireEvent.keyDown(menu, { key: 'End' });
    flush();
    await waitFor(() =>
      expect(screen.getByRole('menuitemradio', { name: 'Gemini 3 Pro' })).toHaveFocus(),
    );
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    flush();
    await waitFor(() =>
      expect(screen.getByRole('menuitemradio', { name: 'Claude Opus 4' })).toHaveFocus(),
    );
  });

  // The whole point of the roving pattern: Tab must leave the menu, so only the active item is
  // tabbable and every other item is -1.
  it('keeps exactly one tabbable item', () => {
    mocked.__setSettings((draft) => {
      draft.models = MODELS;
      draft.model = null;
    });
    flush();
    render(() => <ModelPicker />);
    fireEvent.click(screen.getByRole('button'));
    flush();

    const tabbable = screen
      .getAllByRole('menuitemradio')
      .filter((i) => i.getAttribute('tabindex') === '0');
    expect(tabbable).toHaveLength(1);
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    mocked.__setSettings((draft) => {
      draft.models = MODELS;
      draft.model = null;
    });
    flush();
    render(() => <ModelPicker />);
    const t = screen.getByRole('button');
    fireEvent.click(t);
    flush();

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    flush();

    // Focus returns to the trigger IMMEDIATELY — it must not wait on the exit animation, or a
    // keyboard user is parked on a menu that is on its way out.
    await waitFor(() => expect(t).toHaveFocus());
    expect(screen.getByRole('menu').closest('.dz-modelpicker__popover')).toHaveClass('is-leaving');
    await vi.waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(mocked.switchModel).not.toHaveBeenCalled();
  });

  // The popover outlives the close by the length of its exit animation. Tab from the trigger in
  // that window would walk into the search field of a menu that is already gone, so the leaving
  // subtree is `inert`. jsdom has neither sequential focus navigation nor the `inert` IDL
  // attribute, so the attribute Solid writes is what gets asserted here.
  it('takes the leaving popover out of the tab order until it unmounts', async () => {
    mocked.__setSettings((draft) => {
      draft.models = MODELS;
      draft.model = null;
    });
    flush();
    render(() => <ModelPicker />);
    fireEvent.click(trigger());
    flush();
    await settle();
    const popover = screen.getByRole('menu').closest<HTMLElement>('.dz-modelpicker__popover');
    expect(popover).not.toHaveAttribute('inert');

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    flush();
    await settle();

    // Solid 2's `<Show>` recreates the leaving branch, so re-query the live popover instead of
    // holding the pre-close node. jsdom does not reflect `inert` to its IDL property, so assert
    // the attribute that Chrome also uses to take the subtree out of the tab order.
    const leaving = await waitFor(() => {
      const live = screen.getByRole('menu').closest<HTMLElement>('.dz-modelpicker__popover');
      if (!live) throw new Error('leaving popover not found');
      expect(live).toHaveAttribute('inert');
      return live;
    });
    fireEvent.keyDown(trigger(), { key: 'Tab' });
    flush();
    expect(leaving.contains(document.activeElement)).toBe(false);
    await vi.waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });

  it('opens on ArrowDown from the trigger', async () => {
    mocked.__setSettings((draft) => {
      draft.models = MODELS;
      draft.model = null;
    });
    flush();
    render(() => <ModelPicker />);

    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' });
    flush();
    await settle();
    await settle();

    expect(screen.getByRole('menu')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('menuitemradio', { name: 'Claude Opus 4' })).toHaveFocus(),
    );
  });

  it('opens on ArrowUp from the trigger with the last item active', async () => {
    mocked.__setSettings((draft) => {
      draft.models = MODELS;
      draft.model = null;
    });
    flush();
    render(() => <ModelPicker />);

    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowUp' });
    flush();
    await settle();
    await settle();

    await waitFor(() =>
      expect(screen.getByRole('menuitemradio', { name: 'Gemini 3 Pro' })).toHaveFocus(),
    );
  });
});

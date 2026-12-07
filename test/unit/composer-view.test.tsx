// Mounted Composer contract (#165). `composer.test.ts` covers the pure `isSubmitKey` predicate;
// this covers what only a real mount can show: the accessible names four e2e specs match, the
// single send/stop slot, the textarea keeping a name once the placeholder is gone, and the
// picked element actually reaching `send()`.
//
// The stores are mocked because Composer/ContextChip/ModelPicker read them directly (zero props,
// by design) and the real ones talk to `chrome.runtime`. Each factory builds the genuine Solid
// primitive it stands in for — the component only re-renders if `streaming`/`selector` are real
// signals.
import { fireEvent, render, screen } from '@solidjs/testing-library';
import type { Setter, StoreSetter } from 'solid-js';
import { flush } from 'solid-js';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { Composer } from '@/entrypoints/sidepanel/components/chat/Composer';
import * as chatStore from '@/entrypoints/sidepanel/stores/chat';
import * as focusStore from '@/entrypoints/sidepanel/stores/focus';
import * as settingsStore from '@/entrypoints/sidepanel/stores/settings';
import type { StableSelector } from '@/shared/messages';

vi.mock('@/entrypoints/sidepanel/stores/chat', async () => {
  const { createSignal } = await import('solid-js');
  const [streaming, setStreaming] = createSignal(false);
  return {
    streaming,
    send: vi.fn(async () => {}),
    stopTurn: vi.fn(async () => {}),
    __setStreaming: setStreaming,
  };
});

vi.mock('@/entrypoints/sidepanel/stores/focus', async () => {
  const { createSignal } = await import('solid-js');
  const [selector, setSelector] = createSignal<StableSelector | null>(null);
  const [pickerActive, setPickerActive] = createSignal(false);
  // `ElementRefs` (rendered by Composer) reads the multi-select half of the store too, and
  // derives its numbered chips through `orderedReferences`. Both are part of the store's real
  // surface, so the fake carries them rather than letting the component throw on `undefined()`.
  const [multiSelectors, setMultiSelectors] = createSignal<StableSelector[]>([]);
  // The `@` menu (#175) reads the session's recents and attaches through `mentionReference`.
  // Empty by default, so every assertion below sees the composer with no menu — which is also
  // the state a fresh panel is in.
  const [recentReferences, setRecentReferences] = createSignal<StableSelector[]>([]);
  return {
    selector,
    pickerActive,
    multiSelectors,
    recentReferences,
    mentionReference: vi.fn(async () => {}),
    orderedReferences: (pin: StableSelector | null, multi: StableSelector[]) =>
      pin ? [pin, ...multi] : multi,
    removeReference: vi.fn(),
    startPicker: vi.fn(async () => {}),
    stopPicker: vi.fn(async () => {}),
    disarmPicker: vi.fn(async () => {}),
    clearFocus: vi.fn(),
    __setSelector: setSelector,
    __setPickerActive: setPickerActive,
    __setMultiSelectors: setMultiSelectors,
    __setRecentReferences: setRecentReferences,
  };
});

vi.mock('@/entrypoints/sidepanel/stores/settings', async () => {
  const { createStore } = await import('solid-js');
  const [settings, setSettings] = createStore({
    model: null as string | null,
    models: [] as { id: string; name: string }[],
  });
  return { settings, switchModel: vi.fn(), __setSettings: setSettings };
});

const chat = chatStore as unknown as {
  send: Mock;
  stopTurn: Mock;
  __setStreaming: Setter<boolean>;
};
const focus = focusStore as unknown as {
  startPicker: Mock;
  disarmPicker: Mock;
  stopPicker: Mock;
  __setSelector: Setter<StableSelector | null>;
  __setPickerActive: Setter<boolean>;
};
const settings = settingsStore as unknown as {
  __setSettings: StoreSetter<{ model: string | null; models: { id: string; name: string }[] }>;
};

const PICKED: StableSelector = {
  strategy: 'id',
  value: '#cta',
  fragile: false,
};

const PLACEHOLDER = 'Tell the agent what to change…';

function input(): HTMLTextAreaElement {
  return screen.getByPlaceholderText(PLACEHOLDER) as HTMLTextAreaElement;
}

function type(text: string): void {
  fireEvent.input(input(), { target: { value: text } });
  // Solid 2 applies event-handler signal writes on the next flush, so assertions on the
  // rendered result must drain that write before reading the DOM.
  flush();
}

beforeEach(() => {
  chat.__setStreaming(false);
  focus.__setSelector(null);
  focus.__setPickerActive(false);
  settings.__setSettings((draft) => {
    draft.model = null;
    draft.models = [];
  });
  flush();
  chat.send.mockClear();
  chat.stopTurn.mockClear();
  focus.startPicker.mockClear();
  focus.disarmPicker.mockClear();
  focus.stopPicker.mockClear();
});

describe('Composer — accessible names', () => {
  // The regression guard for the defect this replaced: the placeholder WAS the only name, so the
  // field went nameless the moment anyone typed into it.
  it('keeps an accessible name on the textarea once it has content', () => {
    render(() => <Composer />);
    expect(input()).toHaveAccessibleName('Message the agent');

    type('make the hero bigger');

    expect(input()).toHaveValue('make the hero bigger');
    expect(input()).toHaveAccessibleName('Message the agent');
  });

  it('announces the keyboard shortcut as a description', () => {
    render(() => <Composer />);
    expect(input()).toHaveAccessibleDescription('Press Enter to send, Shift+Enter for a new line');
    expect(input()).toHaveAttribute('aria-keyshortcuts', 'Enter');
  });

  // `title` alone is a low-quality accessible name (WAI-ARIA APG) and unreachable without a
  // pointer; the attach control now carries a real label.
  it('names the attach control without relying on title', () => {
    render(() => <Composer />);
    const attach = screen.getByRole('button', { name: 'Pick an element to attach as context' });

    expect(attach).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(attach);
    expect(focus.startPicker).toHaveBeenCalledOnce();
  });

  // Pressed tracks the PICKER, not the pin. It used to stay pressed for as long as anything was
  // attached, which made an accent-filled button the composer's resting state — and now that
  // attached elements render as chips directly above the shell, it was saying the same thing
  // twice. Pressed now means exactly "the next click on the page will be captured".
  it('marks attach as pressed while the picker is armed, not merely while something is pinned', () => {
    render(() => <Composer />);
    const attach = () =>
      screen.getByRole('button', { name: 'Pick an element to attach as context' });

    focus.__setSelector(PICKED);
    flush();
    expect(attach()).toHaveAttribute('aria-pressed', 'false');

    focus.__setPickerActive(true);
    flush();
    expect(attach()).toHaveAttribute('aria-pressed', 'true');
  });

  // The bug this guards: the control RENDERED as a toggle (`aria-pressed` + `.is-active` both
  // track `pickerActive()`) while only ever arming, so pressing it again re-armed an already
  // armed picker. `aria-pressed="true"` on something that cannot be un-pressed is a defect for a
  // pointer user and a lie to a screen reader.
  it('disarms the picker when pressed while armed, and re-arms when pressed again', () => {
    render(() => <Composer />);
    const attach = () =>
      screen.getByRole('button', { name: 'Pick an element to attach as context' });

    fireEvent.click(attach());
    expect(focus.startPicker).toHaveBeenCalledOnce();

    focus.__setPickerActive(true);
    flush();
    fireEvent.click(attach());

    expect(focus.disarmPicker).toHaveBeenCalledOnce();
    expect(focus.startPicker).toHaveBeenCalledOnce(); // NOT re-armed
    // `stopPicker` is "Clear" — disarming must not delete the elements already attached.
    expect(focus.stopPicker).not.toHaveBeenCalled();

    focus.__setPickerActive(false);
    flush();
    expect(attach()).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(attach());
    expect(focus.startPicker).toHaveBeenCalledTimes(2);
  });
});

describe('Composer — send/stop is one slot', () => {
  it('disables Send for an empty draft and for whitespace only', () => {
    render(() => <Composer />);
    const send = screen.getByRole('button', { name: 'Send' });

    expect(send).toBeDisabled();
    type('   \n\t  ');
    expect(send).toBeDisabled();

    type('do the thing');
    expect(send).toBeEnabled();
  });

  it('swaps Send for Stop in the same slot while streaming — never both', () => {
    render(() => <Composer />);
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument();

    chat.__setStreaming(true);
    flush();

    // Exactly `Stop` — e2e scopes this to `.dz-composer` because the header toggle shares it.
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send' })).not.toBeInTheDocument();
  });

  it('keeps Stop enabled and dispatches stopTurn', () => {
    render(() => <Composer />);
    chat.__setStreaming(true);
    flush();
    const stop = screen.getByRole('button', { name: 'Stop' });

    expect(stop).toBeEnabled();
    fireEvent.click(stop);
    expect(chat.stopTurn).toHaveBeenCalledOnce();
    expect(chat.send).not.toHaveBeenCalled();
  });

  // C4: `disabled` would blur the field and drop focus on `<body>` mid-turn.
  it('never disables the textarea while a turn streams', () => {
    render(() => <Composer />);
    input().focus();
    chat.__setStreaming(true);
    flush();

    expect(input()).toBeEnabled();
    expect(input()).not.toHaveAttribute('readonly');
    expect(input()).toHaveFocus();
  });
});

describe('Composer — send dispatch', () => {
  it('sends the draft with no selector when nothing is pinned', () => {
    render(() => <Composer />);
    type('make it pop');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    // The 4th argument is the draft's attachments (#composer-attachments) — `undefined` here,
    // and asserted rather than ignored so an accidental empty array (which is NOT the same
    // message on the bus) cannot slip through.
    expect(chat.send).toHaveBeenCalledExactlyOnceWith(
      'make it pop',
      undefined,
      undefined,
      undefined,
    );
  });

  // C11 — the product's signature bug: "click an element, say make this bigger" used to reach
  // the agent with no target at all.
  it('passes the pinned element as the third argument to send()', () => {
    render(() => <Composer />);
    focus.__setSelector(PICKED);
    flush();
    type('make this bigger');

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(chat.send).toHaveBeenCalledExactlyOnceWith(
      'make this bigger',
      undefined,
      PICKED,
      undefined,
    );
  });

  it('sends on Enter and clears the draft', () => {
    render(() => <Composer />);
    type('ship it');
    fireEvent.keyDown(input(), { key: 'Enter' });
    flush();

    expect(chat.send).toHaveBeenCalledExactlyOnceWith('ship it', undefined, undefined, undefined);
    expect(input()).toHaveValue('');
  });

  // `send()` resolves `false` on a rejected send (a restarting worker, a guard refusal). The draft
  // was cleared on Enter, so without a restore the text was gone — and the attachment-only
  // fallback instruction went out on the retry instead of the user's words.
  it('restores the draft when the send is rejected', async () => {
    chat.send.mockResolvedValueOnce(false);
    render(() => <Composer />);
    type('make the hero red');
    fireEvent.keyDown(input(), { key: 'Enter' });
    flush();
    expect(input()).toHaveValue('');

    await vi.waitFor(() => expect(input()).toHaveValue('make the hero red'));
  });

  it('keeps what the user typed meanwhile over the rejected draft', async () => {
    let reject: (v: boolean) => void = () => {};
    chat.send.mockImplementationOnce(
      () =>
        new Promise<boolean>((r) => {
          reject = r;
        }),
    );
    render(() => <Composer />);
    type('first');
    fireEvent.keyDown(input(), { key: 'Enter' });
    type('second thought');
    reject(false);
    await Promise.resolve();
    await Promise.resolve();

    expect(input()).toHaveValue('second thought');
  });

  it('does not send on the Enter that commits an IME candidate', () => {
    render(() => <Composer />);
    type('日本語');
    fireEvent.keyDown(input(), { key: 'Enter', isComposing: true });

    expect(chat.send).not.toHaveBeenCalled();
    expect(input()).toHaveValue('日本語');
  });

  it('does not send on Shift+Enter', () => {
    render(() => <Composer />);
    type('line one');
    fireEvent.keyDown(input(), { key: 'Enter', shiftKey: true });

    expect(chat.send).not.toHaveBeenCalled();
  });
});

import { fireEvent, render, screen } from '@solidjs/testing-library';
import { createSignal, flush, onSettled, Show } from 'solid-js';
import { describe, expect, it, vi } from 'vitest';
import { AuthDialog } from '@/entrypoints/sidepanel/components/AuthDialog';
import type { McpServer } from '@/shared/messages';

// `role="dialog" aria-modal="true"` is a PROMISE to assistive tech: everything outside is inert.
// AuthDialog made it while moving no focus, trapping none, and answering no Escape — so focus
// stayed on the McpPanel button behind it and Tab walked into content ARIA had declared silent.
// This is the one panel screen where a credential is typed. `Onboarding.tsx` already implements the
// contract; these assert the same one, through roles and keyboard behavior only.

const server: McpServer = {
  id: 'ai-dev',
  label: 'ai-dev',
  url: 'https://mcp.example.com/sse',
  transport: 'http',
  authKind: 'apikey',
  enabled: true,
  status: 'disconnected',
  toolCount: 0,
  tools: [],
  writeTools: [],
  grantedTools: [],
};

/** Solid 2 runs user-effect APPLY phases on a microtask, not inside `flush()`: opening or closing
 *  the dialog schedules AuthDialog's focus effect, so assertions must wait for the scheduler. */
const settle = (): Promise<void> => new Promise<void>((resolve) => onSettled(() => resolve()));

/** Mount the dialog the way McpPanel does: from a button the user pressed, which is where focus
 *  has to return when the dialog closes. */
async function renderFromInvoker(onClose = vi.fn()): Promise<{
  invoker: HTMLElement;
  dialog: () => HTMLElement;
  onClose: ReturnType<typeof vi.fn>;
  close: () => Promise<void>;
}> {
  const [open, setOpen] = createSignal(false);
  render(() => (
    <>
      <button type="button">Authorize</button>
      <Show when={open()}>
        <AuthDialog
          server={server}
          onClose={() => {
            onClose();
            setOpen(false);
          }}
        />
      </Show>
    </>
  ));
  const invoker = screen.getByRole('button', { name: 'Authorize' });
  invoker.focus();
  setOpen(true);
  flush();
  await settle();
  return {
    invoker,
    dialog: () => screen.getByRole('dialog', { name: 'Authorize ai-dev' }),
    onClose,
    close: async () => {
      setOpen(false);
      flush();
      await settle();
    },
  };
}

describe('AuthDialog modal contract', () => {
  it('moves focus into the dialog on open', async () => {
    const { dialog } = await renderFromInvoker();
    expect(dialog()).toContainElement(document.activeElement as HTMLElement);
  });

  it('Escape closes it', async () => {
    const { dialog, onClose } = await renderFromInvoker();
    fireEvent.keyDown(dialog(), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Tab cycles within the dialog instead of leaving for inert content', async () => {
    const { dialog, invoker } = await renderFromInvoker();
    const ring = [
      ...dialog().querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])'),
    ];
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (!first || !last) throw new Error('dialog has no focusable content');

    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    expect(document.activeElement).not.toBe(invoker);

    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('returns focus to the button that opened it', async () => {
    const { invoker, close } = await renderFromInvoker();
    expect(document.activeElement).not.toBe(invoker);

    await close();

    expect(document.activeElement).toBe(invoker);
  });
});

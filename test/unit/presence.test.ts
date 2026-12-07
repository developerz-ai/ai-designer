import { createRoot, createSignal, flush } from 'solid-js';
import { describe, expect, it, vi } from 'vitest';
import { createPresence } from '@/entrypoints/sidepanel/components/presence';

// Exit animations for `<Show>`-mounted overlays. The contract that matters is asymmetric: OPEN
// must be synchronous (a menu that mounts a tick late loses the focus effect that runs on open —
// which is exactly how ModelPicker's open-focus broke when this was first written), while CLOSE
// deliberately lags so the leave animation has frames to run in.
//
// Solid 2: The createPresence function creates effects that need a persistent owner.
// Create the signal OUTSIDE createRoot so writes happen from test scope.

describe('createPresence', () => {
  it('mounts synchronously on open — no effect tick in between', () => {
    const [open, setOpen] = createSignal(false);
    let p!: ReturnType<typeof createPresence>;

    createRoot(() => {
      p = createPresence(open, 140);
    });

    // open starts as false
    expect(p.mounted()).toBe(false);

    // Write from OUTSIDE the root
    setOpen(true);
    flush(); // Flush effect queue so memo updates

    // Read in the same turn: `mounted` derives from `open` via memo
    expect(p.mounted()).toBe(true);
    expect(p.leaving()).toBe(false);
  });

  it('stays mounted and marks itself leaving for the exit window', () => {
    vi.useFakeTimers();
    try {
      const [open, setOpen] = createSignal(false);
      let p!: ReturnType<typeof createPresence>;

      createRoot(() => {
        p = createPresence(open, 140);
      });

      setOpen(true);
      flush();
      expect(p.mounted()).toBe(true);
      expect(p.leaving()).toBe(false);

      setOpen(false);
      flush();
      expect(p.leaving()).toBe(true);
      expect(p.mounted()).toBe(true);

      vi.advanceTimersByTime(139);
      flush();
      expect(p.mounted()).toBe(true);

      vi.advanceTimersByTime(2);
      flush();
      expect(p.leaving()).toBe(false);
      expect(p.mounted()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels the exit when reopened mid-animation', () => {
    vi.useFakeTimers();
    try {
      const [open, setOpen] = createSignal(false);
      let p!: ReturnType<typeof createPresence>;

      createRoot(() => {
        p = createPresence(open, 140);
      });

      setOpen(true);
      flush();
      setOpen(false);
      flush();
      setOpen(true);
      flush();
      expect(p.leaving()).toBe(false);

      vi.advanceTimersByTime(500);
      flush();
      expect(p.mounted()).toBe(true);
      expect(p.leaving()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never animates out of a state it was never in', () => {
    vi.useFakeTimers();
    try {
      const [open, setOpen] = createSignal(false);
      let p!: ReturnType<typeof createPresence>;

      createRoot(() => {
        p = createPresence(open, 140);
      });

      // A closed overlay whose state is re-asserted as closed must not flash `leaving` and mount
      // itself for 140ms — that would put an invisible node over the panel on every render.
      setOpen(false);
      flush();
      expect(p.leaving()).toBe(false);
      expect(p.mounted()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('drops its timer when the owner is disposed mid-exit', () => {
    vi.useFakeTimers();
    try {
      const [open, setOpen] = createSignal(true);
      let p!: ReturnType<typeof createPresence>;
      let disposeRoot!: () => void;

      createRoot((dispose) => {
        p = createPresence(open, 140);
        disposeRoot = dispose;
      });
      flush(); // Flush initial effect run

      setOpen(false);
      flush();
      expect(p.leaving()).toBe(true);

      const pending = vi.getTimerCount();
      expect(pending).toBeGreaterThan(0);

      disposeRoot?.();

      expect(vi.getTimerCount()).toBe(pending - 1);
    } finally {
      vi.useRealTimers();
    }
  });
});

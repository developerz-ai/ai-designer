import { createEffect, createMemo, createSignal, onCleanup } from 'solid-js';

// Exit animations for things that unmount.
//
// Every overlay in this panel is a `<Show when={open()}>`, so closing removes the node from the
// DOM on the same tick — there is no frame in which an exit transition could run, which is why
// menus and dialogs opened with a fade and vanished with a hard cut. CSS alone cannot fix that
// for a conditionally-rendered node: `@starting-style` + `allow-discrete` handles the enter and
// the `display` flip, but only for an element that stays in the tree.
//
// So: keep it mounted a little longer than the state says, and expose WHICH phase it is in so
// the stylesheet can pick an animation. One primitive, used by ModelPicker, ShipBar's send menu,
// the mention menu, Onboarding and AuthDialog — rather than five components each inventing a
// `setTimeout` and one of them leaking it.

/** How long a closing overlay stays mounted. Matches `--dz-motion-fast` (120ms) with a couple of
 *  frames of slack so the animation is never cut off mid-way on a busy frame. */
const EXIT_MS = 140;

export interface Presence {
  /** Whether the node should be in the DOM — true while open AND while animating out. */
  mounted: () => boolean;
  /** True only during the exit window, for the stylesheet to hang a leave animation on. */
  leaving: () => boolean;
}

/**
 * Keep a node mounted through its exit animation.
 *
 * @param open the component's own open state
 * @param exitMs how long to stay mounted after `open` goes false
 */
export function createPresence(open: () => boolean, exitMs: number = EXIT_MS): Presence {
  const isOpen = createMemo(() => open());
  // Derive leaving synchronously so closing cannot unmount before the effect's apply phase.
  const [expired, setExpired] = createSignal(true);
  const [mounted, setMounted] = createSignal(false);
  const leaving = createMemo(() => !isOpen() && !expired());
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Seed outside a tracking scope: `open` is the caller's signal, and a bare read here would
  // trigger Solid 2's strict-read-untracked diagnostic at the component boundary.
  let wasOpen = false;

  // Only `open()` is read while tracking; every write and the timer live in the apply phase.
  createEffect(isOpen, (isOpen) => {
    if (isOpen === wasOpen) return;
    wasOpen = isOpen;
    clearTimeout(timer);
    if (isOpen) {
      // Re-opening during the exit window cancels it, or the node unmounts out from under a menu
      // the user has just re-triggered.
      setExpired(false);
      setMounted(true);
      return;
    }
    timer = setTimeout(() => {
      setExpired(true);
      setMounted(false);
    }, exitMs);
  });

  // Unmounting the OWNER mid-exit (switching surfaces while a menu closes) would otherwise leave
  // the timer to fire against a disposed scope.
  onCleanup(() => clearTimeout(timer));

  // `isOpen` is a memo, not a component-owned accessor: hand callers a plain function so Solid's
  // strict-read-untracked diagnostic does not flag a reactive value read at a component boundary.
  // Only `mounted` and `leaving` are meant to be read in JSX.
  return { mounted: () => isOpen() || mounted(), leaving: () => leaving() };
}

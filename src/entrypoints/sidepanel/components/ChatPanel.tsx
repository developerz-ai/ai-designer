import { createMemo, onSettled, Show } from 'solid-js';
import {
  error,
  initChatStore,
  messages,
  send as sendMessage,
  streaming,
  usage,
} from '../stores/chat';
import { initFocusStore } from '../stores/focus';
import { initReadinessStore } from '../stores/readiness';
import { hydrate } from '../stores/settings';
import './ChatPanel.scss';
import { Composer } from './chat/Composer';
import { EmptyState } from './chat/EmptyState';
import { NewConversation } from './chat/NewConversation';
import type { Suggestion } from './chat/SuggestionChips';
import { Thread } from './chat/Thread';
import { DebugLogCopy } from './DebugLogCopy';
import { DebugLogView } from './DebugLogView';
import { ShipBar } from './ShipBar';
import { TaskTimeline } from './TaskTimeline';
import { UsageMeter } from './UsageMeter';

// The design conversation — pure composition, no business logic (CLAUDE.md "SolidJS + SRP").
// Wires the three stores its subtree renders: `stores/chat.ts` (thread + streaming, this
// component's own `messages`/`error`), `stores/focus.ts` (the picker pin `Composer`/`ContextChip`
// read) and `stores/readiness.ts` (the provider/model/MCP state `Composer`'s model picker and
// `ShipBar`'s "Send to…" reflect) — all three `init*` calls are idempotent, so wiring them here
// too keeps ChatPanel self-sufficient regardless of what else happens to be mounted (header,
// composer) rather than relying on a sibling to have called them first.
// Before any turn has run this session, `EmptyState` (with its `SuggestionChips`) takes the
// Thread's place; once a thread exists, `ShipBar` + `TaskTimeline` (07) sit at its foot — Download
// brief is always available once there's something to report, Ship/Send to… only act once a
// backend is connected (ShipBar's own gate). `Composer` owns the input, model quick-switch, and
// picker-attach affordance.
export function ChatPanel() {
  onSettled(() => {
    initChatStore();
    initFocusStore();
    initReadinessStore();
    // Chat is the DEFAULT tab, and until this ran the only caller of `hydrate` was SettingsPanel
    // — so on every fresh panel open `settings.model` was null and `settings.models` empty, and
    // Composer's model quick-switch rendered its "Model" fallback, greyed and unclickable, while
    // the readiness pill beside it said Ready with the model row green (readiness reads the SW's
    // own config, not this store). The panel claimed a model was configured and showed a dead
    // control that could not name it.
    void hydrate();
  });

  const hasThread = createMemo(() => messages().length > 0);

  function selectSuggestion(suggestion: Suggestion): void {
    // Same dispatch gate as Composer's `submit`: a double-clicked chip (or one clicked while a
    // turn streams) must not fire a second send — the SW would supersede the live turn. The store
    // guards too; gating here keeps even the RPC from firing.
    if (streaming()) return;
    void sendMessage(suggestion.prompt, suggestion.mode);
  }

  return (
    <div class="dz-chat">
      <Show when={hasThread()} fallback={<EmptyState onSelectSuggestion={selectSuggestion} />}>
        {/* The chat's only chrome: a slim toolbar over the thread. Only rendered once a thread
            exists — with an empty transcript there is nothing to start fresh FROM. */}
        <div class="dz-chat__toolbar">
          <NewConversation />
        </div>
        <Thread messages={messages()} />
        <TaskTimeline />
        <ShipBar />
        <UsageMeter usage={usage()} />
      </Show>

      {/* The debug-log buttons ride WITH the failure they explain: the moment something goes wrong
          is the moment a trace is worth copying (or reading), and the Settings→About instances are
          three clicks away from a user staring at this notice. */}
      <Show when={error()}>
        {(msg) => (
          <p class="dz-chat__error">
            {msg()}
            <DebugLogCopy />
            <DebugLogView />
          </p>
        )}
      </Show>

      <Composer />
    </div>
  );
}

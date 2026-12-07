import { createSignal, Show } from 'solid-js';
import { i18n } from '#i18n';
import { Icon } from '../Icon';
import type { IconName } from '../icon-registry';
import './ToolChip.scss';

// One tool call as a dev-legible, expandable chip — name, selector on expand
// (CLAUDE.md "SolidJS + SRP": presentational only, no business logic). The chat stream (11) only
// carries `tool`/`selector`/`kind` per call today (`stores/chat.ts` `ToolCallEntry`) — a single
// event fired once the tool has run, not a call/result pair — so `status` defaults to `'done'`;
// callers pass `'running'`/`'error'` once a richer per-call lifecycle lands. `summary` is an
// optional caller-supplied one-liner for the collapsed row (e.g. "extractIdentity -> 4 colors").
export type ToolChipStatus = 'running' | 'done' | 'error';

export interface ToolChipProps {
  tool: string;
  selector?: string;
  kind?: 'read' | 'act' | 'info';
  status?: ToolChipStatus;
  summary?: string;
}

const STATUS_ICON: Record<ToolChipStatus, IconName> = {
  running: 'spinner',
  done: 'check',
  error: 'warning',
};

const KIND_LABEL: Record<'read' | 'act' | 'info', string> = {
  read: i18n.t('toolChip.kind.read'),
  act: i18n.t('toolChip.kind.act'),
  info: i18n.t('toolChip.kind.info'),
};

/** Defaults an unset status to `'done'` — the chat store doesn't carry a per-call status yet
 *  (see the module comment above), so most callers pass nothing. Pure + exported so the
 *  rendering contract is unit-testable without mounting Solid. */
export function toolChipStatus(status?: ToolChipStatus): ToolChipStatus {
  return status ?? 'done';
}

/** The icon glyph for a given status — the chip's leading indicator. */
export function toolChipStatusIcon(status: ToolChipStatus): IconName {
  return STATUS_ICON[status];
}

/** The badge text for a given kind, or `undefined` when the call carries none.
 *
 *  Still real words even though the badge no longer shows on screen (ToolChip.scss hides it):
 *  this is what assistive tech reads for the row's kind, and dropping the text would leave the
 *  distinction carried by nothing at all. */
export function toolChipKindLabel(kind?: 'read' | 'act' | 'info'): string | undefined {
  return kind ? KIND_LABEL[kind] : undefined;
}

export function ToolChip(props: ToolChipProps) {
  const [expanded, setExpanded] = createSignal(false);
  const status = () => toolChipStatus(props.status);
  const expandable = () => Boolean(props.selector);

  return (
    <div
      class={{
        'dz-tool-chip': true,
        [`dz-tool-chip--${status()}`]: true,
        [`dz-tool-chip--${props.kind ?? 'info'}`]: true,
      }}
    >
      <button
        type="button"
        class="dz-tool-chip__row"
        disabled={!expandable()}
        aria-expanded={expanded() ? 'true' : 'false'}
        onClick={() => {
          setExpanded((v) => !v);
        }}
      >
        <Icon
          name={toolChipStatusIcon(status())}
          size="sm"
          spin={status() === 'running'}
          class="dz-tool-chip__status"
        />
        <code class="dz-tool-chip__name">{props.tool}</code>
        {/* Kind rides in the markup but not on the screen (visually-hidden in ToolChip.scss).
            "read"/"act"/"info" repeated down every row of a twelve-call run told the reader
            nothing they could act on and crowded the one thing that identifies the row — the
            tool name — into the middle of a wall of small print. Deleting it outright was not
            an option: it is the row's only textual kind, and a screen reader would lose it. */}
        <Show when={props.kind}>
          {(kind) => <span class="dz-tool-chip__kind">{toolChipKindLabel(kind())}</span>}
        </Show>
        {/* The summary is the row's only elastic column; when a call has none, an empty
            spacer takes the slack so the chevron stays pinned right and every row in a
            run keeps the same shape. */}
        <Show when={props.summary} fallback={<span class="dz-tool-chip__spacer" />}>
          {(summary) => <span class="dz-tool-chip__summary">{summary()}</span>}
        </Show>
        <Show when={expandable()}>
          <Icon
            name="chevronDown"
            size="sm"
            class={`dz-tool-chip__chevron${expanded() ? ' is-open' : ''}`}
          />
        </Show>
      </button>
      <Show when={expanded() && props.selector}>
        {(selector) => <code class="dz-tool-chip__detail">{selector()}</code>}
      </Show>
    </div>
  );
}

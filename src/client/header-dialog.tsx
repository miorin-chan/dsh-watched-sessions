/**
 * Independent right-side collapsed-sidebar header entry (`order: -60`) and centered
 * Modal dialog for watched sessions, coordinated via `@miorin/dsh-global-overlay`
 * and `@miorin/dsh-sidebar-anchors`.
 */
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceSnapshot, WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import { IconWarningOutlineRegular, Modal, StateDot, Tooltip, relativeTime, type StateDotState } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { OVERLAY_MODAL, OverlayOutlet, useOverlayOpen, type OverlayHandle } from '@miorin/dsh-global-overlay'
import { sessionActivity, type AttentionContext, type WaitingKind } from '@miorin/dsh-session-list/attention'
import { mainSessionId } from '@miorin/dsh-session-list/catalog'
import { useBlankHeaderAnchor, useSidebarCollapsed } from '@miorin/dsh-sidebar-anchors'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEventHandler, type ReactNode } from 'react'
import { createPortal } from '@miorin/dsh-client-micro-ui/portal'
import { useSessionRuntime } from './browser'
import type { NS, WatchedTranslate } from './labels'
import { formatDuration, runtimeElapsedMs, type RuntimeClient } from './runtime'
import { WatchModeOverlay } from './watch-mode-settings'
import { visibleWatchedIds, type OrderSaveFailure, type Watched } from './watched'
import { EyeIcon, OrderSaveNotice, WatchIcon } from './watched-area'

export const HEADER_ORDER = -60

export type SessionStatusSnapshot = AttentionContext['statuses']

export interface WatchedHeaderInjected {
  readonly dialog: OverlayHandle
  readonly openSession: (id: SessionId) => void
  readonly unwatchSession: (id: SessionId, title?: string) => void
  readonly runtime: RuntimeClient
  readonly workspaceT: PropsLocale<'workspace'>['t']
  readonly hooks: {
    readonly watched: Watched
    readonly watchMode: HostObservable<boolean>
  }
}

export type WatchedHeaderSlotProps = {
  readonly useSessions: PropsRuntime<'shell.overlay'>['useSessions']
  readonly useWorkspaces: PropsRuntime<'shell.overlay'>['useWorkspaces']
  readonly useSessionStatus?: SnapshotSelectorHook<SessionStatusSnapshot> | undefined
} & PropsLocale<typeof NS> & InjectFace<WatchedHeaderInjected>

const EMPTY_STATUSES: SessionStatusSnapshot = new Map()
const NOOP_SUBSCRIBE = (): (() => void) => () => {}
const DEFAULT_WORKSPACE_TITLE = 'default-workspace'

function useEmptyStatuses<Selected>(selector: (value: SessionStatusSnapshot) => Selected): Selected {
  useSyncExternalStore(NOOP_SUBSCRIBE, () => EMPTY_STATUSES, () => EMPTY_STATUSES)
  return selector(EMPTY_STATUSES)
}

const COMPACT_WAITING_KEY: Readonly<Record<WaitingKind, 'status.compact.approval' | 'status.compact.planReview' | 'status.compact.answer'>> = {
  approval: 'status.compact.approval',
  'plan-review': 'status.compact.planReview',
  question: 'status.compact.answer',
}

const RELATIVE_TIME_KEY = {
  now: 'timeNow',
  minutes: 'timeMinutes',
  hours: 'timeHours',
  days: 'timeDays',
  months: 'timeMonths',
  years: 'timeYears',
} as const

const PILL_CSS = `
.dsh-ws-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 28px;
  padding: 0 8px;
  border: 0.5px solid transparent;
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  -webkit-app-region: no-drag;
  transition: background-color 120ms ease, color 120ms ease;
}
.dsh-ws-pill[data-open='true'] {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
@media (hover: hover) {
  .dsh-ws-pill:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-primary);
  }
}
.dsh-ws-pill:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.dsh-ws-count { line-height: 1; }
.dsh-ws-warning { color: var(--dsw-alias-state-warn-primary); }
@media (prefers-reduced-motion: reduce) { .dsh-ws-pill { transition: none; } }
`

const DIALOG_CSS = `
.dsh-ws-dialog.dsh-ws-dialog {
  flex: none;
  gap: 0;
  width: min(680px, 100%);
  block-size: min(520px, 100%);
  padding: 0;
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
}
.dsh-ws-dialog-content,
.dsh-ws-dialog-content > :has(> .dsh-ws-dialog-body) {
  flex: 1;
  min-block-size: 0;
}
.dsh-ws-dialog-body {
  flex: 1;
  min-block-size: 0;
  padding: 8px 16px 16px;
  border-block-start: 0.5px solid var(--dsw-alias-border-l3);
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.dsh-ws-dialog-body:focus-visible {
  outline: var(--dsw-focus-ring-width, 1px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: -2px;
}
.dsh-ws-dialog > :last-child:not(.dsh-ws-dialog-content) {
  padding: 12px 24px 16px;
  border-block-start: 0.5px solid var(--dsw-alias-border-l3);
}
.dsh-ws-dialog-count {
  font-size: 12px;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-tertiary);
}
.dsh-ws-row-item {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  box-sizing: border-box;
  padding: 0 4px;
  border-radius: var(--dsw-radius-md, 9px);
}
.dsh-ws-row-item[data-current='true'] {
  background: var(--dsw-alias-interactive-bg-selected, var(--dsw-alias-interactive-bg-hover));
}
@media (hover: hover) {
  .dsh-ws-row-item:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.dsh-ws-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
  box-sizing: border-box;
  padding: 6px 4px;
  border: none;
  border-radius: var(--dsw-radius-md, 9px);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.dsh-ws-row:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: -2px;
}
.dsh-ws-row-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  flex: none;
}
.dsh-ws-row-body {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  gap: 1px;
}
.dsh-ws-row-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  line-height: 18px;
  color: var(--dsw-alias-label-primary);
}
.dsh-ws-row-workspace {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  line-height: 15px;
  color: var(--dsw-alias-label-tertiary);
}
.dsh-ws-row-meta {
  flex: none;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.dsh-ws-row-meta[data-state='warning'] {
  color: var(--dsw-alias-state-warn-label, var(--dsw-alias-state-warn-primary));
}
.dsh-ws-unwatch-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  color: var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary));
  cursor: pointer;
  flex: none;
  transition: background-color 120ms ease, color 120ms ease;
}
@media (hover: hover) {
  .dsh-ws-unwatch-btn:hover {
    background: var(--dsw-alias-interactive-bg-active, var(--dsw-alias-interactive-bg-hover));
    color: var(--dsw-alias-label-primary);
  }
}
.dsh-ws-unwatch-btn:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: -1px;
}
.dsh-ws-dialog-empty {
  margin: 0;
  padding: 12px 8px;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-tertiary);
}
@media (max-width: 640px) {
  .dsh-ws-dialog.dsh-ws-dialog { width: 100%; block-size: 100%; }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-ws-unwatch-btn { transition: none; }
}
`

function toMillis(value: unknown): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 0
    return value < 1e12 ? value * 1000 : value
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

function resolveWorkspaceName(workspace: Pick<WorkspaceView, 'title' | 'path'>, defaultWorkspaceName: string): string | undefined {
  if (typeof workspace.title === 'string' && workspace.title.trim() !== '') {
    const trimmed = workspace.title.trim()
    return trimmed === DEFAULT_WORKSPACE_TITLE && defaultWorkspaceName !== '' ? defaultWorkspaceName : trimmed
  }
  if (typeof workspace.path !== 'string') return undefined
  const parts = workspace.path.split(/[\\/]/).filter(Boolean)
  return parts.length === 0 ? undefined : parts[parts.length - 1]
}

function formatRelativeStamp(updatedAt: number, now: number, t: PropsLocale<typeof NS>['t']): string {
  if (updatedAt <= 0) return ''
  const bucket = typeof relativeTime === 'function' ? relativeTime(updatedAt, now) : { unit: 'now' as const, n: 0 }
  return t(RELATIVE_TIME_KEY[bucket.unit], bucket.unit === 'now' ? undefined : { n: bucket.n })
}

export interface WatchedDialogItem {
  readonly id: SessionId
  readonly title: string
  readonly blank: boolean
  readonly updatedAt: number
  readonly dotState?: StateDotState
  readonly waitingKind?: WaitingKind
  readonly workspaceName?: string
}

function WatchedDialogRuntime({
  sessionId, runtime, useSessions, useSessionStatus, t,
}: {
  readonly sessionId: SessionId
  readonly runtime: RuntimeClient
  readonly useSessions: PropsRuntime<'shell.overlay'>['useSessions']
  readonly useSessionStatus: SnapshotSelectorHook<SessionStatusSnapshot>
  readonly t: WatchedTranslate
}): ReactNode {
  const { entry, now } = useSessionRuntime({
    sessionId,
    runtime,
    useSessions,
    useSessionStatus: useSessionStatus as Parameters<typeof useSessionRuntime>[0]['useSessionStatus'],
  })
  const text = entry?.status === 'ready'
    ? formatDuration(runtimeElapsedMs(entry, now), t)
    : entry?.status === 'error'
      ? '—'
      : '…'
  return <span className="dsh-ws-row-meta" data-dsh-watch-runtime="">{text}</span>
}

function useWatchedCount(props: Pick<WatchedHeaderSlotProps, 'useSessions' | 'useWorkspaces' | 'useWatched' | 'useWatchMode'>) {
  const sessions = props.useSessions((state: SessionListState) => state)
  const workspaces = props.useWorkspaces((state: WorkspaceSnapshot) => state)
  const watchedIds = props.useWatched(state => state.ids)
  const unsaved = props.useWatched(state => !!state.saveFailure)
  const watchMode = props.useWatchMode(value => value)
  const count = useMemo(
    () => visibleWatchedIds(sessions, workspaces?.archivedSessionIds ?? [], watchedIds, workspaces?.deletingSessionIds ?? []).length,
    [sessions, workspaces, watchedIds],
  )
  return { count, watchMode, unsaved }
}

function WatchedHeaderButton({
  count, watchMode, unsaved, dialog, t,
}: {
  readonly count: number
  readonly watchMode: boolean
  readonly unsaved: boolean
  readonly dialog: OverlayHandle
  readonly t: PropsLocale<typeof NS>['t']
}): ReactNode {
  const open = useOverlayOpen(dialog)
  if (count === 0 && !unsaved) return null
  const title = t(watchMode ? 'watchSection' : 'section')
  const summary = t('pillTooltip', { title, n: count })
  const tooltip = unsaved ? `${summary} · ${t('orderNotSaved')}` : summary
  return (
    <>
      <style>{PILL_CSS}</style>
      <Tooltip label={tooltip} side="bottom" delayMs={500} disabled={open} portal>
        <button
          type="button"
          className="dsh-ws-pill"
          data-dsh-watched-sessions-pill=""
          data-open={open || undefined}
          aria-label={tooltip}
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => { dialog.toggle() }}
        >
          {watchMode ? <WatchIcon size={13} /> : <EyeIcon size={13} />}
          <span className="dsh-ws-count">{count}</span>
          {unsaved && <IconWarningOutlineRegular className="dsh-ws-warning" size={14} aria-hidden="true" />}
        </button>
      </Tooltip>
    </>
  )
}

function LiveWatchedHeaderPill(props: WatchedHeaderSlotProps): ReactNode {
  const state = useWatchedCount(props)
  return <WatchedHeaderButton {...state} dialog={props.dialog} t={props.t} />
}

/** Right-side collapsed-sidebar entry inside `conversation.session.header.utilities` (`order: -60`). */
export function WatchedHeaderPill(props: WatchedHeaderSlotProps): ReactNode {
  const probeRef = useRef<HTMLSpanElement>(null)
  const collapsed = useSidebarCollapsed(probeRef)
  return (
    <>
      <span ref={probeRef} hidden />
      {collapsed && <LiveWatchedHeaderPill {...props} />}
    </>
  )
}

function BlankWatchedHeaderPill(props: WatchedHeaderSlotProps): ReactNode {
  const state = useWatchedCount(props)
  const target = useBlankHeaderAnchor(state.count > 0 || state.unsaved, {
    order: HEADER_ORDER,
    attr: 'data-dsh-watched-sessions-blank',
  })
  if (target === null) return null
  return createPortal(<WatchedHeaderButton {...state} dialog={props.dialog} t={props.t} />, target)
}

export interface WatchedDialogProps {
  readonly dialog: OverlayHandle
  readonly items: readonly WatchedDialogItem[]
  readonly watchMode: boolean
  readonly currentSessionId: SessionId | undefined
  readonly t: PropsLocale<typeof NS>['t']
  readonly workspaceT: PropsLocale<'workspace'>['t']
  readonly onOpenSession: (id: SessionId) => void
  readonly onUnwatch: (id: SessionId, title?: string) => void
  readonly saveFailure?: OrderSaveFailure
  readonly runtime?: RuntimeClient
  readonly useSessions?: PropsRuntime<'shell.overlay'>['useSessions']
  readonly useSessionStatus?: SnapshotSelectorHook<SessionStatusSnapshot>
}

export function WatchedDialog({
  dialog, items, watchMode, currentSessionId, t, workspaceT, onOpenSession, onUnwatch,
  saveFailure, runtime, useSessions, useSessionStatus,
}: WatchedDialogProps): ReactNode {
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000)
    return () => window.clearInterval(timer)
  }, [])

  const handleListKeyDown: KeyboardEventHandler<HTMLDivElement> = (event) => {
    if (event.defaultPrevented || event.nativeEvent?.isComposing || event.keyCode === 229
      || event.ctrlKey || event.altKey || event.metaKey) return
    const list = event.currentTarget
    const rows = [...list.querySelectorAll<HTMLButtonElement>('[data-dsh-ws-row]')]
    if (rows.length === 0) return
    const activeEl = list.ownerDocument.activeElement
    const activeRow = (activeEl?.closest('.dsh-ws-row-item')?.querySelector('[data-dsh-ws-row]') ?? activeEl) as HTMLButtonElement | null
    const index = activeRow !== null ? rows.indexOf(activeRow) : -1
    const last = rows.length - 1
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? last
      : event.key === 'ArrowDown' ? (index < 0 ? 0 : Math.min(last, index + 1))
      : event.key === 'ArrowUp' ? (index < 0 ? last : Math.max(0, index - 1))
      : -1
    const row = rows[next]
    if (!row) return
    event.preventDefault()
    row.focus({ preventScroll: true })
    const top = list.getBoundingClientRect().top + list.clientTop
    const bottom = top + list.clientHeight
    const bounds = row.getBoundingClientRect()
    if (bounds.top < top) list.scrollTop += bounds.top - top
    else if (bounds.bottom > bottom) list.scrollTop += bounds.bottom - bottom
  }

  const title = t(watchMode ? 'watchSection' : 'section')
  const unwatchLabel = t(watchMode ? 'watchUnwatch' : 'unwatch')
  const canShowRuntime = watchMode && runtime !== undefined && useSessions !== undefined && useSessionStatus !== undefined

  return (
    <Modal
      open
      onClose={() => { dialog.close() }}
      title={title}
      closeLabel={t('dialogClose')}
      shortcutModal={OVERLAY_MODAL}
      className="dsh-ws-dialog"
      contentClassName="dsh-ws-dialog-content"
      footer={(
        <span className="dsh-ws-dialog-count" role="status">
          {t(items.length === 1 ? 'dialogCountOne' : 'dialogCountOther', { n: items.length })}
        </span>
      )}
    >
      <style>{DIALOG_CSS}</style>
      {saveFailure && <OrderSaveNotice label={t} {...saveFailure} />}
      <div
        className="dsh-ws-dialog-body"
        data-dsh-watched-sessions-dialog=""
        role="group"
        aria-label={title}
        tabIndex={0}
        data-modal-autofocus
        onKeyDown={handleListKeyDown}
      >
        {items.length === 0 ? (
          <p className="dsh-ws-dialog-empty" role="status">{t(watchMode ? 'watchDialogEmpty' : 'dialogEmpty')}</p>
        ) : (
          items.map(item => {
            const sessionTitle = item.blank ? workspaceT('session.new') : (item.title !== '' ? item.title : workspaceT('session.untitled'))
            const current = item.id === currentSessionId
            const waitingMeta = item.waitingKind !== undefined ? workspaceT(COMPACT_WAITING_KEY[item.waitingKind]) : undefined
            const stamp = waitingMeta === undefined && !canShowRuntime ? formatRelativeStamp(item.updatedAt, now, t) : ''
            return (
              <div
                key={item.id}
                className="dsh-ws-row-item"
                data-dsh-ws-row-item=""
                data-current={current || undefined}
              >
                <button
                  type="button"
                  className="dsh-ws-row"
                  data-dsh-ws-row=""
                  data-current={current || undefined}
                  title={item.workspaceName ? `${sessionTitle} · ${item.workspaceName}` : sessionTitle}
                  onClick={() => {
                    onOpenSession(item.id)
                    dialog.close()
                  }}
                >
                  <span className="dsh-ws-row-dot" aria-hidden="true">
                    {item.dotState !== undefined && <StateDot state={item.dotState} size={12} />}
                  </span>
                  <span className="dsh-ws-row-body">
                    <span className="dsh-ws-row-title">{sessionTitle}</span>
                    {item.workspaceName !== undefined && (
                      <span className="dsh-ws-row-workspace">{item.workspaceName}</span>
                    )}
                  </span>
                  {waitingMeta !== undefined ? (
                    <span className="dsh-ws-row-meta" data-state="warning">{waitingMeta}</span>
                  ) : canShowRuntime ? (
                    <WatchedDialogRuntime
                      sessionId={item.id}
                      runtime={runtime}
                      useSessions={useSessions}
                      useSessionStatus={useSessionStatus}
                      t={t as WatchedTranslate}
                    />
                  ) : stamp !== '' ? (
                    <span className="dsh-ws-row-meta">{stamp}</span>
                  ) : null}
                </button>
                <Tooltip label={unwatchLabel} side="top" delayMs={300} portal>
                  <button
                    type="button"
                    className="dsh-ws-unwatch-btn"
                    data-dsh-ws-unwatch={item.id}
                    aria-label={unwatchLabel}
                    onClick={() => { onUnwatch(item.id, sessionTitle) }}
                  >
                    {watchMode ? <WatchIcon off size={12} /> : <EyeIcon off size={12} />}
                  </button>
                </Tooltip>
              </div>
            )
          })
        )}
      </div>
    </Modal>
  )
}

function LiveWatchedDialog(props: WatchedHeaderSlotProps): ReactNode {
  const sessions = props.useSessions((state: SessionListState) => state)
  const selectStatuses: SnapshotSelectorHook<SessionStatusSnapshot> = typeof props.useSessionStatus === 'function'
    ? props.useSessionStatus
    : useEmptyStatuses
  const statuses = selectStatuses((state: SessionStatusSnapshot) => state)
  const workspaces = props.useWorkspaces((state: WorkspaceSnapshot) => state)
  const watchedIds = props.useWatched(state => state.ids)
  const saveFailure = props.useWatched(state => state.saveFailure)
  const watchMode = props.useWatchMode(value => value)

  const defaultWorkspaceName = useMemo(() => {
    const translated = props.workspaceT('workspace.defaultName')
    return translated !== 'workspace.defaultName' ? translated : ''
  }, [props.workspaceT])

  const items = useMemo((): readonly WatchedDialogItem[] => {
    const visible = visibleWatchedIds(sessions, workspaces?.archivedSessionIds ?? [], watchedIds, workspaces?.deletingSessionIds ?? [])
    const workspaceBySession = new Map<string, string>()
    for (const item of workspaces?.items ?? []) {
      const name = resolveWorkspaceName(item, defaultWorkspaceName)
      if (name === undefined || !Array.isArray(item.sessionIds)) continue
      for (const sessionId of item.sessionIds) {
        if (!workspaceBySession.has(sessionId)) workspaceBySession.set(sessionId, name)
      }
    }
    const statusMap: SessionStatusSnapshot = statuses ?? EMPTY_STATUSES
    return visible.flatMap(id => {
      const session = sessions?.byId?.[id]
      if (session === undefined) return []
      const activity = sessionActivity(id, sessions, statusMap)
      const dotState: StateDotState | undefined = activity.waiting !== undefined ? 'warning'
        : activity.running ? 'ongoing'
        : activity.unread ? 'done'
        : undefined
      return [{
        id,
        title: typeof session.title === 'string' ? session.title : '',
        blank: Boolean(session.blank),
        updatedAt: toMillis(session.updatedAt),
        ...(dotState !== undefined ? { dotState } : {}),
        ...(activity.waiting !== undefined ? { waitingKind: activity.waiting } : {}),
        ...(workspaceBySession.has(id) ? { workspaceName: workspaceBySession.get(id) } : {}),
      }]
    })
  }, [sessions, statuses, workspaces, watchedIds, defaultWorkspaceName])

  const currentSessionId = useMemo(() => mainSessionId(sessions?.byId), [sessions])

  return (
    <WatchedDialog
      dialog={props.dialog}
      items={items}
      watchMode={watchMode}
      currentSessionId={currentSessionId}
      t={props.t}
      workspaceT={props.workspaceT}
      onOpenSession={props.openSession}
      onUnwatch={props.unwatchSession}
      saveFailure={saveFailure}
      runtime={props.runtime}
      useSessions={props.useSessions}
      useSessionStatus={selectStatuses}
    />
  )
}

/** Combined shell overlay: watch-mode icon CSS, blank-Hero header anchor, and centered watched modal. */
export function WatchedShellOverlay(props: WatchedHeaderSlotProps): ReactNode {
  const collapsed = useSidebarCollapsed()
  return (
    <>
      <WatchModeOverlay useWatchMode={props.useWatchMode} />
      {collapsed && <BlankWatchedHeaderPill {...props} />}
      <OverlayOutlet overlay={props.dialog}>
        <LiveWatchedDialog {...props} />
      </OverlayOutlet>
    </>
  )
}

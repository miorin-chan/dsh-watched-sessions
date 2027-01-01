import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { SectionInput, SectionState } from '@miorin/dsh-session-list'
// @deepseek-ai/dsh-client-ui-workspace 0.3.0-rc.4, src/client/tree.ts and src/client/rows/Rows.module.css.
import { deriveFlat, owningGroupKey } from '@deepseek-ai/dsh-client-ui-workspace/src/client/tree.ts'
import css from '@deepseek-ai/dsh-client-ui-workspace/src/client/rows/Rows.module.css'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import clsx from 'clsx'
import type { WatchedTranslate } from './labels'
import { formatDuration, runtimeElapsedMs, type RuntimeClient, type SessionRuntimeEntry } from './runtime'
import watchedCss from './watched.module.css'
import { needsAttention } from '@miorin/dsh-session-list/attention'
import type { DraftSource } from '@miorin/dsh-session-list/drafts'
import { useSidebarCollapsed } from '@miorin/dsh-sidebar-anchors'
import { useWatchDrag } from './drag'
import type { WatchMode } from './watch-mode'
import { canWatch, visibleWatchedIds, type Watched } from './watched'
import { OrderSaveNotice, WatchedArea, WatchedReturnTarget, returnDropHandlers, watchedReturnClass } from './watched-area'

type SessionRuntimeHookProps = {
  sessionId: SessionId
  runtime: RuntimeClient
  useSessions: SectionInput['useSessions']
  useSessionStatus: SectionInput['useSessionStatus']
  labelWatched: WatchedTranslate
}

export function useSessionRuntime({
  sessionId, runtime, useSessions, useSessionStatus,
}: Omit<SessionRuntimeHookProps, 'labelWatched'>): { entry: SessionRuntimeEntry | undefined; now: number } {
  const summary = useSessions(state => state.byId[sessionId])
  const liveStatus = useSessionStatus(statuses => statuses.get(sessionId))
  const updatedAt = summary?.updatedAt ?? 0
  const running = liveStatus?.running ?? summary?.running ?? false
  const unread = liveStatus?.completionUnread ?? false
  const blank = summary?.blank ?? false
  const signature = `${updatedAt}:${running ? 1 : 0}:${unread ? 1 : 0}`

  useEffect(() => {
    if (blank) return
    return runtime.track(sessionId, signature, running)
  }, [blank, running, runtime, sessionId, signature])

  const entry = useSyncExternalStore(runtime.subscribe, () => runtime.getEntry(sessionId))
  const live = entry?.status === 'ready' && entry.runningSince !== null
  const subscribeClock = useCallback(
    (listener: () => void) => (live ? runtime.subscribeClock(listener) : () => {}),
    [live, runtime],
  )
  const now = useSyncExternalStore(subscribeClock, runtime.getNow)
  return { entry, now }
}

function SessionRuntimeBadge(props: SessionRuntimeHookProps) {
  const { entry, now } = useSessionRuntime(props)
  const text = entry?.status === 'ready'
    ? formatDuration(runtimeElapsedMs(entry, now), props.labelWatched)
    : entry?.status === 'error'
      ? '—'
      : '…'
  return (
    <span className={clsx(css.time, watchedCss.runtimeTime)} data-dsh-watch-runtime="">
      {text}
    </span>
  )
}

function SessionHoverRuntime(props: SessionRuntimeHookProps) {
  const { entry, now } = useSessionRuntime(props)
  if (entry?.status !== 'ready') return null
  const duration = formatDuration(runtimeElapsedMs(entry, now), props.labelWatched)
  return (
    <div className={clsx(css.hoverTime, watchedCss.hoverRuntime)} data-dsh-watch-hover-runtime="">
      {props.labelWatched('totalRuntime', { duration })}
    </div>
  )
}

/** Preserve the host's actions, marks and hover extensions alongside the optional watch timer. */
export function renderWatchedRow(
  { renderSlot, useSessionStatus, useSessions }: Pick<SectionInput, 'renderSlot' | 'useSessionStatus' | 'useSessions'>,
  runtime: RuntimeClient, labelWatched: WatchedTranslate, watchMode: boolean,
): SectionInput['renderSlot'] {
  return (name, owner, options) => {
    const original = renderSlot(name, owner, options)
    if (!watchMode || (name !== 'sidebar.session.row.trailing' && name !== 'sidebar.session.row.hover')
      || !('sessionId' in owner) || typeof owner.sessionId !== 'string') return original
    const RuntimeMark = name === 'sidebar.session.row.trailing' ? SessionRuntimeBadge : SessionHoverRuntime
    return <>{original}<RuntimeMark sessionId={owner.sessionId as SessionId} runtime={runtime}
      useSessions={useSessions} useSessionStatus={useSessionStatus} labelWatched={labelWatched} /></>
  }
}

function SidebarOrderNotice(props: Parameters<typeof OrderSaveNotice>[0]) {
  return useSidebarCollapsed() ? null : <OrderSaveNotice {...props} />
}

export function createWatchedSection(
  watched: Watched, watchMode: WatchMode, watchedDrafts: DraftSource, runtime: RuntimeClient, labelWatched: WatchedTranslate,
) {
  function useSection(input: SectionInput): SectionState {
    const {
      enabled, browserRef, searchRoot, wsPlusRef, workspaces, list, rowState, currentId: watchedCurrentId,
      renderSlot, renderFactorySlot, useContextMenu, useContextMenuOpener, useSessionAccess, useSessions,
      useSessionStatus, home, t, open, requestSessionRename,
    } = input
    const { archivedSessionIds, deletingSessionIds, pinnedSessionIds } = rowState
    const watchModeEnabled = useSyncExternalStore(watchMode.subscribe, watchMode.getSnapshot)
    const { ids, view: watchedView, menuMove, saveFailure } = useSyncExternalStore(watched.subscribe, watched.getSnapshot)
    const previousMenuMove = useRef(menuMove)
    const drafts = useSyncExternalStore(watchedDrafts.subscribe, watchedDrafts.getSnapshot)
    const statuses = useSessionStatus(value => value)
    const watchedIds = useMemo(() => enabled ? visibleWatchedIds(list, archivedSessionIds, ids, deletingSessionIds) : [],
      [enabled, list, archivedSessionIds, deletingSessionIds, ids])
    const excluded = useMemo(() => new Set(watchedIds), [watchedIds])
    const watchedRows = useMemo(() => {
      if (!watchedIds.length) return []
      const nodes = new Map(deriveFlat(list, watchedIds, rowState, statuses).map(row => [row.id, row]))
      return watchedIds.flatMap(id => nodes.get(id) ?? [])
    }, [list, rowState, statuses, watchedIds])
    const watchedAttention = useMemo(() => {
      const context = { list, statuses, pinned: new Set(pinnedSessionIds), current: watchedCurrentId, drafts }
      return new Set(watchedIds.filter(id => needsAttention(id, context)))
    }, [list, statuses, pinnedSessionIds, watchedCurrentId, drafts, watchedIds])
    const watchDrag = useWatchDrag(enabled, watched, id => canWatch(list, archivedSessionIds, id, deletingSessionIds))
    const renderRow = useMemo(() => renderWatchedRow(
      { renderSlot, useSessionStatus, useSessions }, runtime, labelWatched, watchModeEnabled,
    ), [renderSlot, useSessionStatus, useSessions, watchModeEnabled])

    // The old row can unmount before the native menu restores its trigger's focus.
    useEffect(() => {
      const previous = previousMenuMove.current
      previousMenuMove.current = menuMove
      const browser = browserRef.current
      if (menuMove === undefined || menuMove === previous || browser === null || !enabled) return
      const document = browser.ownerDocument
      const oldFocus = document.activeElement
      const frame = requestAnimationFrame(() => {
        const focus = document.activeElement
        if (focus !== document.body && focus !== oldFocus) return
        const { id, to } = menuMove
        const region = to === 'top' ? '[data-dsh-watched-sessions-area]' : '[data-sidebar-list-area]'
        const row = browser.querySelector<HTMLElement>(`${region} [data-row-key="session:${CSS.escape(id)}"]`)
        const workspace = owningGroupKey(workspaces, id)
        const parentMenu = to === 'list' && browser.querySelector<HTMLElement>(
          `[data-row-key="workspace:${CSS.escape(workspace)}"] button[data-context-menu-trigger]`,
        )
        const headerFallback = searchRoot.current?.querySelector('button') ?? wsPlusRef.current
        const target = row ?? (parentMenu || undefined) ?? headerFallback
        target?.focus()
      })
      return () => { cancelAnimationFrame(frame) }
    }, [menuMove, enabled, workspaces])

    return {
      excluded, includes: id => ids.includes(id), drag: watchDrag,
      listProps: { className: watchedReturnClass(watchDrag), ...returnDropHandlers(watchDrag) },
      returnTarget: enabled && <WatchedReturnTarget drag={watchDrag} label={labelWatched} watchMode={watchModeEnabled} />,
      content: <>
          <span role="status" className={watchedCss.liveStatus}>
            {menuMove && `${menuMove.title || t('session.untitled')}. ${labelWatched(menuMove.to === 'top' ? (watchModeEnabled ? 'watchWatched' : 'watched') : 'returned')}`}
          </span>
          {saveFailure && <SidebarOrderNotice label={labelWatched} {...saveFailure} />}
          {enabled && (
            <WatchedArea
              rows={watchedRows}
              view={watchedView}
              attention={watchedAttention}
              onCycleView={watched.cycleView}
              drag={watchDrag}
              label={labelWatched}
              currentId={watchedCurrentId}
              watchMode={watchModeEnabled}
              onOpen={open}
              onRenameRequest={requestSessionRename}
              renderSlot={renderRow}
              renderFactorySlot={renderFactorySlot}
              useContextMenu={useContextMenu}
              useContextMenuOpener={useContextMenuOpener}
              useSessionAccess={useSessionAccess}
              home={home}
              t={t}
            />
          )}
      </>,
    }
  }
  return { watched, watchMode, watchedDrafts, runtime, useSection }
}

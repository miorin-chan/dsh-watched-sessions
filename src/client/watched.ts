import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ConfigForm } from '@deepseek-ai/dsh-client-ui-settings/client'
import { createProfilePreferences } from '@miorin/dsh-client-preferences/profile'
import { resolveLocalStorage, type StorageOption } from '@miorin/dsh-client-preferences'
import { isListedSession } from '@miorin/dsh-session-list/catalog'
import { NEXT_LIST_VIEW, isListView, type ListView } from '@miorin/dsh-session-list/preferences'

export const STORAGE_KEY = 'dsh.watched-sessions.v1'
export const DEFAULT_VIEW_STORAGE_KEY = 'dsh.watched-sessions.default-view.v1'

export type WatchLanding = { id: SessionId; half: 'before' | 'after' }

export type WatchedView = ListView

export interface MenuMove {
  id: SessionId
  to: 'top' | 'list'
  title: string
}

export interface OrderSaveFailure {
  retries: number
  retry: () => void
}

interface WatchedSnapshot {
  ids: readonly SessionId[]
  saveFailure?: OrderSaveFailure
  view: WatchedView
  menuMove?: MenuMove
}

export function canWatch(
  list: SessionListState,
  archived: readonly SessionId[],
  id: SessionId,
  deleting: readonly SessionId[] = [],
): boolean {
  const session = list.byId[id]
  return session?.id === id && isListedSession(session) && !archived.includes(id) && !deleting.includes(id)
}

export function visibleWatchedIds(
  list: SessionListState,
  archived: readonly SessionId[],
  ids: readonly SessionId[],
  deleting: readonly SessionId[] = [],
) {
  return ids.filter(id => canWatch(list, archived, id, deleting))
}

/** The destination is expressed in terms of a visible row, independently of hidden sessions. */
export function moveWatched(
  ids: readonly SessionId[], id: SessionId, landing?: WatchLanding,
): readonly SessionId[] {
  if (landing?.id === id) return ids
  const next = ids.filter(watched => watched !== id)
  const anchor = landing === undefined ? -1 : next.indexOf(landing.id)
  const index = anchor < 0 ? next.length : anchor + (landing?.half === 'after' ? 1 : 0)
  next.splice(index, 0, id)
  return next
}

function sameIds(a: readonly SessionId[], b: readonly SessionId[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i])
}

function decodeIds(value: string | null): readonly SessionId[] {
  if (value === null) return []
  try {
    const items: unknown = JSON.parse(value)
    if (Array.isArray(items)) {
      return [...new Set(items.filter((item): item is SessionId => typeof item === 'string' && item.length > 0))]
    }
  } catch {
    // A stale view preference can be replaced by the next change.
  }
  return []
}

export function createWatched(storage: StorageOption, form: ConfigForm<{ view: WatchedView }>) {
  let snapshot: WatchedSnapshot = { ids: [], view: 'all' }
  const listeners = new Set<() => void>()

  function read(): readonly SessionId[] {
    // A storage event or the next edit must not undo unsaved changes on this page.
    if (snapshot.saveFailure) return snapshot.ids
    try {
      const listStorage = resolveLocalStorage(storage ?? null)
      return listStorage === undefined ? snapshot.ids : decodeIds(listStorage.getItem(STORAGE_KEY))
    } catch {
      return snapshot.ids
    }
  }

  function publish(next: WatchedSnapshot): void {
    if (sameIds(next.ids, snapshot.ids) && next.saveFailure === snapshot.saveFailure
      && next.view === snapshot.view && next.menuMove === snapshot.menuMove) return
    snapshot = next
    for (const listener of listeners) listener()
  }

  function save(ids: readonly SessionId[], retries = 0): OrderSaveFailure | undefined {
    const listStorage = resolveLocalStorage(storage ?? null)
    if (!listStorage) return { retries, retry: retrySave }
    try {
      listStorage.setItem(STORAGE_KEY, JSON.stringify(ids))
      return undefined
    } catch {
      return { retries, retry: retrySave }
    }
  }

  function retrySave(): void {
    if (!snapshot.saveFailure) return
    publish({ ...snapshot, saveFailure: save(snapshot.ids, snapshot.saveFailure.retries + 1) })
  }

  const profile = createProfilePreferences<{ view: ListView }>(form, {
    view: {
      defaultValue: 'all',
      validate: isListView,
      readLegacy() {
        const value = resolveLocalStorage(storage ?? null)?.getItem(DEFAULT_VIEW_STORAGE_KEY)
        return isListView(value) ? value : undefined
      },
      clearLegacy(value) {
        const local = resolveLocalStorage(storage ?? null)
        if (local?.getItem(DEFAULT_VIEW_STORAGE_KEY) === value) local.removeItem?.(DEFAULT_VIEW_STORAGE_KEY)
      },
    },
  })
  let awaitingDefault = !profile.isReady()
  let disposed = false
  function select(view: WatchedView) {
    awaitingDefault = false
    publish({ ...snapshot, view })
  }
  profile.subscribe(() => {
    if (awaitingDefault && profile.isReady()) select(profile.getSnapshot().view)
  })

  /** A newly watched session must stay visible, so adding one reopens the full section. */
  function update(change: (current: readonly SessionId[]) => readonly SessionId[], menuMove?: MenuMove): void {
    const current = read()
    const next = change(current)
    if (sameIds(next, current)) return
    const added = next.some(id => !current.includes(id))
    if (added) awaitingDefault = false
    publish({
      ids: next,
      saveFailure: save(next),
      view: added ? 'all' : snapshot.view,
      menuMove,
    })
  }

  snapshot = { ids: read(), view: profile.getSnapshot().view }
  return {
    defaultView: { profile, form },
    view: {
      applied(value: unknown) {
        if (!isListView(value)) throw new TypeError('Invalid list view')
        if (!disposed) select(value)
      },
    },
    dispose() {
      disposed = true
      profile.dispose()
      listeners.clear()
    },
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    sync() { publish({ ...snapshot, ids: read() }) },
    cycleView() { select(NEXT_LIST_VIEW[snapshot.view]) },
    watch(id: SessionId, title: string) {
      update(current => current.includes(id) ? current : [...current, id], { id, title, to: 'top' })
    },
    place(id: SessionId, landing?: WatchLanding) { update(current => moveWatched(current, id, landing)) },
    unwatch(id: SessionId, title?: string) {
      update(current => current.filter(watched => watched !== id), title === undefined ? undefined : { id, title, to: 'list' })
    },
    moveBy(id: SessionId, offset: -1 | 1, isVisible: (id: SessionId) => boolean) {
      update(current => {
        const visible = current.filter(isVisible)
        const from = visible.indexOf(id)
        const anchor = from < 0 ? undefined : visible[from + offset]
        return anchor === undefined ? current : moveWatched(current, id, { id: anchor, half: offset < 0 ? 'before' : 'after' })
      })
    },
    removeArchived(ids: readonly SessionId[]) {
      if (ids.some(id => snapshot.ids.includes(id))) update(current => current.filter(id => !ids.includes(id)))
    },
  }
}

export type Watched = ReturnType<typeof createWatched>

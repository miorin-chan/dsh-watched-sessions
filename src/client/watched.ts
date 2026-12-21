import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { isListedSession } from '@miorin/dsh-session-list/catalog'
import { NEXT_LIST_VIEW, isListView, type ListView } from '@miorin/dsh-session-list/preferences'
import { createPreference, type PreferenceStorage } from './preference'

export const STORAGE_KEY = 'dsh.watched-sessions.v1'
export const DEFAULT_VIEW_STORAGE_KEY = 'dsh.watched-sessions.default-view.v1'

export type WatchLanding = { id: SessionId; half: 'before' | 'after' }

export type WatchedView = ListView

export interface MenuMove {
  id: SessionId
  to: 'top' | 'list'
  title: string
}

interface WatchedSnapshot {
  ids: readonly SessionId[]
  view: WatchedView
  menuMove?: MenuMove
}

export function canWatch(list: SessionListState, archived: readonly SessionId[], id: SessionId): boolean {
  const session = list.byId[id]
  return session?.id === id && isListedSession(session) && !archived.includes(id)
}

export function visibleWatchedIds(list: SessionListState, archived: readonly SessionId[], ids: readonly SessionId[]) {
  return ids.filter(id => canWatch(list, archived, id))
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

type SavedView =
  | { state: 'explicit'; value: WatchedView }
  | { state: 'inherited'; value: 'all' }
  | { state: 'unavailable'; reason: 'storage' | 'invalid' | 'inactive' }

function sameSavedView(a: SavedView, b: SavedView): boolean {
  if (a.state !== b.state) return false
  return a.state === 'unavailable' ? b.state === 'unavailable' && a.reason === b.reason : b.state !== 'unavailable' && a.value === b.value
}

/** Sample the default once per apply. Later preference changes leave the live section alone. */
export function createWatched(storage: PreferenceStorage) {
  const viewStorage = storage
  function readSavedView(): SavedView {
    try {
      const raw = viewStorage?.getItem(DEFAULT_VIEW_STORAGE_KEY)
      if (raw === null) return { state: 'inherited', value: 'all' }
      if (isListView(raw)) return { state: 'explicit', value: raw }
      return { state: 'unavailable', reason: raw === undefined ? 'storage' : 'invalid' }
    } catch {
      return { state: 'unavailable', reason: 'storage' }
    }
  }

  const baseDefaultView = createPreference<WatchedView>(viewStorage, DEFAULT_VIEW_STORAGE_KEY,
    value => isListView(value) ? value : 'all', 'keep')
  let savedView = readSavedView()
  let active = true
  let snapshot: WatchedSnapshot = { ids: [], view: baseDefaultView.getSnapshot() }
  const listeners = new Set<() => void>()
  const viewListeners = new Set<() => void>()

  function notifySavedView(next = readSavedView()): void {
    if (sameSavedView(next, savedView)) return
    savedView = next
    for (const notify of [...viewListeners]) {
      if (!viewListeners.has(notify)) continue
      try { notify() } catch { /* A detached consumer cannot cancel a confirmed save. */ }
    }
  }

  const defaultView = {
    getSnapshot: baseDefaultView.getSnapshot,
    subscribe: baseDefaultView.subscribe,
    set(next: WatchedView): boolean {
      const ok = baseDefaultView.set(next)
      if (ok) notifySavedView()
      return ok
    },
    sync() {
      baseDefaultView.sync()
      notifySavedView()
    },
  }

  function read(): readonly SessionId[] {
    try {
      return storage === undefined ? snapshot.ids : decodeIds(storage.getItem(STORAGE_KEY))
    } catch {
      return snapshot.ids
    }
  }

  function publish(next: WatchedSnapshot): void {
    if (sameIds(next.ids, snapshot.ids) && next.view === snapshot.view && next.menuMove === snapshot.menuMove) return
    snapshot = next
    for (const listener of listeners) listener()
  }

  /** A newly watched session must stay visible, so adding one reopens the full section. */
  function update(change: (current: readonly SessionId[]) => readonly SessionId[], menuMove?: MenuMove): void {
    const current = read()
    const next = change(current)
    const changed = !sameIds(next, current)
    if (changed) {
      try {
        storage?.setItem(STORAGE_KEY, JSON.stringify(next))
      } catch {
        storage = undefined
      }
    }
    const added = next.some(id => !current.includes(id))
    publish({
      ids: changed ? next : snapshot.ids,
      view: added ? 'all' : snapshot.view,
      menuMove: changed ? menuMove : snapshot.menuMove,
    })
  }

  snapshot.ids = read()
  return {
    defaultView,
    view: {
      read(): SavedView {
        return active ? readSavedView() : { state: 'unavailable', reason: 'inactive' }
      },
      write(next: WatchedView): void {
        if (!active) throw Error('Inactive view')
        if (!isListView(next)) throw Error('Invalid view')
        const before = readSavedView()
        if (before.state === 'unavailable') throw Error('View unavailable')
        if (before.state !== 'explicit' || before.value !== next) {
          if (!viewStorage) throw Error('View write failed')
          try { viewStorage.setItem(DEFAULT_VIEW_STORAGE_KEY, next) } catch { throw Error('View write failed') }
        }
        const after = readSavedView()
        if (!active || after.state !== 'explicit' || after.value !== next) throw Error('View write unverified')
        baseDefaultView.sync()
        notifySavedView(after)
        publish({ ...snapshot, view: next })
      },
      subscribe(notify: () => void) {
        if (!active) throw Error('Inactive view')
        viewListeners.add(notify)
        return () => { viewListeners.delete(notify) }
      },
    },
    dispose() {
      active = false
      viewListeners.clear()
    },
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    sync() { publish({ ...snapshot, ids: read() }) },
    cycleView() { publish({ ...snapshot, view: NEXT_LIST_VIEW[snapshot.view] }) },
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

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {} from '@deepseek-ai/dsh-client-connection/client'
import type { MenuAction } from '@deepseek-ai/dsh-client-ui-context-menu/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import {
  provideAtlasPreferences,
  resolveLocalStorage,
  watchStorageKeys,
} from '@miorin/dsh-client-preferences'
import { getOverlayManager } from '@miorin/dsh-global-overlay'
import { mountSessionList } from '@miorin/dsh-session-list'
import { needsAttention } from '@miorin/dsh-session-list/attention'
import { connectDrafts } from '@miorin/dsh-session-list/drafts'
import * as browserTests from '@miorin/dsh-session-list/testing'
import { createElement } from 'react'
import { createWatchedSection, renderWatchedRow } from './browser'
import {
  HEADER_ORDER,
  WatchedDialog,
  WatchedHeaderPill,
  WatchedShellOverlay,
  type WatchedHeaderInjected,
} from './header-dialog'
import { LABELS, NS } from './labels'
import { createRuntimeClient, formatDuration } from './runtime'
import { buildWatchModeCss, WatchModeOverlay, WatchedSettings } from './watch-mode-settings'
import { createWatchMode, WATCH_MODE_STORAGE_KEY, type WatchMode } from './watch-mode'
import { canWatch, createWatched, STORAGE_KEY, type Watched, type WatchedView } from './watched'
import { EyeIcon, Fold, WatchedArea, WatchedReturnTarget, WatchIcon } from './watched-area'

const BUNDLE = '@miorin/dsh-watched-sessions'
const BROWSER_SLOT = 'sidebar.workspaces'
const CONFIG_SLOT = 'plugins.bundle.config'
const HEADER_UTILITIES_SLOT = 'conversation.session.header.utilities'
const OVERLAY_SLOT = 'shell.overlay'

declare const __WATCHED_STYLES__: string

function mountMenu(ctx: PluginContext, watched: Watched, watchMode: WatchMode) {
  const labelWatched = ctx.locale.bind(NS)
  return ctx.contextMenus.register({
    target: 'session', id: `${NS}.toggle`, order: 110,
    observe: () => [watched, watchMode, ctx.sessions.list, ctx.workspaces.list, ctx.locale],
    resolve: ({ sessionId, displayTitle }) => {
      const eligible = (id: typeof sessionId) => {
        const ws = ctx.workspaces.list.getSnapshot()
        return canWatch(ctx.sessions.list.getSnapshot(), ws.archivedSessionIds, id, ws.deletingSessionIds)
      }
      if (!eligible(sessionId)) return []
      const inWatchMode = watchMode.getSnapshot()
      const visible = watched.getSnapshot().ids.filter(eligible)
      const index = visible.indexOf(sessionId)
      if (index < 0) return [{
        id: 'watch', label: labelWatched(inWatchMode ? 'watchWatch' : 'watch'),
        run: () => { if (eligible(sessionId)) watched.watch(sessionId, displayTitle) },
      }]
      const actions: MenuAction[] = [{
        id: 'unwatch', label: labelWatched(inWatchMode ? 'watchUnwatch' : 'unwatch'), run: () => { watched.unwatch(sessionId, displayTitle) },
      }]
      if (index > 0) actions.push({
        id: 'move-up', label: labelWatched('moveUp'), run: () => { watched.moveBy(sessionId, -1, eligible) },
      })
      if (index < visible.length - 1) actions.push({
        id: 'move-down', label: labelWatched('moveDown'), run: () => { watched.moveBy(sessionId, 1, eligible) },
      })
      return actions
    },
  })
}

export const inject = [
  'locale', 'slots', 'configForms', 'contextMenus', 'workspaces', 'sessions', 'uiWorkspace',
] satisfies (keyof Context)[]

type PluginContext = Pick<Context, (typeof inject)[number] | 'effect' | 'on' | 'provide'>

export function apply(owner: Context): void {
  const ctx: PluginContext = owner
  const watched = createWatched(resolveLocalStorage, ctx.configForms.get<{ view: WatchedView }>(NS))
  const watchMode = createWatchMode(resolveLocalStorage())
  const drafts = connectDrafts(owner)
  const runtime = createRuntimeClient()
  const workspaceT = ctx.locale.bind('workspace')
  const dialog = getOverlayManager().register(NS)

  ctx.effect(() => {
    const unprovide = provideAtlasPreferences(ctx, BUNDLE, 'default-view', { view: watched.view })
    return () => {
      unprovide?.()
      watched.dispose()
    }
  }, `${NS}: atlas`)
  ctx.effect(() => () => { dialog.dispose() }, `${NS}: dialog`)
  ctx.effect(() => ctx.locale.register(NS, LABELS), `${NS}: locale`)
  ctx.effect(() => {
    const offReset = typeof ctx.on === 'function' ? ctx.on('connection/reset', () => { runtime.reset() }) : undefined
    return () => {
      offReset?.()
      runtime.dispose()
    }
  }, `${NS}: runtime`)
  ctx.effect(() => {
    const unwatch = watchStorageKeys(
      [STORAGE_KEY, WATCH_MODE_STORAGE_KEY],
      key => {
        if (key === STORAGE_KEY || key === null) watched.sync()
        if (key === WATCH_MODE_STORAGE_KEY || key === null) watchMode.sync()
      },
    )
    const pruneUnavailable = () => {
      const ws = ctx.workspaces.list.getSnapshot()
      const sessions = ctx.sessions.list.getSnapshot()
      const confirmedDeleted = sessions.phase === 'ready'
        ? ws.deletingSessionIds.filter(id => !Object.hasOwn(sessions.byId, id))
        : []
      watched.removeArchived([...ws.archivedSessionIds, ...confirmedDeleted])
    }
    pruneUnavailable()
    const unsubscribeWorkspaces = ctx.workspaces.list.subscribe(pruneUnavailable)
    const unsubscribeSessions = ctx.sessions.list.subscribe(pruneUnavailable)
    return () => { unwatch(); unsubscribeWorkspaces(); unsubscribeSessions() }
  }, `${NS}: preferences`)

  const headerInject = (): WatchedHeaderInjected => ({
    dialog,
    openSession: id => ctx.uiWorkspace.openSession(id),
    unwatchSession: (id, title) => { watched.unwatch(id, title) },
    runtime,
    workspaceT,
    hooks: { watched, watchMode },
  })

  ctx.slots.inject(CONFIG_SLOT, () => ctx.slots.register({ name: CONFIG_SLOT, key: BUNDLE, locale: NS },
    ({ view, t }: PropsRuntime<typeof CONFIG_SLOT> & PropsLocale<typeof NS>) =>
      createElement(WatchedSettings, { view, defaultView: watched.defaultView, watchMode, t }),
  ))
  ctx.slots.inject(HEADER_UTILITIES_SLOT, () => ctx.slots.register({
    name: HEADER_UTILITIES_SLOT, id: NS, order: HEADER_ORDER, locale: NS, inject: headerInject,
  }, WatchedHeaderPill))
  ctx.slots.inject(OVERLAY_SLOT, () => ctx.slots.register({
    name: OVERLAY_SLOT, id: NS, locale: NS, inject: headerInject,
  }, WatchedShellOverlay))
  const label = ctx.locale.bind(NS)
  const section = createWatchedSection(watched, watchMode, drafts, runtime, label)
  ctx.slots.inject(BROWSER_SLOT, () => mountSessionList(owner, {
    role: 'watched', section, styles: __WATCHED_STYLES__, searchTimedOut: () => label('searchTimedOut'),
    mountMenu: () => mountMenu(ctx, watched, watchMode),
  }))
}

export const __test = {
  ...browserTests,
  EyeIcon,
  Fold,
  HEADER_ORDER,
  buildWatchModeCss,
  canWatch,
  createRuntimeClient,
  createWatchMode,
  createWatched,
  formatDuration,
  needsAttention,
  renderWatchedRow,
  WATCH_MODE_STORAGE_KEY,
  WatchedArea,
  WatchedDialog,
  WatchedHeaderPill,
  WatchedReturnTarget,
  WatchedSettings,
  WatchedShellOverlay,
  WatchIcon,
  WatchModeOverlay,
}

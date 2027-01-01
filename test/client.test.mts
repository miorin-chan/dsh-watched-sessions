import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import {
  assertEightLocaleParity,
  createMemoryStorage,
  createObservableSource,
  createTestConfigForm,
  createTestContext,
  installDomEnvironment,
  loadClientBundle,
  type TestSlotRegistry,
  type TestStoredSlotEntry,
} from '@miorin/dsh-plugin-test-kit'

const BUNDLE_URL = new URL('../client.js', import.meta.url)
const BUNDLE_ID = '@miorin/dsh-watched-sessions'
const listeners = new Map<string, (event?: unknown) => void>()
const storage = createMemoryStorage()
const WATCHED_KEY = 'dsh.watched-sessions.v1'
const DEFAULT_VIEW_KEY = 'dsh.watched-sessions.default-view.v1'
const LIST_VIEW_KEY = 'dsh.session-list-toggle.default-view.v1'
const saved = () => storage.getItem(WATCHED_KEY)
const setSaved = (value: string | null) => {
  if (value === null) storage.removeItem(WATCHED_KEY)
  else storage.setItem(WATCHED_KEY, value)
}
;(globalThis as { window?: unknown }).window = {
  localStorage: storage,
  addEventListener: (name: string, listener: (event?: unknown) => void) => { listeners.set(name, listener) },
  removeEventListener: (name: string, listener: (event?: unknown) => void) => { if (listeners.get(name) === listener) listeners.delete(name) },
}
const require = createRequire(import.meta.url)
const { plugin } = loadClientBundle(BUNDLE_URL, { expectedId: BUNDLE_ID, primitives: {} })
const {
  buildWatchModeCss,
  canWatch,
  createOrdinaryListScope,
  createRuntimeClient,
  createWatchMode,
  createWatched: mountWatched,
  deriveSearchResults,
  matchSessionMetadata,
  sessionSearchIndex,
  excludeWatchedGroups,
  formatDuration,
  INITIAL_SEARCH_LANES,
  mergeSearchPages,
  needsAttention,
  ordinaryCurrent,
  runSearchLanes,
  searchFeedback,
  updateSearchLanes,
  WATCH_MODE_STORAGE_KEY,
  WatchedArea,
  renderWatchedRow,
  WatchedReturnTarget,
  WatchModeOverlay,
} = plugin.__test

function createWatched(source, form = createTestConfigForm({ view: 'all' })) {
  return mountWatched(source, form)
}

const ids = ['alpha', 'beta', 'gamma']
const session = (id, extra = {}) => ({ id, blank: false, origin: 'session', ...extra })

function fixture({
  compatible = true, startEmpty = false, nativeSearch = () => {}, form = createTestConfigForm({ view: 'all' }),
} = {}) {
  const nativeStore = { spec: { persist: 'dsh.workspace.view.v5' }, create() {} }
  const hooks = Object.fromEntries(
    ['workspaceActionRequest', 'contextMenuOpener', 'directoryFlow', 'hostInfo', 'workspaceShortcuts', 'shortcuts',
      'headerActionCount', 'searchRetryMs', 'searchRetryMaxMs']
      .map(name => [name, createObservableSource(null)]),
  )
  const originalFunctions = Object.fromEntries(
    ['settleWorkspaceAction', 'startSession', 'open', 'searchSessions', 'requestSessionRename', 'notifyArchivedNotOpenable',
      'deleteWorkspace', 'insertWorkspaceBefore', 'unarchiveSession', 'createWorkspace',
      'requestSearch', 'requestAddWorkspace', 'closeAddWorkspace', 'setDirectoryBusy']
      .map(name => [name, () => {}]),
  )
  const native = {
    name: 'sidebar.workspaces',
    component: () => {}, locale: 'workspace', options: { name: 'sidebar.workspaces', priority: 0 },
    children: { 'sidebar.workspaces.directoryFlow': { kind: 'single' } },
    store: nativeStore,
    inject: () => ({ ...originalFunctions, searchSessions: nativeSearch, hooks, searchResultLimit: compatible ? 20 : undefined }),
  }
  const injections: Array<{ names: readonly string[]; apply: (scope: any) => void }> = []
  const menu = new Map()
  const sessions = createObservableSource({ byId: Object.fromEntries(ids.map(id => [id, session(id)])) })
  const workspace = createObservableSource({ archivedSessionIds: [] as string[] })
  const openedSessions: string[] = []
  const ctx = createTestContext({
    activeLocale: 'en',
    services: {
      sessions: { list: sessions },
      workspaces: { list: workspace },
      uiWorkspace: { openSession: (id: string) => { openedSessions.push(id) } },
      contextMenus: {
        register(item) {
          menu.set(item.id, item)
          return () => { menu.delete(item.id) }
        },
      },
    },
  })
  ctx.configForms.register('dsh-watched-sessions', form)
  const baseSlots = Object.getPrototypeOf(ctx.slots) as TestSlotRegistry
  const scopedSlots = ctx.slots
  const flatten = (entry: TestStoredSlotEntry) => (
    entry.options === native ? native : { ...entry.options, options: entry.options, component: entry.component }
  )
  const bySlot = (slotName = 'sidebar.workspaces') => baseSlots.entries(slotName).map(flatten)
  const slotAdapter = Object.assign(Object.create(scopedSlots), {
    spec: (name: string) => bySlot().find(entry => entry.children?.[name])?.children[name],
    entries: (slotName = 'sidebar.workspaces') => bySlot(slotName),
    entriesOfSlot: (slotName = 'sidebar.workspaces') => baseSlots.entriesOfSlot(slotName).slice(0, 1).map(flatten),
    subscribe: (slotName: string, listener: () => void) => baseSlots.subscribe(slotName, listener),
    inject: (slotName: string, apply: () => void) => scopedSlots.inject(slotName, apply),
    register: (options: any, component: any) => scopedSlots.register(options, component),
  })
  Object.defineProperty(ctx, 'slots', { get: () => slotAdapter, enumerable: true, configurable: true })

  const baseInject = ctx.inject.bind(ctx)
  ctx.inject = (names, apply) => {
    injections.push({ names: Array.isArray(names) ? names : [...(names.required ?? [])], apply })
    return baseInject(names, apply)
  }
  const baseRegisterLocale = ctx.locale.register.bind(ctx.locale)
  ctx.locale.register = ((name: string, dictionaries: any) => {
    assertEightLocaleParity(dictionaries)
    return baseRegisterLocale(name, dictionaries)
  }) as typeof ctx.locale.register

  let removeNative: (() => void) | undefined
  function mountNative() {
    if (!removeNative) removeNative = baseSlots.register(native, native.component)
  }
  function unmountNative() {
    const dispose = removeNative
    removeNative = undefined
    dispose?.()
  }
  function changed(slotName = 'sidebar.workspaces') {
    const bump = baseSlots.register({ name: slotName, priority: 1e9 }, () => null)
    bump()
  }
  if (!startEmpty) mountNative()
  return {
    ctx, native, bySlot, menu, workspace, openedSessions, changed,
    emit: (eventName: string) => ctx.emit(eventName),
    injections, mountNative, unmountNative,
    stop() { ctx.disposeSync() },
  }
}

test('restores stored sessions, preserves visible order, and persists removals', () => {
  storage.clear()
  setSaved('["beta",null,"alpha","beta",42,""]')
  const watched = createWatched(storage)
  const changes = []
  const stop = watched.subscribe(() => changes.push([...watched.getSnapshot().ids]))
  assert.deepEqual(watched.getSnapshot().ids, ['beta', 'alpha'])
  watched.place('gamma', { id: 'alpha', half: 'before' })
  watched.place('alpha', { id: 'beta', half: 'before' })
  watched.place('alpha', { id: 'alpha', half: 'after' })
  watched.removeArchived(['beta'])
  stop()
  assert.deepEqual(changes, [['beta', 'gamma', 'alpha'], ['alpha', 'beta', 'gamma'], ['alpha', 'gamma']])
  assert.deepEqual(createWatched(storage).getSnapshot().ids, ['alpha', 'gamma'])
})

test('deleting sessions hide immediately, reappear on failure, and prune storage once deleted', () => {
  storage.clear()
  setSaved('["alpha","beta"]')
  const f = fixture()
  f.workspace.set({ archivedSessionIds: [], deletingSessionIds: [] })
  plugin.apply(f.ctx)
  try {
    const { watched } = f.ctx.slots.entriesOfSlot()[0].inject().section
    assert.deepEqual(watched.getSnapshot().ids, ['alpha', 'beta'])
    const sessions = f.ctx.sessions.list

    // In-flight deletion hides the row and disables menu eligibility without erasing storage yet.
    f.workspace.set({ archivedSessionIds: [], deletingSessionIds: ['alpha'] })
    assert.equal(canWatch(sessions.getSnapshot(), [], 'alpha', ['alpha']), false)
    assert.deepEqual(watched.getSnapshot().ids, ['alpha', 'beta'])
    assert.equal(saved(), '["alpha","beta"]')

    // A failed deletion removes the id from deletingSessionIds and restores it in place.
    f.workspace.set({ archivedSessionIds: [], deletingSessionIds: [] })
    assert.equal(canWatch(sessions.getSnapshot(), [], 'alpha', []), true)
    assert.deepEqual(watched.getSnapshot().ids, ['alpha', 'beta'])

    // Once confirmed absent from a ready session catalog, localStorage is pruned.
    f.workspace.set({ archivedSessionIds: [], deletingSessionIds: ['alpha'] })
    sessions.set({ phase: 'ready', byId: { beta: session('beta'), gamma: session('gamma') } })
    assert.deepEqual(watched.getSnapshot().ids, ['beta'])
    assert.equal(saved(), '["beta"]')
  } finally {
    f.stop()
  }
})

test('failed writes keep the live order through sync and retry only the latest snapshot', () => {
  const store = createMemoryStorage()
  store.setItem(WATCHED_KEY, '["alpha","beta","gamma"]')
  const watched = createWatched(store)
  store.setBlocked({ write: true })
  watched.moveBy('beta', -1, () => true)
  assert.deepEqual(watched.getSnapshot().ids, ['beta', 'alpha', 'gamma'])
  const retry = watched.getSnapshot().saveFailure?.retry
  assert.ok(retry)
  watched.sync()
  assert.deepEqual(watched.getSnapshot().ids, ['beta', 'alpha', 'gamma'])
  watched.place('gamma', { id: 'beta', half: 'before' })
  watched.removeArchived(['alpha'])
  watched.cycleView()
  retry()
  assert.equal(store.getItem(WATCHED_KEY), '["alpha","beta","gamma"]')
  assert.equal(watched.getSnapshot().saveFailure?.retries, 1)
  assert.deepEqual(watched.getSnapshot().ids, ['gamma', 'beta'])
  store.setBlocked(false)
  retry()
  assert.equal(store.getItem(WATCHED_KEY), '["gamma","beta"]')
  assert.equal(watched.getSnapshot().saveFailure, undefined)
  assert.equal(watched.getSnapshot().view, 'collapsed')
  store.setItem(WATCHED_KEY, '["delta"]')
  retry()
  watched.sync()
  assert.deepEqual(watched.getSnapshot().ids, ['delta'])
  store.setBlocked({ write: true })
  watched.watch('alpha', 'Alpha')
  store.setBlocked(false)
  watched.watch('beta', 'Beta')
  assert.equal(store.getItem(WATCHED_KEY), '["delta","alpha","beta"]')
  assert.equal(watched.getSnapshot().saveFailure, undefined)
})

test('last removal keeps a visible retry in the empty section and dialog until storage recovers', async t => {
  const dom = installDomEnvironment({ fromUrl: import.meta.url })
  const store = createMemoryStorage()
  store.setItem(WATCHED_KEY, '["alpha"]')
  Object.defineProperty(dom.window, 'localStorage', { value: store, configurable: true })
  const bundle = loadClientBundle(BUNDLE_URL, { expectedId: BUNDLE_ID })
  const roots = bundle.createRootManager()
  const f = fixture()
  bundle.plugin.apply(f.ctx)
  t.after(async () => {
    await roots.unmountAllAsync()
    f.stop()
    dom.restore()
  })
  f.ctx.locale.setLocale('zh')
  const [overlay] = f.bySlot('shell.overlay')
  const { dialog } = overlay.inject()
  dialog.open()
  const slotProps = { locale: f.ctx.locale, ownerProps: {
    useSessions: select => select(f.ctx.sessions.list.getSnapshot()),
    useWorkspaces: select => select(f.workspace.getSnapshot()),
  } }
  const modal = await roots.mountSlotAsync(overlay, slotProps)
  const remove = modal.container.querySelector<HTMLButtonElement>('[data-dsh-ws-unwatch]')
  assert.ok(remove)
  store.setBlocked({ write: true })
  await roots.act(async () => { remove.click() })
  assert.ok(!modal.container.querySelector('[data-dsh-ws-row]'))
  dom.document.body.setAttribute('data-sidebar-collapsed', '')
  const [header] = f.bySlot('conversation.session.header.utilities')
  const pill = await roots.mountSlotAsync(header, slotProps)
  const trigger = pill.container.querySelector('[data-dsh-watched-sessions-pill]')
  assert.match(trigger?.getAttribute('aria-label') ?? '', /仅在本页生效/)
  dom.document.body.removeAttribute('data-sidebar-collapsed')
  const dialogRetry = [...modal.container.querySelectorAll('button')].find(button => button.textContent === '重试保存')
  assert.ok(dialogRetry)
  await roots.act(async () => { dialogRetry.click() })
  assert.equal(store.getItem(WATCHED_KEY), '["alpha"]')
  const warning = modal.container.querySelector('[role="alert"]')
  assert.match(warning?.textContent ?? '', /第 1 次重试失败/)
  await roots.act(async () => { dialogRetry.click() })
  assert.match(warning?.textContent ?? '', /第 2 次重试失败/)
  assert.ok(dialogRetry.isConnected)
  const { section } = f.ctx.slots.entriesOfSlot()[0].inject()
  function Section({ enabled = true }) {
    return section.useSection({
      enabled, browserRef: { current: null }, list: f.ctx.sessions.list.getSnapshot(),
      rowState: { archivedSessionIds: [], pinnedSessionIds: [] },
      useSessionStatus: select => select(new Map()), t: key => key,
    }).content
  }
  const sidebar = await roots.mountAsync(require('react').createElement(Section))
  for (const { container } of [sidebar, modal]) {
    const warning = container.querySelector('[role="alert"]')
    assert.match(warning?.textContent ?? '', /第 2 次重试失败.*仅在本页生效/)
    assert.ok(!warning?.closest('[inert]'))
  }
  const retry = [...sidebar.container.querySelectorAll('button')].find(button => button.textContent === '重试保存')
  assert.ok(retry)
  assert.ok(!retry.closest('[inert]'))
  sidebar.rerender(require('react').createElement(Section, { enabled: false }))
  assert.ok(retry.isConnected, 'search hides the list, but the retry must stay available')
  store.setBlocked(false)
  await roots.act(async () => { retry.click() })
  assert.equal(store.getItem(WATCHED_KEY), '[]')
  assert.ok(!sidebar.container.querySelector('[role="alert"]'))
  assert.ok(!modal.container.querySelector('[role="alert"]'))
  assert.ok(!pill.container.querySelector('[data-dsh-watched-sessions-pill]'))
})

test('retry can reacquire storage when the page initially denies localStorage access', t => {
  const dom = installDomEnvironment({ fromUrl: import.meta.url })
  const f = fixture()
  Object.defineProperty(dom.window, 'localStorage', { configurable: true, get() { throw new Error('blocked') } })
  plugin.apply(f.ctx)
  t.after(() => { f.stop(); dom.restore() })
  const { watched } = f.ctx.slots.entriesOfSlot()[0].inject().section
  watched.watch('gamma', 'Gamma')
  const retry = watched.getSnapshot().saveFailure?.retry
  assert.ok(retry)
  const store = createMemoryStorage()
  Object.defineProperty(dom.window, 'localStorage', { value: store, configurable: true })
  retry()
  assert.equal(store.getItem(WATCHED_KEY), '["gamma"]')
  assert.equal(watched.getSnapshot().saveFailure, undefined)
})

test('menu reordering skips unavailable sessions and keeps focus notices out of storage', () => {
  storage.clear()
  setSaved('["alpha","unavailable","beta"]')
  const watched = createWatched(storage)
  const visible = id => id !== 'unavailable'
  watched.moveBy('beta', -1, visible)
  assert.deepEqual(watched.getSnapshot().ids, ['beta', 'alpha', 'unavailable'])
  const first = watched.getSnapshot()
  watched.moveBy('beta', -1, visible)
  assert.equal(watched.getSnapshot(), first)
  watched.unwatch('beta', 'Beta')
  assert.deepEqual(watched.getSnapshot().menuMove, { id: 'beta', title: 'Beta', to: 'list' })
  assert.equal(saved(), '["alpha","unavailable"]')
  watched.watch('gamma', 'Gamma')
  assert.deepEqual(watched.getSnapshot().menuMove, { id: 'gamma', title: 'Gamma', to: 'top' })
  assert.equal(createWatched(storage).getSnapshot().menuMove, undefined)
})

test('ignores missing, blank, subagent, side and archived sessions when offering to watch', () => {
  const byId = {
    alpha: session('alpha'),
    blank: session('blank', { blank: true }),
    child: session('child', { origin: 'subagent' }),
    side: session('side', { origin: 'side' }),
    archived: session('archived'),
  }
  const list = { byId }
  assert.equal(canWatch(list, ['archived'], 'alpha'), true)
  for (const id of ['missing', 'blank', 'child', 'side', 'archived']) {
    assert.equal(canWatch(list, ['archived'], id), false, id)
  }
})

test('mounts right-header pill (-60) and centered WatchedDialog without exposing private watchedSummary', () => {
  storage.clear()
  setSaved('["beta","alpha","missing"]')
  const f = fixture()
  const sessions = f.ctx.sessions.list
  sessions.set({
    ids: ['alpha', 'beta'],
    byId: {
      alpha: session('alpha', { title: 'Alpha chat', updatedAt: 1000 }),
      beta: session('beta', { title: 'Beta chat', updatedAt: 2000 }),
    },
  })
  const react = {
    ...require('react'),
    useRef: (initial: unknown) => ({ current: initial }),
    useState: (initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, () => {}],
    useMemo: (factory: () => unknown) => factory(),
    useEffect: () => {},
    useLayoutEffect: () => {},
    useSyncExternalStore: (_sub: unknown, snap: () => unknown) => snap(),
  }
  const fakePrimitives = {
    Modal: ({ open, onClose, title, closeLabel, className, contentClassName, children, footer }: Record<string, unknown>) =>
      open
        ? react.createElement(
            'div',
            { className, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
            react.createElement('button', { type: 'button', 'aria-label': closeLabel, onClick: onClose }),
            react.createElement('div', { className: contentClassName }, children),
            footer,
          )
        : null,
    StateDot: (props: Record<string, unknown>) => react.createElement('span', props),
    Tooltip: (props: Record<string, unknown>) => react.createElement('span', { 'data-tooltip': props.label }, props.children),
    relativeTime: () => ({ unit: 'now', n: 0 }),
  }
  const { plugin: uiPlugin } = loadClientBundle(BUNDLE_URL, {
    expectedId: BUNDLE_ID,
    react,
    primitives: fakePrimitives,
  })
  uiPlugin.apply(f.ctx)
  try {
    const headerEntry = f.bySlot('conversation.session.header.utilities')[0]
    assert.ok(headerEntry)
    assert.equal(headerEntry.options.order, -60)
    assert.equal(uiPlugin.__test.HEADER_ORDER, -60)

    const overlay = f.bySlot('shell.overlay')[0]
    assert.ok(overlay)
    const injected = overlay.inject()
    assert.equal('watchedSummary' in injected.hooks, false)
    assert.equal(typeof injected.dialog.toggle, 'function')

    let sessionsRead = false
    const slotProps = {
      ...injected,
      useSessions: (sel: (s: unknown) => unknown) => {
        sessionsRead = true
        return sel(sessions.getSnapshot())
      },
      useWorkspaces: (sel: (s: unknown) => unknown) => sel({ items: [], archivedSessionIds: [] }),
      useWatched: (sel: (s: unknown) => unknown) => sel(injected.hooks.watched.getSnapshot()),
      useWatchMode: (sel: (v: boolean) => unknown) => sel(injected.hooks.watchMode.getSnapshot()),
      t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${String(params.n ?? '')}` : key),
    }

    // Expanded sidebar: pill skips store subscriptions completely.
    const expanded = expandNode(headerEntry.component(slotProps), type => typeof type === 'function')
    assert.equal(findElement(expanded, el => el.props?.['data-dsh-watched-sessions-pill'] !== undefined), undefined)
    assert.equal(sessionsRead, false)

    // Collapsed sidebar: pill renders watched count and switches icon in Watch Mode.
    const prevDocument = (globalThis as { document?: unknown }).document
    ;(globalThis as { document: unknown }).document = {
      querySelector: (selector: string) => (selector === '[data-sidebar-collapsed]' ? {} : null),
    }
    try {
      const collapsed = expandNode(headerEntry.component(slotProps), type => typeof type === 'function')
      const pill = findElement(collapsed, el => el.props?.['data-dsh-watched-sessions-pill'] !== undefined)
      assert.ok(pill)
      assert.equal(sessionsRead, true)
      assert.ok(findElement(collapsed, el => el.type === 'svg' && el.props?.['data-dsh-watch-icon'] === 'eye'))
      assert.equal(findElement(collapsed, el => el.props?.className === 'dsh-ws-count')?.props?.children, 2)

      injected.hooks.watchMode.setEnabled(true)
      const watchCollapsed = expandNode(headerEntry.component(slotProps), type => typeof type === 'function')
      assert.ok(findElement(watchCollapsed, el => el.type === 'svg' && el.props?.['data-dsh-watch-icon'] === 'watch'))
      injected.hooks.watchMode.setEnabled(false)
    } finally {
      if (prevDocument === undefined) delete (globalThis as { document?: unknown }).document
      else (globalThis as { document: unknown }).document = prevDocument
    }

    // Centered WatchedDialog opens session + closes dialog on row click, and unwatches without closing.
    let closed = 0
    const unwatched: string[] = []
    const dialogNode = expandNode(uiPlugin.__test.WatchedDialog({
      dialog: { id: 'dsh-watched-sessions', open() {}, close() { closed++ }, toggle() {}, isOpen: () => true, dispose() {} },
      items: [
        { id: 'beta', title: 'Beta chat', blank: false, updatedAt: 2000, dotState: 'ongoing', workspaceName: 'Work' },
        { id: 'alpha', title: 'Alpha chat', blank: false, updatedAt: 1000 },
      ],
      watchMode: false,
      currentSessionId: 'beta',
      t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${String(params.n ?? '')}` : key),
      workspaceT: (key: string) => key,
      onOpenSession: (id: string) => { f.openedSessions.push(id) },
      onUnwatch: (id: string) => { unwatched.push(id) },
    }), type => typeof type === 'function')

    const unwatchBtn = findElement(dialogNode, el => el.props?.['data-dsh-ws-unwatch'] === 'beta')
    assert.ok(unwatchBtn)
    ;(unwatchBtn.props!.onClick as () => void)()
    assert.deepEqual(unwatched, ['beta'])
    assert.equal(closed, 0)

    const rowBtn = findElement(dialogNode, el => el.props?.['data-dsh-ws-row'] !== undefined)
    assert.ok(rowBtn)
    ;(rowBtn.props!.onClick as () => void)()
    assert.deepEqual(f.openedSessions, ['beta'])
    assert.equal(closed, 1)
  } finally {
    f.stop()
  }
})

test('dialog navigation reveals only the clipped edge inside the list without scrolling the page', async t => {
  const dom = installDomEnvironment({ fromUrl: import.meta.url })
  const bundle = loadClientBundle(BUNDLE_URL, { expectedId: BUNDLE_ID })
  const roots = bundle.createRootManager()
  t.after(async () => {
    await roots.unmountAllAsync()
    dom.restore()
  })
  const { container } = await roots.mountAsync(require('react').createElement(bundle.plugin.__test.WatchedDialog, {
    items: Array.from({ length: 30 }, (_, i) => ({ id: String(i), title: `Session ${i}`, updatedAt: 0 })),
    t: key => key,
  }))
  const list = container.querySelector<HTMLElement>('[data-dsh-watched-sessions-dialog]')
  assert.ok(list)
  const rows = [...list.querySelectorAll<HTMLButtonElement>('[data-dsh-ws-row]')]
  assert.equal(rows.length, 30)
  Object.defineProperties(list, { clientTop: { value: 1 }, clientHeight: { value: 100 } })
  list.getBoundingClientRect = () => new dom.window.DOMRect(0, 50, 400, 101)
  rows.forEach((row, i) => {
    row.getBoundingClientRect = () => new dom.window.DOMRect(0, 51 + i * 36 - list.scrollTop, 400, 36)
    const focus = row.focus.bind(row)
    row.focus = options => {
      assert.equal(options?.preventScroll, true)
      focus(options)
    }
  })
  container.scrollTop = 17
  list.focus()
  const press = (key: string, index: number, offset: number) => {
    const event = new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    dom.document.activeElement!.dispatchEvent(event)
    assert.ok(event.defaultPrevented)
    assert.ok(dom.document.activeElement === rows[index])
    assert.equal(list.scrollTop, offset, key)
    assert.equal(container.scrollTop, 17)
  }
  press('End', 29, 980)
  press('ArrowUp', 28, 980)
  press('ArrowUp', 27, 972)
  press('Home', 0, 0)
  list.querySelector<HTMLButtonElement>('[data-dsh-ws-unwatch="1"]')!.focus()
  press('ArrowDown', 2, 8)
  for (const modifier of [{ isComposing: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
    const event = new dom.window.KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true, ...modifier })
    rows[2].dispatchEvent(event)
    assert.ok(!event.defaultPrevented)
    assert.ok(dom.document.activeElement === rows[2])
    assert.equal(list.scrollTop, 8)
  }
})

test('waits for the native browser and shares its view store and menu actions', () => {
  storage.clear()
  const f = fixture({ startEmpty: true })
  plugin.apply(f.ctx)
  try {
    assert.equal(f.bySlot('sidebar.workspaces').length, 0)
    assert.equal(f.bySlot('plugins.bundle.config').length, 1)
    assert.equal(f.bySlot('plugins.bundle.config')[0].options.key, '@miorin/dsh-watched-sessions')
    assert.equal(f.bySlot('plugins.detail.section').length, 0)
    assert.equal(f.bySlot('shell.overlay').length, 1)
    assert.equal(f.ctx.eventListenerCount, 1)
    f.mountNative()
    const replacement = f.ctx.slots.entriesOfSlot()[0]
    assert.notEqual(replacement, f.native)
    assert.equal(replacement.store, f.native.store)
    assert.deepEqual(replacement.inject().hooks.shortcuts, f.native.inject().hooks.shortcuts)
    assert.equal(replacement.options.priority, -2)
    assert.equal(replacement.inject().section.watchMode.getSnapshot(), false)
    f.changed()
    assert.equal(f.bySlot('sidebar.workspaces').length, 2)
    const action = f.menu.get('dsh-watched-sessions.toggle')
    assert.deepEqual(action.resolve({ sessionId: 'missing' }), [])
    const alpha = { sessionId: 'alpha', displayTitle: 'Alpha' }
    const beta = { sessionId: 'beta', displayTitle: 'Beta' }
    assert.equal(action.resolve(alpha)[0].label, 'Watch')
    action.resolve(alpha)[0].run()
    assert.equal(saved(), '["alpha"]')
    assert.deepEqual(action.resolve(alpha).map(item => item.label), ['Stop watching'])

    // Storage event turning on watch mode swaps context-menu action labels immediately.
    storage.setItem(WATCH_MODE_STORAGE_KEY, 'true')
    listeners.get('storage')?.({ key: WATCH_MODE_STORAGE_KEY })
    assert.equal(replacement.inject().section.watchMode.getSnapshot(), true)
    assert.equal(action.resolve(alpha)[0].label, 'Remove from Watches')
    assert.equal(action.resolve(beta)[0].label, 'Add to Watches')
    storage.setItem(WATCH_MODE_STORAGE_KEY, 'false')
    listeners.get('storage')?.({ key: WATCH_MODE_STORAGE_KEY })

    action.resolve(beta)[0].run()
    assert.deepEqual(action.resolve(alpha).map(item => item.label), ['Stop watching', 'Move down'])
    assert.deepEqual(action.resolve(beta).map(item => item.label), ['Stop watching', 'Move up'])
    action.resolve(alpha)[1].run()
    assert.equal(saved(), '["beta","alpha"]')
    action.resolve(alpha)[0].run()
    assert.equal(saved(), '["beta"]')
    f.workspace.set({ archivedSessionIds: ['beta'] })
    assert.equal(saved(), '[]')
    assert.deepEqual(action.resolve({ sessionId: 'beta' }), [])
  } finally {
    f.stop()
  }
  assert.deepEqual(f.bySlot('sidebar.workspaces'), [f.native])
  assert.equal(f.menu.size + f.ctx.locale.namespaceCount + f.ctx.slots.listenerCount + f.ctx.eventListenerCount + f.workspace.listenerCount + listeners.size, 0)
  f.unmountNative()
  f.ctx.assertClean([f.workspace, f.ctx.sessions.list])
})

const bodyPage = { items: [{ sessionId: 'alpha', snippet: 'Body match' }], hasMore: false }
const historyPage = {
  status: 'ready',
  items: [{ sessionId: 'beta', snippet: 'Old title: Earlier name' }, { sessionId: 'alpha', snippet: 'Old title: Mine' }],
  hasMore: true,
}
const emptyPage = { items: [], hasMore: false }
const flushSearch = async () => {
  for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve))
}
const bodyStream = (page: { items: readonly unknown[]; hasMore: boolean }) => async function* () {
  if (page.items.length > 0) yield { type: 'matches', items: page.items }
  yield { type: 'done', available: true, complete: true, hasMore: page.hasMore }
}

function launchSearch({ body, history, query = 'needle', filter = 'default', deadline }: {
  body: Function; history: Function; query?: string; filter?: string; deadline?: number
}) {
  const controller = new AbortController()
  const updates = []
  let lanes = INITIAL_SEARCH_LANES
  runSearchLanes(query, filter, controller.signal, body, history, patch => {
    updates.push(patch)
    lanes = updateSearchLanes(lanes, patch)
  }, deadline)
  return { controller, updates, get lanes() { return lanes } }
}

function sidebarRows(lanes, filter = 'default', limit = 20) {
  const remoteIds = [...ids, 'delta']
  const list = {
    ids: ['local', ...remoteIds, 'blank', 'child'],
    byId: {
      local: session('local', { title: 'Needle now', retainedBy: {} }),
      ...Object.fromEntries(remoteIds.map(id => [id, session(id, { retainedBy: {} })])),
      blank: session('blank', { blank: true, retainedBy: {} }),
      child: session('child', { origin: 'subagent', retainedBy: {} }),
    },
    projectionsBySession: {},
  }
  const index = sessionSearchIndex(list, [], ['gamma'], filter)
  const local = matchSessionMetadata(index, 'needle')
  const rows = deriveSearchResults(local, new Map(), mergeSearchPages(lanes), limit)
  return { ...rows, items: rows.items.map(({ id, snippet }) => [id, snippet]) }
}

test('keeps the original body callback and looks up only the optional searchHistory method for every query', async () => {
  const nativeCalls = []
  const providerCalls = []
  const nativeSearch = async function* (...args) {
    nativeCalls.push(args)
    yield { type: 'matches', items: bodyPage.items }
    yield { type: 'done', available: true, complete: true, hasMore: bodyPage.hasMore }
  }
  const f = fixture({ nativeSearch })
  plugin.apply(f.ctx)
  try {
    const replacement = f.ctx.slots.entriesOfSlot()[0]
    const { searchSessions, searchHistory } = replacement.inject()
    const key = 'sessionTitleHistorySearch'
    assert.equal(searchSessions, nativeSearch)
    assert.equal(replacement.inject().searchHistory, searchHistory)
    assert.equal(searchHistory('Earlier name', new AbortController().signal, 'all'), undefined)
    f.ctx.setService(key, { search() { assert.fail('legacy combined search cannot be called') } })
    assert.equal(searchHistory('Earlier name', new AbortController().signal, 'all'), undefined)
    f.ctx.setService(key, {
      page: historyPage,
      async searchHistory(...args) {
        providerCalls.push(args)
        return this.page
      },
    })
    for (const [filter, archive, bodyArchived] of [['default', 'unarchived', 'exclude'], ['show', 'all', 'include'], ['only', 'archived', 'only']]) {
      const run = launchSearch({ body: searchSessions, history: searchHistory, query: 'Earlier name', filter })
      await flushSearch()
      assert.deepEqual(providerCalls.at(-1), ['Earlier name', run.controller.signal, archive])
      assert.deepEqual(run.lanes.history, historyPage)
      assert.deepEqual(run.lanes.body, { status: 'ready', complete: true, ...bodyPage })
      assert.equal(nativeCalls.at(-1).length, 2)
      assert.deepEqual(nativeCalls.at(-1)[0], { query: 'Earlier name', archived: bodyArchived })
      assert.ok(nativeCalls.at(-1)[1] instanceof AbortSignal)
    }
    f.ctx.removeService(key)
    const run = launchSearch({ body: searchSessions, history: searchHistory })
    await flushSearch()
    assert.deepEqual(run.updates.at(-1), { body: { status: 'ready', complete: true, ...bodyPage } })
    assert.deepEqual(searchFeedback(run.lanes, 1), { pending: false, timedOut: false, failed: false, metadataOnly: false, noMatches: false })
  } finally {
    f.stop()
  }
})

for (const first of ['body', 'history']) {
  test(`publishes ${first} results immediately, retains their position at the cap, and combines duplicate snippets`, async () => {
    const body = Promise.withResolvers()
    const history = Promise.withResolvers()
    const nativePage = {
      items: [...bodyPage.items, { sessionId: 'delta', snippet: 'Second body match' },
        { sessionId: 'alpha', snippet: 'Redundant body snippet' }],
      hasMore: false,
    }
    const run = launchSearch({
      body: async function* () {
        const page = await body.promise
        if (page.items.length > 0) yield { type: 'matches', items: page.items }
        yield { type: 'done', available: true, complete: true, hasMore: page.hasMore }
      },
      history: () => history.promise,
    })
    try {
      if (first === 'body') body.resolve(nativePage)
      else history.resolve(historyPage)
      await flushSearch()
      assert.equal(searchFeedback(run.lanes, 3).pending, true)
      const before = sidebarRows(run.lanes, 'default', 3)
      assert.deepEqual(before.items, first === 'body'
        ? [['local', undefined], ['alpha', 'Body match'], ['delta', 'Second body match']]
        : [['local', undefined], ['beta', 'Old title: Earlier name'], ['alpha', 'Old title: Mine']])
      if (first === 'body') history.resolve(historyPage)
      else body.resolve(nativePage)
      await flushSearch()
      const after = sidebarRows(run.lanes)
      const capped = sidebarRows(run.lanes, 'default', 3)
      assert.deepEqual(after.items, first === 'body'
        ? [['local', undefined], ['alpha', 'Old title: Mine · Body match'], ['delta', 'Second body match'], ['beta', 'Old title: Earlier name']]
        : [['local', undefined], ['beta', 'Old title: Earlier name'], ['alpha', 'Old title: Mine · Body match'], ['delta', 'Second body match']])
      assert.deepEqual(capped.items.map(([id]) => id), before.items.map(([id]) => id))
      assert.equal(capped.hasMore, true)
      assert.equal(searchFeedback(run.lanes, 3).pending, false)
    } finally {
      run.controller.abort()
    }
  })
}

test('retains native archive and visibility filtering, page bounds, and native hasMore', () => {
  const lanes = {
    body: {
      status: 'ready', hasMore: true, complete: true,
      items: [
        { sessionId: 'gamma', snippet: 'Archived body' }, { sessionId: 'alpha', snippet: 'Body match' },
        { sessionId: 'child', snippet: 'Hidden child' }, { sessionId: 'blank', snippet: 'Hidden blank' },
      ],
    },
    history: { status: 'ready', items: [{ sessionId: 'gamma', snippet: 'Archived history' }], hasMore: false },
  }
  assert.deepEqual(sidebarRows(lanes, 'default'), { items: [['local', undefined], ['alpha', 'Body match']], hasMore: true })
  const archivedHit = ['gamma', 'Archived history · Archived body']
  assert.deepEqual(sidebarRows(lanes, 'only'), { items: [archivedHit], hasMore: true })
  assert.deepEqual(sidebarRows(lanes, 'show'), {
    items: [['local', undefined], archivedHit, ['alpha', 'Body match']], hasMore: true,
  })
  lanes.body.hasMore = false
  assert.deepEqual(sidebarRows(lanes, 'show', 2), { items: [['local', undefined], archivedHit], hasMore: true })
  assert.equal(sidebarRows(lanes, 'default').hasMore, false)
})

test('body deadline aborts only body, prevents late replies, and leaves history visible', async () => {
  const body = Promise.withResolvers()
  const history = Promise.withResolvers()
  const bodyAborted = Promise.withResolvers()
  const run = launchSearch({
    body: async function* (_req, signal) {
      signal.addEventListener('abort', () => bodyAborted.resolve(signal.reason), { once: true })
      const page = await body.promise
      if (!signal.aborted) {
        yield { type: 'matches', items: page.items }
        yield { type: 'done', available: true, complete: true, hasMore: page.hasMore }
      }
    },
    history: (_query, signal) => { assert.equal(signal.aborted, false); return history.promise },
    deadline: 1,
  })
  try {
    assert.equal((await bodyAborted.promise).name, 'TimeoutError')
    assert.equal(run.controller.signal.aborted, false)
    assert.deepEqual(searchFeedback(run.lanes, 0), { pending: true, timedOut: true, failed: false, metadataOnly: false, noMatches: false })
    history.resolve(historyPage)
    await flushSearch()
    assert.deepEqual(searchFeedback(run.lanes, 2), { pending: false, timedOut: true, failed: false, metadataOnly: false, noMatches: false })
    assert.deepEqual(mergeSearchPages(run.lanes).items, historyPage.items.map(hit => ({ ...hit, field: 'prompt', highlights: [] })))
    const count = run.updates.length
    body.resolve(bodyPage)
    await flushSearch()
    assert.equal(run.updates.length, count)
  } finally {
    run.controller.abort()
  }
})

test('history timeout is not an empty result and does not prevent the body lane from finishing', async () => {
  for (const [page, count] of [[bodyPage, 1], [emptyPage, 0]]) {
    const body = Promise.withResolvers()
    const run = launchSearch({
      body: async function* () {
        const res = await body.promise
        if (res.items.length > 0) yield { type: 'matches', items: res.items }
        yield { type: 'done', available: true, complete: true, hasMore: res.hasMore }
      },
      history: async () => ({ status: 'timeout' }),
    })
    try {
      await flushSearch()
      assert.deepEqual(searchFeedback(run.lanes, 0), { pending: true, timedOut: true, failed: false, metadataOnly: false, noMatches: false })
      body.resolve(page)
      await flushSearch()
      assert.deepEqual(mergeSearchPages(run.lanes).items, page.items)
      assert.deepEqual(searchFeedback(run.lanes, count), { pending: false, timedOut: true, failed: false, metadataOnly: false, noMatches: false })
    } finally {
      run.controller.abort()
    }
  }
})

test('one failing lane cannot hide the other, and successful empty searches still show no matches', async () => {
  const failedBody = launchSearch({ body: () => { throw new Error('native failure') }, history: async () => historyPage })
  const failedHistory = launchSearch({ body: bodyStream(bodyPage), history: async () => { throw new Error('provider failure') } })
  const empty = launchSearch({ body: bodyStream(emptyPage), history: async () => ({ status: 'ready', ...emptyPage }) })
  await flushSearch()
  assert.equal(failedBody.lanes.body.status, 'error')
  assert.deepEqual(mergeSearchPages(failedBody.lanes).items, historyPage.items.map(hit => ({ ...hit, field: 'prompt', highlights: [] })))
  assert.equal(failedHistory.lanes.history.status, 'unavailable')
  assert.deepEqual(mergeSearchPages(failedHistory.lanes).items, bodyPage.items)
  assert.deepEqual(searchFeedback(empty.lanes, 0), { pending: false, timedOut: false, failed: false, metadataOnly: false, noMatches: true })
})

test('cancellation aborts both lanes and drops late replies after a query or archive change', async () => {
  const body = Promise.withResolvers()
  const history = Promise.withResolvers()
  const stale = launchSearch({
    query: 'old', filter: 'default',
    body: async function* (_req, signal) {
      signal.addEventListener('abort', () => body.reject(signal.reason), { once: true })
      await body.promise
    },
    history: (_query, signal) => {
      signal.addEventListener('abort', () => { assert.equal(signal.reason, reason) }, { once: true })
      return history.promise // Simulate a service that ignores cancellation and resolves late.
    },
  })
  const reason = new DOMException('Search superseded', 'AbortError')
  stale.controller.abort(reason)
  assert.equal(await body.promise.catch(error => error), reason)
  const fresh = launchSearch({ query: 'new', filter: 'only', body: bodyStream(bodyPage), history: () => undefined })
  history.resolve(historyPage)
  await flushSearch()
  assert.deepEqual(stale.updates, [{ history: { status: 'pending' } }])
  assert.deepEqual(fresh.updates.at(-1), { body: { status: 'ready', complete: true, ...bodyPage } })
})

test('keeps the native view active when its binding is incompatible', () => {
  storage.clear()
  const f = fixture({ compatible: false })
  plugin.apply(f.ctx)
  try {
    assert.deepEqual(f.bySlot('sidebar.workspaces'), [f.native])
    assert.equal(f.menu.size, 0)
  } finally {
    f.stop()
  }
})

test('migrates a valid watched default without changing order, the ordinary view or Watch Mode', async () => {
  storage.clear()
  setSaved('["alpha","beta"]')
  storage.setItem(LIST_VIEW_KEY, 'attention')
  storage.setItem(DEFAULT_VIEW_KEY, 'collapsed')
  storage.setItem(WATCH_MODE_STORAGE_KEY, 'true')
  const form = createTestConfigForm({ view: 'all' })
  const watched = createWatched(storage, form)
  assert.equal(watched.getSnapshot().view, 'collapsed')
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(form.writes, [{ kind: 'mutate', ops: [{ op: 'set', path: ['view'], value: 'collapsed' }], expectedRevision: 1 }])
  assert.equal(storage.getItem(DEFAULT_VIEW_KEY), null)
  assert.equal(saved(), '["alpha","beta"]')
  assert.equal(storage.getItem(LIST_VIEW_KEY), 'attention')
  assert.equal(storage.getItem(WATCH_MODE_STORAGE_KEY), 'true')
  watched.dispose()
  assert.equal(form.listenerCount, 0)
  for (const invalid of ['', 'inactive', 'toString', '__proto__', '"collapsed"', 'ATTENTION']) {
    storage.setItem(DEFAULT_VIEW_KEY, invalid)
    const next = createTestConfigForm({ view: 'all' })
    assert.equal(createWatched(storage, next).getSnapshot().view, 'all')
    assert.deepEqual(next.writes, [])
    assert.equal(storage.getItem(DEFAULT_VIEW_KEY), invalid)
  }
})

test('first ready updates only untouched sections, including when the old store is blocked', () => {
  const blocked = createMemoryStorage()
  blocked.setBlocked(true)
  const form = createTestConfigForm()
  const untouched = createWatched(blocked, form)
  const cycled = createWatched(undefined, form)
  const added = createWatched(createMemoryStorage(), form)
  cycled.cycleView()
  added.watch('beta', 'Beta')
  form.publish({ status: 'ready', value: { view: 'attention' }, user: { view: 'attention' }, base: { view: 'all' }, revision: 3 })
  assert.equal(untouched.getSnapshot().view, 'attention')
  assert.equal(cycled.getSnapshot().view, 'collapsed')
  assert.equal(added.getSnapshot().view, 'all')
  assert.deepEqual(form.writes, [])
})

test('keeps the page view through profile changes, storage events and sidebar remounts', async () => {
  storage.clear()
  setSaved('["alpha"]')
  const form = createTestConfigForm({ view: 'collapsed' })
  const f = fixture({ startEmpty: true, form })
  plugin.apply(f.ctx)
  try {
    storage.setItem(DEFAULT_VIEW_KEY, 'all')
    listeners.get('storage')?.({ key: DEFAULT_VIEW_KEY })
    f.mountNative()
    const watched = f.ctx.slots.entriesOfSlot()[0].inject().section.watched
    assert.equal(watched.getSnapshot().view, 'collapsed')
    assert.equal(watched.defaultView.profile.getSnapshot().view, 'collapsed')
    watched.cycleView()
    assert.equal(await watched.defaultView.profile.set('view', 'all'), true)
    f.unmountNative()
    assert.equal(f.bySlot().length, 0)
    f.mountNative()
    const remounted = f.ctx.slots.entriesOfSlot()[0].inject().section.watched
    assert.equal(remounted.getSnapshot().view, 'attention')
    storage.clear()
    listeners.get('storage')?.({ key: null })
    assert.equal(remounted.defaultView.profile.getSnapshot().view, 'all')
    assert.equal(remounted.getSnapshot().view, 'attention')
    assert.deepEqual(remounted.getSnapshot().ids, [])
  } finally {
    f.stop()
  }
})

test('cycles the header view, reopens it for new sessions, and keeps it out of storage', () => {
  storage.clear()
  setSaved('["alpha","beta"]')
  const watched = createWatched(storage)
  const views = []
  watched.subscribe(() => views.push(watched.getSnapshot().view))
  assert.equal(watched.getSnapshot().view, 'all')
  watched.cycleView()
  watched.cycleView()
  assert.equal(watched.getSnapshot().view, 'attention')
  // Reordering, removing, and re-adding a present session keep the partial view.
  watched.place('beta', { id: 'alpha', half: 'before' })
  watched.watch('beta', 'Beta')
  watched.unwatch('alpha', 'Alpha')
  assert.equal(watched.getSnapshot().view, 'attention')
  watched.cycleView()
  watched.cycleView()
  assert.equal(watched.getSnapshot().view, 'collapsed')
  // A newly added session must not land in a hidden section.
  watched.place('gamma')
  assert.equal(watched.getSnapshot().view, 'all')
  watched.cycleView()
  watched.watch('alpha', 'Alpha')
  assert.equal(watched.getSnapshot().view, 'all')
  assert.deepEqual(views, ['collapsed', 'attention', 'attention', 'attention', 'all', 'collapsed', 'all', 'collapsed', 'all'])
  assert.equal(saved(), '["beta","gamma","alpha"]')
  assert.equal(createWatched(storage).getSnapshot().view, 'all')
})

test('needs attention matches the session list toggle criterion', () => {
  const list = {
    byId: {
      idle: session('idle'), current: session('current'), pinned: session('pinned'), draft: session('draft'),
      approval: session('approval'), plan: session('plan'), question: session('question'),
      running: session('running', { running: true }), stopped: session('stopped', { running: true }),
      unread: session('unread'), parent: session('parent'), quietParent: session('quietParent'),
      child: session('child', { origin: 'subagent', running: true }), quietChild: session('quietChild', { origin: 'subagent' }),
    },
    projectionsBySession: {
      parent: { values: { subagentCatalog: [{ id: 'child' }] } },
      quietParent: { values: { subagentCatalog: [{ id: 'quietChild' }] } },
    },
  }
  const statuses = new Map([
    ['approval', { pendingInteraction: { kind: 'approval' } }],
    ['plan', { pendingInteraction: { kind: 'plan-review' } }],
    ['question', { pendingInteraction: { kind: 'question' } }],
    ['stopped', { running: false }],
    ['unread', { completionUnread: true }],
    ['idle', { running: false, completionUnread: false }],
  ])
  const context = { list, statuses, pinned: new Set(['pinned']), current: 'current', drafts: new Set(['draft']) }
  for (const id of ['current', 'pinned', 'draft', 'approval', 'plan', 'question', 'running', 'unread', 'parent']) {
    assert.equal(needsAttention(id, context), true, id)
  }
  // The live status outranks the catalog's running flag, and idle children leave the parent quiet.
  for (const id of ['idle', 'stopped', 'quietParent', 'missing']) {
    assert.equal(needsAttention(id, context), false, id)
  }
  assert.equal(needsAttention('draft', { ...context, drafts: undefined }), false)
})

test('passes the optional draft service to the browser and releases it', () => {
  storage.clear()
  const f = fixture()
  plugin.apply(f.ctx)
  try {
    const drafts = f.ctx.slots.entriesOfSlot()[0].inject().section.watchedDrafts
    assert.deepEqual([...drafts.getSnapshot()], [])
    const [{ names, apply }] = f.injections
    assert.deepEqual(names, ['sessionDraftIndicators'])
    let notify
    const disposers = []
    const service = { getSnapshot: () => new Set(['alpha']), subscribe(listener) { notify = listener; return () => { notify = undefined } } }
    apply({ get: () => service, effect(run) { disposers.push(run()) } })
    let changes = 0
    const stop = drafts.subscribe(() => { changes += 1 })
    assert.deepEqual([...drafts.getSnapshot()], ['alpha'])
    notify()
    for (const dispose of disposers) dispose()
    stop()
    assert.equal(changes, 2)
    assert.equal(notify, undefined)
    assert.deepEqual([...drafts.getSnapshot()], [])
    // A provider without the snapshot contract is ignored.
    apply({ get: () => ({ subscribe() {} }), effect() { throw new Error('unexpected effect') } })
    assert.deepEqual([...drafts.getSnapshot()], [])
  } finally {
    f.stop()
  }
})

type ElementNode = { type?: unknown; props?: Record<string, unknown> }

function expandNode(node: unknown, shouldExpand: (type: unknown) => boolean): unknown {
  if (Array.isArray(node)) return node.map(child => expandNode(child, shouldExpand))
  if (node === null || typeof node !== 'object') return node
  const element = node as ElementNode
  if (typeof element.type === 'function' && shouldExpand(element.type)) {
    return expandNode((element.type as (props: Record<string, unknown>) => unknown)(element.props ?? {}), shouldExpand)
  }
  if (element.props?.children === undefined) return element
  return {
    ...element,
    props: { ...element.props, children: expandNode(element.props.children, shouldExpand) },
  }
}

function collectElements(node: unknown, match: (element: ElementNode) => boolean, found: ElementNode[] = []): ElementNode[] {
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, match, found)
    return found
  }
  if (node === null || typeof node !== 'object') return found
  const element = node as ElementNode
  if (match(element)) found.push(element)
  collectElements(element.props?.children, match, found)
  return found
}

function findElement(node: unknown, match: (element: ElementNode) => boolean): ElementNode | undefined {
  return collectElements(node, match)[0]
}

test('renders the watched section header aligned with sidebar section headers', () => {
  const TooltipStub = ({ children }: { children?: unknown }) => children
  let nextId = 0
  const react = {
    ...require('react'),
    useId: () => `:watched-${nextId++}:`,
  }
  const { plugin: areaPlugin } = loadClientBundle(BUNDLE_URL, {
    expectedId: BUNDLE_ID,
    react,
    primitives: { HoverCardGroup: ({ children }: { children?: unknown }) => children, Tooltip: TooltipStub },
  })
  const { Fold, WatchedArea: Area } = areaPlugin.__test
  const drag = {
    source: null, overTop: false, overList: false, marker: undefined,
    hoverTop: () => false, leaveTop: () => {}, dropTop: () => false,
    beginTop: () => {}, endTop: () => {}, beginList: () => {}, endList: () => false,
    hoverList: () => false, leaveList: () => {}, dropList: () => false,
  }
  const shouldExpand = (type: unknown) => type === TooltipStub || type === Fold
  const renderArea = (view: 'all' | 'collapsed' | 'attention', onCycleView: () => void, attention = new Set(['alpha'])) => {
    nextId = 0
    return expandNode(Area({
      rows: [{ id: 'alpha', title: 'Alpha' }, { id: 'beta', title: 'Beta' }],
      view,
      attention,
      onCycleView,
      drag,
      label: (key: string) => key,
      currentId: 'alpha',
    }), shouldExpand)
  }

  let cycles = 0
  const allTree = renderArea('all', () => { cycles += 1 })
  const header = findElement(allTree, element => element.type === 'header' && element.props?.['data-dsh-watched-sessions-header'] === '')
  assert.ok(header)
  const heading = findElement(header, element => element.type === 'h2')
  assert.ok(heading)
  const button = findElement(heading, element => element.type === 'button')
  assert.ok(button?.props)
  assert.equal(button.props.title, undefined)
  assert.equal(button.props['data-view'], 'all')
  assert.equal(button.props['aria-expanded'], true)
  assert.equal(button.props['aria-label'], 'collapse')
  const controlsId = button.props['aria-controls']
  assert.equal(typeof controlsId, 'string')

  const children = Array.isArray(button.props.children) ? button.props.children : [button.props.children]
  const labelGroup = children[0] as ElementNode
  const arrowGroup = children[1] as ElementNode
  assert.equal(labelGroup.type, 'span')
  assert.equal(arrowGroup.type, 'span')
  assert.equal(arrowGroup.props?.['aria-hidden'], 'true')
  const labelSpans = collectElements(labelGroup, element => element.type === 'span' && element !== labelGroup)
  assert.deepEqual(labelSpans.map(span => span.props?.children), ['section', 2])
  assert.equal(labelSpans[1].props?.['aria-hidden'], 'true')
  assert.ok(findElement(arrowGroup, element => element.type === 'svg'))

  const paneOf = (tree: unknown) => findElement(tree, element => element.type === 'div' && element.props?.id === controlsId)
  assert.equal(paneOf(allTree)?.props?.inert, undefined)
  assert.equal(paneOf(allTree)?.props?.['data-open'], '')

  ;(button.props.onClick as () => void)()
  assert.equal(cycles, 1)

  const collapsedTree = renderArea('collapsed', () => {})
  const collapsedButton = findElement(collapsedTree, element => element.type === 'button' && element.props?.['data-view'] !== undefined)
  assert.equal(collapsedButton?.props?.['data-view'], 'collapsed')
  assert.equal(collapsedButton?.props?.['aria-expanded'], false)
  assert.equal(collapsedButton?.props?.['aria-label'], 'attention')
  assert.equal(paneOf(collapsedTree)?.props?.inert, true)
  assert.equal(paneOf(collapsedTree)?.props?.['data-open'], undefined)

  const attentionTree = renderArea('attention', () => {})
  const attentionButton = findElement(attentionTree, element => element.type === 'button' && element.props?.['data-view'] !== undefined)
  assert.equal(attentionButton?.props?.['data-view'], 'attention')
  assert.equal(attentionButton?.props?.['aria-expanded'], true)
  assert.equal(attentionButton?.props?.['aria-label'], 'expand')
  assert.equal(paneOf(attentionTree)?.props?.inert, undefined)
  assert.equal(paneOf(attentionTree)?.props?.['data-open'], '')
  const activeNote = findElement(attentionTree, element => element.type === 'div' && element.props?.children === 'empty')
  assert.equal(activeNote?.props?.role, undefined)

  const quietAttentionTree = renderArea('attention', () => {}, new Set())
  const quietNote = findElement(quietAttentionTree, element => element.type === 'div' && element.props?.children === 'empty')
  assert.equal(quietNote?.props?.role, 'status')

  const bundle = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const match = bundle.match(/const __WATCHED_STYLES__ = ("[^\n]+");/)
  assert.ok(match)
  const styles = JSON.parse(match[1]) as string
  assert.match(styles, /\.watched_area\s*\{[^}]*min-inline-size:\s*0/)
  assert.match(styles, /\.watched_areaOpen\s*\{[^}]*margin-bottom:\s*6px/)
  assert.match(styles, /\.watched_note\s*\{[^}]*height:\s*28px[^}]*color:\s*var\(--dsw-alias-label-caption\)/s)
  assert.match(styles, /\.watched_fold\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/)
  assert.match(styles, /\.watched_foldInner\s*\{[^}]*min-inline-size:\s*0/)
  assert.match(styles, /\.watched_rows\s*\{[^}]*overflow-x:\s*hidden/)
  assert.match(styles, /\.watched_header\s*\{[^}]*block-size:\s*36px/)
  assert.match(styles, /\.watched_header h2\s*\{[^}]*margin-inline-start:\s*calc\(var\(--dsh-sidebar-row-padding,\s*12px\)\s*-\s*5px\)/)
  assert.match(styles, /\.watched_heading\s*\{[^}]*padding-inline-start:\s*4px;[^}]*color:\s*var\(--dsw-alias-label-tertiary\)/s)
  assert.match(styles, /\.watched_labelGroup\s*\{[^}]*align-items:\s*baseline;[^}]*gap:\s*6px;/s)
  assert.match(styles, /\.watched_heading:hover,\s*\.watched_heading:hover \.watched_arrow\s*\{\s*color:\s*var\(--dsw-alias-label-secondary\);?\s*\}/)
  assert.match(styles, /\.watched_heading:focus-visible\s*\{\s*outline:\s*var\(--dsw-focus-ring-width,\s*1px\) solid var\(--dsw-focus-ring-color,\s*var\(--dsw-alias-state-business-primary\)\);\s*outline-offset:\s*-2px;?\s*\}/)
  assert.match(styles, /\.watched_arrow path\s*\{[^}]*stroke-opacity:\s*0/)
  assert.match(styles, /\.watched_heading\[data-view=attention\] \.watched_arrow path\s*\{\s*fill-opacity:\s*0;\s*stroke-opacity:\s*1;?\s*\}/)
})

test('persists watch mode preference and handles storage failures', () => {
  storage.clear()
  const wm = createWatchMode(storage)
  assert.equal(wm.getSnapshot(), false)
  let notifications = 0
  const unsub = wm.subscribe(() => { notifications += 1 })
  assert.equal(wm.setEnabled(false), true)
  assert.equal(notifications, 0)
  assert.equal(wm.setEnabled(true), true)
  assert.equal(notifications, 1)
  assert.equal(storage.getItem(WATCH_MODE_STORAGE_KEY), 'true')
  storage.setItem(WATCH_MODE_STORAGE_KEY, 'false')
  wm.sync()
  assert.equal(wm.getSnapshot(), false)
  assert.equal(notifications, 2)
  unsub()

  const broken = createMemoryStorage()
  broken.setBlocked(true)
  const brokenMode = createWatchMode(broken)
  assert.equal(brokenMode.getSnapshot(), false)
  assert.equal(brokenMode.setEnabled(true), false)
  assert.equal(brokenMode.getSnapshot(), true)
})

test('formats elapsed durations compactly across units', () => {
  const format = (key: string, params?: Record<string, unknown>) => {
    const map: Record<string, string> = {
      durationS: `${params?.s}s`,
      durationM: `${params?.m}m`,
      durationMS: `${params?.m}m ${params?.s}s`,
      durationH: `${params?.h}h`,
      durationHM: `${params?.h}h ${params?.m}m`,
      durationD: `${params?.d}d`,
      durationDH: `${params?.d}d ${params?.h}h`,
    }
    return map[key] ?? key
  }
  assert.equal(formatDuration(-500, format), '0s')
  assert.equal(formatDuration(Number.NaN, format), '0s')
  assert.equal(formatDuration(45_900, format), '45s')
  assert.equal(formatDuration(60_000, format), '1m')
  assert.equal(formatDuration(95_000, format), '1m 35s')
  assert.equal(formatDuration(3_600_000, format), '1h')
  assert.equal(formatDuration((2 * 3600 + 15 * 60) * 1000, format), '2h 15m')
  assert.equal(formatDuration(86_400_000, format), '1d')
  assert.equal(formatDuration((3 * 86400 + 4 * 3600) * 1000, format), '3d 4h')
})

test('isolates slow sessions per request, respects timeout and AbortSignal polyfills, and retries errors', async () => {
  const seenUrls: string[] = []
  const errors: unknown[] = []
  let failSlow = false
  let releaseHang!: () => void
  const hangGate = new Promise<void>(resolve => { releaseHang = resolve })

  const client = createRuntimeClient({
    baseURI: () => 'http://localhost:47311/base/',
    timeoutMs: 80,
    errorRetryBaseMs: 25,
    onError: error => { errors.push(error) },
    fetch: async (input, init) => {
      assert.equal(typeof input, 'string')
      assert.equal(init?.credentials, 'same-origin')
      assert.equal(init?.cache, 'no-store')
      seenUrls.push(input as string)
      const id = new URL(input as string).searchParams.get('id')
      if (id === 'hang') {
        await new Promise((resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true })
          void hangGate.then(resolve)
        })
        return new Response('timed-out', { status: 503 })
      }
      if (id === 'slow-fail' && !failSlow) {
        failSlow = true
        return new Response('temp-fail', { status: 500 })
      }
      return Response.json({ runtimes: { [id!]: { completedMs: 2_500, runningSince: null } } })
    },
  })

  const origAny = AbortSignal.any
  const origTimeout = AbortSignal.timeout
  ;(AbortSignal as unknown as { any?: unknown }).any = undefined
  ;(AbortSignal as unknown as { timeout?: unknown }).timeout = undefined

  try {
    const stopHang = client.track('hang', '1:0:0', false)
    const stopFast = client.track('fast', '1:0:0', false)
    const stopRetry = client.track('slow-fail', '1:0:0', false)

    // Fast session resolves immediately despite a hung sibling and missing AbortSignal.any/timeout.
    await new Promise(resolve => setTimeout(resolve, 45))
    assert.deepEqual(client.getEntry('fast'), { status: 'ready', completedMs: 2_500, runningSince: null })
    // Transient 500 transitions out of loading and recovers automatically via backoff retry.
    await new Promise(resolve => setTimeout(resolve, 60))
    assert.deepEqual(client.getEntry('slow-fail'), { status: 'ready', completedMs: 2_500, runningSince: null })
    // Hung session hits timeoutMs, leaves loading for error, and logs via onError.
    await new Promise(resolve => setTimeout(resolve, 40))
    assert.deepEqual(client.getEntry('hang'), { status: 'error' })
    assert.ok(errors.length >= 1)
    assert.ok(seenUrls.some(url => url.startsWith('http://localhost:47311/base/api/watched-sessions/runtime?')))

    stopHang()
    stopFast()
    stopRetry()
  } finally {
    releaseHang()
    AbortSignal.any = origAny
    AbortSignal.timeout = origTimeout
    client.dispose()
  }
})

test('resets failed/in-flight runtime requests on connection/reset and supports page transport fetch', async t => {
  const page = globalThis as { __DSH_TRANSPORT__?: unknown }
  const originalTransport = page.__DSH_TRANSPORT__
  t.after(() => { page.__DSH_TRANSPORT__ = originalTransport })
  const transportRequests: string[] = []
  let failMode = true

  page.__DSH_TRANSPORT__ = {
    fetch: async (input: string) => {
      transportRequests.push(input)
      const id = new URL(input, 'http://localhost/').searchParams.get('id')!
      if (failMode) return new Response('offline', { status: 503 })
      return Response.json({ runtimes: { [id]: { completedMs: 9_000, runningSince: null } } })
    },
  }

  const client = createRuntimeClient({ errorRetryBaseMs: 5_000 })
  try {
    const stopReady = client.track('ready-one', '1:0:0', false)
    failMode = false
    await new Promise(resolve => setTimeout(resolve, 40))
    assert.deepEqual(client.getEntry('ready-one'), { status: 'ready', completedMs: 9_000, runningSince: null })
    assert.ok(transportRequests[0].startsWith('api/watched-sessions/runtime?id=ready-one'))

    failMode = true
    const stopErr = client.track('err-one', '1:0:0', false)
    await new Promise(resolve => setTimeout(resolve, 40))
    assert.deepEqual(client.getEntry('err-one'), { status: 'error' })

    // reset() immediately retries errored entries while keeping existing ready entries visible.
    failMode = false
    client.reset()
    assert.deepEqual(client.getEntry('ready-one'), { status: 'ready', completedMs: 9_000, runningSince: null })
    assert.deepEqual(client.getEntry('err-one'), { status: 'loading' })
    await new Promise(resolve => setTimeout(resolve, 50))
    assert.deepEqual(client.getEntry('err-one'), { status: 'ready', completedMs: 9_000, runningSince: null })

    stopReady()
    stopErr()
  } finally {
    client.dispose()
  }

  // Host connection/reset emits runtime.reset() cleanly for active subscribers.
  failMode = true
  storage.clear()
  const f = fixture()
  plugin.apply(f.ctx)
  try {
    const replacement = f.ctx.slots.entriesOfSlot()[0]
    const rt = replacement.inject().section.runtime
    const stop = rt.track('alpha', '1:0:0', false)
    await t.waitFor(() => assert.deepEqual(rt.getEntry('alpha'), { status: 'error' }))
    assert.equal(transportRequests.at(-1), 'api/watched-sessions/runtime?id=alpha')
    f.emit('connection/reset')
    assert.deepEqual(rt.getEntry('alpha'), { status: 'loading' })
    stop()
  } finally {
    f.stop()
  }
})

test('batches runtime requests when configured, caches hits, retries status races, and stops clock when idle', async () => {
  const requests: URL[] = []
  let now = 10_000
  let mode: 'ok' | 'race' | 'fail' = 'ok'
  const client = createRuntimeClient({
    batchLimit: 50,
    errorRetryBaseMs: 5_000,
    onError: () => {},
    baseURI: () => 'http://localhost:47311/',
    now: () => now,
    fetch: async (input) => {
      const url = input instanceof URL ? input : new URL(String(input))
      requests.push(url)
      if (mode === 'fail') return new Response('err', { status: 500 })
      const idsRequested = url.searchParams.getAll('id')
      const runtimes = Object.fromEntries(idsRequested.map(id => [
        id,
        id === 'live'
          ? { completedMs: 5_000, runningSince: mode === 'race' ? null : 9_000 }
          : { completedMs: 12_000, runningSince: null },
      ]))
      if (mode === 'race') mode = 'ok'
      return Response.json({ runtimes })
    },
  })

  try {
    let ticks = 0
    const stopA = client.track('alpha', '1:0:0', false)
    const stopB = client.track('live', '2:1:0', true)
    const stopB2 = client.track('live', '2:1:0', true)
    assert.deepEqual(client.getEntry('alpha'), { status: 'loading' })

    await new Promise(resolve => setTimeout(resolve, 40))
    assert.equal(requests.length, 1)
    assert.deepEqual(requests[0].searchParams.getAll('id'), ['alpha', 'live'])
    assert.deepEqual(client.getEntry('alpha'), { status: 'ready', completedMs: 12_000, runningSince: null })
    assert.deepEqual(client.getEntry('live'), { status: 'ready', completedMs: 5_000, runningSince: 9_000 })

    // Same signature does not trigger redundant network fetch.
    const stopADup = client.track('alpha', '1:0:0', false)
    await new Promise(resolve => setTimeout(resolve, 30))
    assert.equal(requests.length, 1)
    stopADup()
    stopA()

    const stopClock = client.subscribeClock(() => { ticks += 1 })
    now = 11_100
    await new Promise(resolve => setTimeout(resolve, 1_100))
    assert.ok(ticks >= 1)
    stopClock()

    // Status race retry when client thinks session is running but host returns runningSince: null once.
    mode = 'race'
    const stopRace = client.track('live', '3:1:0', true)
    await new Promise(resolve => setTimeout(resolve, 500))
    assert.equal(requests.length, 3)
    assert.deepEqual(client.getEntry('live'), { status: 'ready', completedMs: 5_000, runningSince: 9_000 })
    stopRace()
    stopB()
    stopB2()

    // Error state preserves pre-existing ready cache, marks fresh unknown entries as error.
    mode = 'fail'
    const stopErr = client.track('unknown', '1:0:0', false)
    await new Promise(resolve => setTimeout(resolve, 40))
    assert.deepEqual(client.getEntry('unknown'), { status: 'error' })
    stopErr()
  } finally {
    client.dispose()
  }
})

test('switches icons, titles, and overlay CSS in watch mode', () => {
  const TooltipStub = ({ children }: { children?: unknown }) => children
  let nextId = 0
  const react = {
    ...require('react'),
    useId: () => `:watch-${nextId++}:`,
  }
  const { plugin: uiPlugin } = loadClientBundle(BUNDLE_URL, {
    expectedId: BUNDLE_ID,
    react,
    primitives: { HoverCardGroup: ({ children }: { children?: unknown }) => children, Tooltip: TooltipStub },
  })

  const { EyeIcon, Fold, WatchIcon } = uiPlugin.__test
  const shouldExpand = (type: unknown) => [TooltipStub, Fold, EyeIcon, WatchIcon].includes(type)

  const dragAdding = {
    source: { origin: 'list', id: 'beta' }, overTop: false, overList: false, marker: undefined,
    hoverTop: () => false, leaveTop: () => {}, dropTop: () => false,
    beginTop: () => {}, endTop: () => {}, beginList: () => {}, endList: () => false,
    hoverList: () => false, leaveList: () => {}, dropList: () => false,
  }
  const areaWatch = expandNode(uiPlugin.__test.WatchedArea({
    rows: [{ id: 'alpha', title: 'Alpha' }],
    view: 'all',
    attention: new Set(),
    onCycleView: () => {},
    drag: dragAdding,
    label: (key: string) => key,
    currentId: undefined,
    watchMode: true,
  }), shouldExpand)

  const headerButton = findElement(areaWatch, element => element.type === 'button')
  assert.equal(headerButton?.props?.['aria-label'], 'watchCollapse')
  const titleSpan = findElement(headerButton, element => element.type === 'span' && element.props?.children === 'watchSection')
  assert.ok(titleSpan)
  assert.ok(findElement(areaWatch, element => element.type === 'svg' && element.props?.['data-dsh-watch-icon'] === 'watch'))
  assert.ok(findElement(areaWatch, element => element.type === 'span' && element.props?.children === 'watchDrop'))

  const dragReturning = { ...dragAdding, source: { origin: 'top', id: 'alpha' } }
  const returnWatch = expandNode(uiPlugin.__test.WatchedReturnTarget({
    drag: dragReturning,
    label: (key: string) => key,
    watchMode: true,
  }), shouldExpand)
  assert.ok(findElement(returnWatch, element => element.type === 'svg' && element.props?.['data-dsh-watch-icon'] === 'watch-off'))
  assert.ok(findElement(returnWatch, element => element.type === 'span' && element.props?.children === 'watchReturn'))

  const returnEye = expandNode(uiPlugin.__test.WatchedReturnTarget({
    drag: dragReturning,
    label: (key: string) => key,
    watchMode: false,
  }), shouldExpand)
  assert.ok(findElement(returnEye, element => element.type === 'svg' && element.props?.['data-dsh-watch-icon'] === 'eye-off'))

  assert.equal(uiPlugin.__test.WatchModeOverlay({ useWatchMode: (sel: (v: boolean) => boolean) => sel(false) }), null)
  const overlayOn = uiPlugin.__test.WatchModeOverlay({ useWatchMode: (sel: (v: boolean) => boolean) => sel(true) })
  const overlayStyle = findElement(overlayOn, element => element.type === 'style')
  assert.equal(typeof overlayStyle?.props?.children, 'string')
  const cssText = overlayStyle?.props?.children as string
  assert.match(cssText, /img\[src="data:image\/svg\+xml;base64,/)
  assert.match(cssText, /content: url\("data:image\/svg\+xml,/)
  assert.match(cssText, /\.Rows_timestamp\s*\{\s*display:\s*none;/)

  const builtCss = buildWatchModeCss('a', 'b')
  assert.match(builtCss, /img\[src="a"\],\s*img\[src="b"\]/)
})

test('the shared detail panel saves only the next view and reports failed writes without changing selection', async t => {
  storage.clear()
  const form = createTestConfigForm({ view: 'collapsed' })
  const dom = installDomEnvironment({ fromUrl: import.meta.url })
  Object.defineProperty(dom.window, 'localStorage', { value: storage, configurable: true })
  const uiBundle = loadClientBundle(BUNDLE_URL, { expectedId: BUNDLE_ID })
  const roots = uiBundle.createRootManager()
  const f = fixture({ form })
  uiBundle.plugin.apply(f.ctx)
  t.after(async () => {
    storage.setBlocked(false)
    await roots.unmountAllAsync()
    f.stop()
    dom.restore()
  })

  const { watched, watchMode } = f.ctx.slots.entriesOfSlot()[0].inject().section
  const [config] = f.bySlot('plugins.bundle.config')
  const summary = await roots.mountSlotAsync(config, { locale: f.ctx.locale, ownerProps: { view: 'summary' } })
  assert.equal(summary.container.innerHTML, '')
  await summary.unmountAsync()

  f.ctx.locale.setLocale('zh')
  const mounted = await roots.mountSlotAsync(config, { locale: f.ctx.locale, ownerProps: { view: 'page' } })
  const tablist = () => {
    const el = mounted.container.querySelector<HTMLElement>('[role="tablist"]')
    assert.ok(el)
    return el
  }
  const tabs = () => [...tablist().querySelectorAll<HTMLButtonElement>('[role="tab"]')]
  const tabByText = (label: string) => {
    const el = tabs().find(button => button.textContent === label)
    assert.ok(el, `missing tab "${label}"`)
    return el
  }

  assert.ok(mounted.container.querySelector('[data-dsh-watched-sessions-settings=""]'))
  const row = mounted.container.querySelector('[data-dsh-default-view=""]')
  assert.ok(row)
  assert.equal(row.getAttribute('data-knobs-wrap'), 'wide')
  assert.ok(tablist().id.length > 0)
  assert.equal(tablist().getAttribute('aria-label'), '常驻会话 · 默认视图')
  assert.deepEqual(tabs().map(tab => tab.textContent), ['全部', '收起', '需关注'])
  assert.deepEqual(tabs().map(tab => tab.getAttribute('aria-selected')), ['false', 'true', 'false'])
  assert.ok(mounted.container.textContent?.includes('下次打开或刷新页面时生效。'))
  const settingsCss = mounted.container.querySelector('style')?.textContent ?? ''
  assert.match(settingsCss, /\[data-dsh-aggregate-member\]/)
  assert.doesNotMatch(settingsCss, /--dsw-alias-card-fill/)
  assert.match(settingsCss, /@container \(max-width:\s*440px\)/)
  assert.match(settingsCss, /@container \(max-width:\s*520px\)/)

  await roots.act(async () => { f.ctx.locale.setLocale('en') })
  assert.equal(tablist().getAttribute('aria-label'), 'Watched sessions · Default view')
  assert.deepEqual(tabs().map(tab => tab.textContent), ['All', 'Collapsed', 'Needs attention'])
  assert.ok(mounted.container.textContent?.includes('Takes effect the next time you open or reload the page.'))
  await roots.act(async () => { f.ctx.locale.setLocale('zh') })

  await roots.act(async () => { form.setWritable(false) })
  assert.ok(tabs().every(tab => tab.disabled))
  await roots.act(async () => { form.setWritable(true) })
  form.setRejectWrites(true)
  await roots.act(async () => { tabByText('需关注').click() })
  assert.equal(tabByText('收起').getAttribute('aria-selected'), 'true')
  assert.equal(form.getSnapshot().value.view, 'collapsed')
  assert.equal(mounted.container.querySelector('[role="alert"]')?.textContent, '未能保存设置。')

  form.setRejectWrites(false)
  await roots.act(async () => { tabByText('需关注').click() })
  assert.equal(tabByText('需关注').getAttribute('aria-selected'), 'true')
  assert.ok(!mounted.container.querySelector('[role="alert"]'))
  assert.equal(watched.getSnapshot().view, 'collapsed')
  assert.equal(createWatched(storage, form).getSnapshot().view, 'attention')
  assert.equal(storage.getItem(DEFAULT_VIEW_KEY), null)

  const sw = mounted.container.querySelector<HTMLButtonElement>('[role="switch"]')
  assert.ok(sw)
  assert.equal(sw.getAttribute('aria-checked'), 'false')
  assert.equal(sw.getAttribute('aria-label'), '你在被做成表')
  await roots.act(async () => { sw.click() })
  assert.equal(watchMode.getSnapshot(), true)
  assert.equal(sw.getAttribute('aria-checked'), 'true')
  assert.equal(tabByText('需关注').getAttribute('aria-selected'), 'true')
})

test('watched timers compose with host extensions and never replace marks, actions or hover information', () => {
  const runtime = createRuntimeClient()
  try {
    const owner = { sessionId: 'alpha', displayTitle: 'Alpha' }
    const mark = { type: 'host extension' }
    const names = ['sidebar.session.row.leading', 'sidebar.workspaces.session.row.action',
      'sidebar.session.row.trailing', 'sidebar.session.row.hover']
    for (const enabled of [true, false]) {
      const calls = []
      const render = renderWatchedRow({
        renderSlot(name, props) { calls.push(name); assert.equal(props, owner); return mark },
        useSessions() { throw Error('renderer must not load session history') },
        useSessionStatus() { throw Error('renderer must not load session status') },
      }, runtime, key => key, enabled)
      for (const name of names) {
        const element = render(name, owner)
        if (!enabled || name.endsWith('leading') || name.endsWith('action')) {
          assert.equal(element, mark)
        } else {
          const [existing, badge] = element.props.children
          assert.equal(existing, mark)
          assert.equal(badge.props.runtime, runtime)
          assert.equal(badge.props.sessionId, owner.sessionId)
        }
      }
      assert.deepEqual(calls, names)
    }
  } finally {
    runtime.dispose()
  }
})

test('publishes deduplicated ordinary list scope, resets on teardown, and clears watched current from ordinary groups', () => {
  const scope = createOrdinaryListScope()
  assert.equal(scope.getSnapshot(), undefined)
  let notifications = 0
  const stopScope = scope.subscribe(() => { notifications += 1 })
  const first = { excludedIds: new Set(['alpha', 'beta']), archiveFilter: 'default' as const, viewingArchiveId: null }
  scope.publish(first)
  assert.equal(scope.getSnapshot(), first)
  assert.equal(notifications, 1)

  // Reordered equal Set with identical archiveFilter preserves identity and skips notification.
  scope.publish({ ...first, excludedIds: new Set(['beta', 'alpha']) })
  assert.equal(scope.getSnapshot(), first)
  assert.equal(notifications, 1)

  scope.publish({ ...first, archiveFilter: 'only' })
  assert.equal(notifications, 2)
  assert.equal(scope.getSnapshot()?.archiveFilter, 'only')

  scope.publish(undefined)
  assert.equal(scope.getSnapshot(), undefined)
  assert.equal(notifications, 3)
  stopScope()
  scope.publish(first)
  assert.equal(notifications, 3)

  // mountSessionList exposes ordinaryListScope on the replacement slot and clears it on unload.
  storage.clear()
  const f = fixture()
  plugin.apply(f.ctx)
  const injectedScope = f.ctx.slots.entriesOfSlot()[0].inject().ordinaryListScope
  assert.equal(typeof injectedScope?.getSnapshot, 'function')
  assert.equal(typeof injectedScope?.subscribe, 'function')
  injectedScope.publish(first)
  assert.equal(injectedScope.getSnapshot(), first)
  f.stop()
  assert.equal(injectedScope.getSnapshot(), undefined)

  // ordinaryCurrent and excludeWatchedGroups drop watched current/pinned/ungrouped rows from the ordinary tree.
  const excluded = new Set(['watched-pin', 'loose-watched'])
  assert.equal(ordinaryCurrent('watched-pin', excluded, false), undefined)
  assert.equal(ordinaryCurrent('ordinary', excluded, false), 'ordinary')
  assert.equal(ordinaryCurrent('ordinary', excluded, true), undefined)

  const workspaces = [
    { workspaceId: 'ws-a', path: '/a', title: 'A', createdAt: '2026-01-01T00:00:00Z', sessionIds: ['watched-pin', 'ordinary'] },
  ]
  const node = (id: string, pinned = false) => ({
    id, title: id, blank: false, running: false, runningSubagentCount: 0,
    completed: false, pinned, archived: false, updatedAt: 1,
  })
  const nativeGroups = [
    {
      key: 'ws-a', workspaceId: 'ws-a', cwd: '/a', createdAt: 0, label: 'A',
      sessionCount: 2, expanded: true, containsCurrent: true,
      sessions: [node('watched-pin', true), node('ordinary')],
    },
    {
      key: '', workspaceId: undefined, cwd: undefined, createdAt: undefined, label: '',
      sessionCount: 1, expanded: true, containsCurrent: false,
      sessions: [node('loose-watched')],
    },
  ]

  const whenWatchedCurrent = excludeWatchedGroups(nativeGroups, workspaces, excluded, 'watched-pin')
  assert.equal(whenWatchedCurrent.length, 1)
  assert.equal(whenWatchedCurrent[0].containsCurrent, false)
  assert.equal(whenWatchedCurrent[0].sessionCount, 1)
  assert.deepEqual(whenWatchedCurrent[0].sessions.map(s => s.id), ['ordinary'])

  const whenOrdinaryCurrent = excludeWatchedGroups(nativeGroups, workspaces, excluded, 'ordinary')
  assert.equal(whenOrdinaryCurrent.length, 1)
  assert.equal(whenOrdinaryCurrent[0].containsCurrent, true)
  assert.equal(whenOrdinaryCurrent[0].sessionCount, 1)
  assert.deepEqual(whenOrdinaryCurrent[0].sessions.map(s => s.id), ['ordinary'])

  // WatchedArea's own half-expanded attention criterion still retains the watched current or pinned session.
  const attentionCtx = {
    list: { byId: { 'watched-pin': session('watched-pin'), ordinary: session('ordinary') }, projectionsBySession: {} },
    statuses: new Map(),
    pinned: new Set(['watched-pin']),
    current: 'ordinary',
  }
  assert.equal(needsAttention('watched-pin', attentionCtx), true)
  assert.equal(needsAttention('watched-pin', { ...attentionCtx, pinned: new Set(), current: 'watched-pin' }), true)
})

test('Atlas only switches the applying page and releases its callback on unload', () => {
  storage.clear()
  const decl = JSON.parse(readFileSync(new URL('../atlas/settings.json', import.meta.url), 'utf8'))
  const values = ['all', 'collapsed', 'attention']
  assert.deepEqual(decl.preferences, [{ id: 'view', scope: 'profile', values }])
  assert.deepEqual(decl.items.map(i => [i.id, i.control]), [
    ['enabled', 'switch'], ['default-view', 'choice'],
  ])
  assert.deepEqual(decl.items[1].options.map(({ id, target }) => [id, target]), values.map(view => [view, { view }]))
  const form = createTestConfigForm({ view: 'all' })
  const f = fixture({ form })
  plugin.apply(f.ctx)
  const key = 'atlas:@miorin/dsh-watched-sessions#default-view'
  const svc = f.ctx.get(key)
  assert.equal(svc.version, 1)
  const watched = f.ctx.slots.entriesOfSlot()[0].inject().section.watched
  const other = createWatched(storage, form)
  form.replaceValue({ view: 'collapsed' })
  assert.throws(() => svc.view.applied('bad'), /Invalid list view/)
  assert.equal(watched.getSnapshot().view, 'all')
  svc.view.applied('collapsed')
  assert.equal(watched.getSnapshot().view, 'collapsed')
  assert.equal(other.getSnapshot().view, 'all')
  assert.equal(storage.getItem(DEFAULT_VIEW_KEY), null)
  assert.deepEqual(form.writes, [])
  other.dispose()
  f.stop()
  assert.equal(f.ctx.get(key), undefined)
  assert.equal(form.listenerCount, 0)
  svc.view.applied('attention')
  assert.equal(watched.getSnapshot().view, 'collapsed')
})

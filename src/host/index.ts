import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-session-query'
import type { SettingsDescriptor } from '@deepseek-ai/dsh-settings'
// Inline the public schema constructors from @deepseek-ai/schemastery 3.21.1-alpha.1, src/index.ts.
import z from '@deepseek-ai/schemastery'
import { isListView, NEXT_LIST_VIEW } from '@miorin/dsh-session-list/preferences'
import { registerFetchRoute } from '@miorin/dsh-http-bridge/host'
import { createRuntimeHandler, RUNTIME_PATH } from '../lib/runtime.js'

export const inject = ['connection', 'sessionQuery'] satisfies (keyof Context)[]

type PluginContext = Pick<Context, (typeof inject)[number] | 'effect' | 'logger' | 'fiber' | 'inject'>

const ENTRY_ID = 'dsh-watched-sessions'

export const Config = z.object({
  view: z.union(Object.keys(NEXT_LIST_VIEW).map(view => z.const(view))).default('all').volatile(),
})

function savedView({ user, value }: SettingsDescriptor) {
  if (!value || typeof value !== 'object' || !('view' in value) || !isListView(value.view)) return
  if (user === undefined || (user && typeof user === 'object' && !Array.isArray(user) && !Object.hasOwn(user, 'view'))) {
    return { state: 'inherited', value: value.view } as const
  }
  if (user && typeof user === 'object' && 'view' in user && user.view === value.view) {
    return { state: 'explicit', value: value.view } as const
  }
}

export function apply(ctx: PluginContext): void {
  ctx.inject(['settings'], (scope: Pick<Context, 'settings' | 'effect' | 'provide'>) => {
    scope.effect(() => scope.settings.configure({ auto: false }, ctx.fiber))
    let active = true
    function snapshot() {
      if (!active) return
      const row = scope.settings.describe({ redactSecrets: true }).find(row => row.ns === ENTRY_ID)
      const saved = row && savedView(row)
      if (saved) return { saved, revision: row.revision }
    }
    scope.provide(`atlas:@miorin/${ENTRY_ID}#default-view`, {
      version: 1,
      view: {
        read: () => snapshot()?.saved ?? { state: 'unavailable', reason: 'view' },
        async write(value: unknown) {
          if (!isListView(value)) throw new TypeError('Invalid list view')
          const row = snapshot()
          if (!row) throw new Error('List view unavailable')
          await scope.settings.update(ENTRY_ID, { view: value }, row.revision)
        },
      },
    })
    return () => { active = false }
  })

  const lifetime = new AbortController()
  const handle = createRuntimeHandler(ctx.sessionQuery, lifetime.signal, {
    onError: (id, error) => {
      ctx.logger?.warn?.('failed to read runtime for %s: %s', id, error instanceof Error ? error.message : String(error))
    },
  })
  // Connection admits exact Fetch routes only for authenticated owner peers.
  registerFetchRoute(ctx, {
    path: RUNTIME_PATH,
    methods: ['GET'],
    requestBody: 'buffered',
    description: 'dsh-watched-sessions: authenticated runtime route',
    handle: (request, { signal }) => handle(new Request(request, { signal })),
  })
}

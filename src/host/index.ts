import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-session-query'
import { registerFetchRoute } from '@miorin/dsh-http-bridge/host'
import { createRuntimeHandler, RUNTIME_PATH } from '../lib/runtime.js'

export const inject = ['connection', 'sessionQuery'] satisfies (keyof Context)[]

type PluginContext = Pick<Context, (typeof inject)[number] | 'effect' | 'logger'>

export function apply(ctx: PluginContext): void {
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

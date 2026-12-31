import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply, Config } from '../index.js'

const ns = 'dsh-watched-sessions'

test('the Host exposes only the live default view and rejects unsupported values', () => {
  const validate = value => Config['~standard'].validate(value)
  assert.equal(validate(undefined).value.view.get(), 'all')
  for (const view of ['all', 'collapsed', 'attention']) {
    const result = validate({ view })
    assert.deepEqual(Object.keys(result.value), ['view'])
    assert.equal(result.value.view.get(), view)
  }
  assert.ok(validate({ view: 'other' }).issues.some(issue => issue.path?.includes('view')))
})

test('Atlas uses the Host revision, surfaces conflicts and retires with the settings service', async () => {
  const row = { ns, revision: 4, user: {}, value: { view: 'all' } }
  const fiber = {}
  const calls = []
  let view, dispose
  apply({
    fiber,
    connection: { fetch: { register() { return () => {} } } },
    sessionQuery: {},
    effect(run) { run() },
    inject(deps, register) {
      assert.deepEqual(deps, ['settings'])
      dispose = register({
        effect(run) { run() },
        settings: {
          configure(options, owner) {
            assert.deepEqual(options, { auto: false })
            assert.equal(owner, fiber)
            calls.push(options)
            return () => {}
          },
          describe: () => [row],
          async update(id, patch, expected) {
            calls.push([id, patch, expected])
            if (row.revision !== expected || expected === 5) throw Error('conflict')
            row.user = row.value = patch
            row.revision++
          },
        },
        provide(key, api) {
          assert.equal(key, `atlas:@miorin/${ns}#default-view`)
          assert.equal(api.version, 1)
          view = api.view
        },
      })
    },
  })
  assert.deepEqual(view.read(), { state: 'inherited', value: 'all' })
  await assert.rejects(view.write('other'), /Invalid list view/)
  await view.write('collapsed')
  assert.deepEqual(view.read(), { state: 'explicit', value: 'collapsed' })
  await assert.rejects(view.write('attention'), /conflict/)
  assert.deepEqual(view.read(), { state: 'explicit', value: 'collapsed' })
  row.user = { view: 'all' }
  assert.equal(view.read().state, 'unavailable')
  await assert.rejects(view.write('attention'), /unavailable/)
  row.user = {}
  dispose()
  assert.equal(view.read().state, 'unavailable')
  await assert.rejects(view.write('all'), /unavailable/)
  assert.deepEqual(calls, [{ auto: false }, [ns, { view: 'collapsed' }, 4], [ns, { view: 'attention' }, 5]])
})

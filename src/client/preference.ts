import { createPreferenceField, type PreferenceStorageLike } from '@miorin/dsh-client-preferences/storage'

export type PreferenceStorage = PreferenceStorageLike | undefined

/** Watch Mode can run in memory. A preference for the next page needs a successful write. */
export function createPreference<T extends string | boolean>(
  storage: PreferenceStorage,
  key: string,
  decode: (value: string | null) => T,
  onWriteFailure: 'keep' | 'temporary',
) {
  const field = createPreferenceField<T>({
    key,
    storage: storage ?? null,
    onWriteFailure,
    listenStorage: false,
    codec: {
      parse: decode,
      format: value => String(value),
      equals: Object.is,
    },
  })
  return {
    getSnapshot: field.getSnapshot,
    subscribe: field.subscribe,
    set: field.set,
    sync: field.sync,
  }
}

export type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'> | undefined

/** Watch Mode can run in memory. A preference for the next page needs a successful write. */
export function createPreference<T extends string | boolean>(
  storage: PreferenceStorage,
  key: string,
  decode: (value: string | null) => T,
  onWriteFailure: 'keep' | 'temporary',
) {
  function read(): T {
    try {
      return decode(storage?.getItem(key) ?? null)
    } catch {
      return decode(null)
    }
  }

  let value = read()
  const listeners = new Set<() => void>()

  function publish(next: T): void {
    if (next === value) return
    value = next
    for (const listener of listeners) listener()
  }

  return {
    getSnapshot: () => value,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    set(next: T): boolean {
      const encoded = String(next)
      if (decode(encoded) !== next) return false
      let persisted = storage !== undefined
      try {
        storage?.setItem(key, encoded)
      } catch {
        persisted = false
      }
      if (persisted || onWriteFailure === 'temporary') publish(next)
      return persisted
    },
    sync() { publish(read()) },
  }
}

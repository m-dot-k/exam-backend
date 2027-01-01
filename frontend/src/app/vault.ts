/**
 * Хранилище секретов: токены преподавателя, токены попыток, метка устройства.
 *
 * В приложении — защищённое хранилище Android (ключ шифрования в Keystore), на сайте —
 * localStorage, как раньше. Чтение синхронное: значения загружаются один раз при запуске.
 */
import { SecureStorage } from '@aparajita/capacitor-secure-storage'
import { isApp } from './config'

const cache = new Map<string, string>()
let queue: Promise<unknown> = Promise.resolve()

/** Записи выполняются по очереди, чтобы «сохранить» и «удалить» не обогнали друг друга. */
function enqueue(write: () => Promise<unknown>) {
  queue = queue.then(write).catch((e) => console.error('vault', e))
}

export const vault = {
  async load() {
    if (!isApp) return
    for (const key of await SecureStorage.keys()) {
      const value = await SecureStorage.get(key)
      if (typeof value === 'string') cache.set(key, value)
    }
  },
  get(key: string): string | null {
    if (isApp) return cache.get(key) ?? null
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  },
  set(key: string, value: string) {
    if (isApp) {
      cache.set(key, value)
      enqueue(() => SecureStorage.set(key, value))
      return
    }
    try {
      localStorage.setItem(key, value)
    } catch {
      /* приватный режим Safari — значение проживёт до перезагрузки */
    }
  },
  remove(key: string) {
    if (isApp) {
      cache.delete(key)
      enqueue(() => SecureStorage.remove(key))
      return
    }
    try {
      localStorage.removeItem(key)
    } catch {
      /* */
    }
  },
}

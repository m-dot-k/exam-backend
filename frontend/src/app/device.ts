import { vault } from './vault'

const KEY = 'exam.device'

/** UUID устройства: создаётся при первом запуске приложения и дальше не меняется. */
export function deviceId(): string {
  let id = vault.get(KEY)
  if (!id) {
    id = crypto.randomUUID()
    vault.set(KEY, id)
  }
  return id
}

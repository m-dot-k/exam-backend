import { vault } from './vault'

const KEY = 'exam.student.active'

/** Код теста с незавершённой попыткой: после перезапуска приложение откроет его само. */
export const activeAttempt = {
  get: () => vault.get(KEY),
  set: (code: string) => vault.set(KEY, code),
  clear: () => vault.remove(KEY),
}

/** Код из вставленной ссылки или QR (…/t/<код>) либо сам код. null — это не код теста. */
export function parseTestCode(input: string): string | null {
  const value = input.trim()
  const fromLink = /\/t\/([A-Za-z0-9_-]+)/.exec(value)?.[1]
  if (fromLink) return fromLink
  return /^[A-Za-z0-9_-]{4,32}$/.test(value) ? value : null
}

import type { Test } from '../api/types'

/** Куда вести по тесту: черновик — мастер, идёт — мониторинг, закрыт — отчёт. */
export function testPath(test: Pick<Test, 'id' | 'status'>) {
  if (test.status === 'running') return `/tests/${test.id}/monitor`
  if (test.status === 'closed') return `/tests/${test.id}/report`
  return `/tests/${test.id}/edit`
}

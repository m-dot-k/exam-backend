import { useEffect, useSyncExternalStore } from 'react'
import { Button } from '../components/ui'
import { net } from './net'

export function OfflineBanner() {
  const offline = useSyncExternalStore(net.subscribe, net.isOffline)

  useEffect(() => {
    window.addEventListener('online', net.retry)
    return () => window.removeEventListener('online', net.retry)
  }, [])

  if (!offline) return null
  return (
    <div className="fixed inset-x-3 bottom-3 z-40 flex items-center justify-between gap-3 rounded-xl bg-slate-800 px-4 py-3 text-sm text-white shadow-lg">
      <span>Нет связи с сервером. Проверьте интернет.</span>
      <Button variant="secondary" size="sm" onClick={net.retry}>
        Повторить
      </Button>
    </div>
  )
}

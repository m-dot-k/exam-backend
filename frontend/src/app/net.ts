/** Состояние связи с сервером: для полосы «Нет связи» и повтора загрузок. */
type Listener = () => void

let offline = false
const statusListeners = new Set<Listener>()
const retryListeners = new Set<Listener>()

export const net = {
  isOffline: () => offline,
  report(isOffline: boolean) {
    if (offline === isOffline) return
    offline = isOffline
    statusListeners.forEach((l) => l())
  },
  subscribe(listener: Listener) {
    statusListeners.add(listener)
    return () => {
      statusListeners.delete(listener)
    }
  },
  /** Повторить всё, что не загрузилось. */
  retry() {
    retryListeners.forEach((l) => l())
  },
  onRetry(listener: Listener) {
    retryListeners.add(listener)
    return () => {
      retryListeners.delete(listener)
    }
  },
}

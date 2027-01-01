import { App } from '@capacitor/app'
import { isApp } from './config'

/**
 * Уход со страницы теста и возврат. В приложении — события Android (свернули, заблокировали
 * экран, открыли другое приложение), на сайте — видимость вкладки. Возвращает отписку.
 */
export function onVisibilityChange(callback: (hidden: boolean) => void): () => void {
  if (!isApp) {
    const handler = () => callback(document.visibilityState === 'hidden')
    document.addEventListener('visibilitychange', handler)
    return () => document.removeEventListener('visibilitychange', handler)
  }
  const handle = App.addListener('appStateChange', (state) => callback(!state.isActive))
  return () => void handle.then((h) => h.remove())
}

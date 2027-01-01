import { activeAttempt } from './activeAttempt'
import { initBackButton } from './back'
import { isApp } from './config'
import { deviceId } from './device'
import { vault } from './vault'

/** Подготовка приложения до первого экрана. На сайте ничего не делает. */
export async function initApp() {
  if (!isApp) return
  document.documentElement.classList.add('app')
  await vault.load()
  deviceId() // UUID создаётся при первом запуске
  initBackButton()
  // незавершённый тест открывается сразу, иначе — выбор роли
  const code = activeAttempt.get()
  window.history.replaceState(null, '', code ? `/t/${code}` : '/start')
}

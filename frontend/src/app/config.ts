/** Сборка для Android (`vite build --mode app`). На сайте — false, всё работает как раньше. */
export const isApp = import.meta.env.MODE === 'app'

/** Адрес сервера. Для приложения задаётся в frontend/.env.app, для сайта обычно пуст. */
export const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')

/** Сколько ждать ответа сервера: на плохой мобильной сети запрос не должен висеть вечно. */
export const REQUEST_TIMEOUT_MS = 30_000

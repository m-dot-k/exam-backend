/** HTTP-клиент кабинета преподавателя: JWT в заголовке, автообновление access-токена. */

import { Capacitor } from '@capacitor/core'
import { API_URL, REQUEST_TIMEOUT_MS } from '../app/config'
import { net } from '../app/net'
import { vault } from '../app/vault'

const ACCESS_KEY = 'exam.teacher.access'
const REFRESH_KEY = 'exam.teacher.refresh'

export const tokens = {
  get access() {
    return vault.get(ACCESS_KEY)
  },
  get refresh() {
    return vault.get(REFRESH_KEY)
  },
  set(access: string, refresh?: string) {
    vault.set(ACCESS_KEY, access)
    if (refresh) vault.set(REFRESH_KEY, refresh)
  },
  clear() {
    vault.remove(ACCESS_KEY)
    vault.remove(REFRESH_KEY)
  },
}

export class ApiError extends Error {
  readonly status: number
  readonly data: unknown

  constructor(status: number, data: unknown) {
    super(formatErrorData(data) || `Ошибка сервера (${status})`)
    this.status = status
    this.data = data
  }
}

/** Текст ошибки DRF: {"detail": ...}, {"field": ["..."]}, ["..."] или строка. */
export function formatErrorData(data: unknown, prefix = ''): string {
  if (data == null) return ''
  if (typeof data === 'string') return prefix + data
  if (Array.isArray(data)) {
    return data.map((item) => formatErrorData(item, prefix)).filter(Boolean).join('\n')
  }
  if (typeof data === 'object') {
    return Object.entries(data as Record<string, unknown>)
      .filter(([key]) => key !== 'code')
      .map(([key, value]) => {
        const label = key === 'detail' || key === 'non_field_errors' ? '' : `${key}: `
        return formatErrorData(value, prefix + label)
      })
      .filter(Boolean)
      .join('\n')
  }
  return prefix + String(data)
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

let onUnauthorized: () => void = () => {}

/** Вызывается, когда токены протухли и обновить их не удалось. */
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler
}

export type Query = Record<string, string | number | boolean | null | undefined>

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  query?: Query
  /** false — без заголовка Authorization (вход). */
  auth?: boolean
}

function buildUrl(path: string, query?: Query) {
  const url = `${API_URL}${path}`
  if (!query) return url
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value))
  }
  const qs = params.toString()
  return qs ? `${url}?${qs}` : url
}

const NO_CONNECTION = 'Нет связи с сервером. Проверьте интернет и повторите.'

async function http(url: string, init: RequestInit): Promise<Response> {
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
    net.report(false)
    return res
  } catch {
    net.report(true)
    throw new ApiError(0, NO_CONNECTION)
  }
}

let refreshing: Promise<boolean> | null = null

function refreshAccess(): Promise<boolean> {
  const refresh = tokens.refresh
  if (!refresh) return Promise.resolve(false)
  refreshing ??= http(buildUrl('/api/auth/refresh/'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh }),
  })
    .then(async (res) => {
      // только отказ по токену означает «войдите заново»; сбой сервера или сети — не повод выходить
      if (res.status === 401) return false
      if (!res.ok) throw new ApiError(res.status, null)
      const data = (await res.json()) as { access: string; refresh?: string }
      tokens.set(data.access, data.refresh)
      return true
    })
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

async function send(path: string, options: RequestOptions): Promise<Response> {
  const { method = 'GET', body, query, auth = true } = options
  const headers: Record<string, string> = { Accept: 'application/json' }
  let payload: BodyInit | undefined
  if (body instanceof FormData) {
    payload = body
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  if (auth && tokens.access) headers.Authorization = `Bearer ${tokens.access}`
  return http(buildUrl(path, query), { method, headers, body: payload })
}

export async function request(path: string, options: RequestOptions = {}): Promise<Response> {
  let res = await send(path, options)
  if (res.status === 401 && options.auth !== false) {
    if (await refreshAccess()) res = await send(path, options)
    if (res.status === 401) {
      tokens.clear()
      onUnauthorized()
    }
  }
  if (!res.ok) {
    let data: unknown = null
    try {
      data = await res.json()
    } catch {
      /* не JSON */
    }
    throw new ApiError(res.status, data)
  }
  return res
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const res = await request(path, options)
  if (res.status === 204) return undefined as T
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

function fileName(res: Response, fallback: string) {
  const header = res.headers.get('Content-Disposition') ?? ''
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header)
  return match ? decodeURIComponent(match[1]) : fallback
}

/** Скачать файл с авторизацией (xlsx, docx). */
export async function downloadFile(path: string, query?: Query, fallbackName = 'file') {
  const res = await request(path, { query })
  if (Capacitor.isNativePlatform()) {
    // в WebView ссылки на скачивание не работают: сохраняем файл средствами Android
    const { saveFile } = await import('../app/files')
    return saveFile(await res.blob(), fileName(res, fallbackName))
  }
  const url = URL.createObjectURL(await res.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = fileName(res, fallbackName)
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Открыть файл (PDF) в новой вкладке. Окно открывается сразу, чтобы его не заблокировал браузер. */
export async function openFile(path: string, query?: Query) {
  if (Capacitor.isNativePlatform()) return downloadFile(path, query, 'tickets.pdf')
  const win = window.open('', '_blank')
  try {
    const res = await request(path, { query })
    const url = URL.createObjectURL(await res.blob())
    if (win) win.location.href = url
    else window.location.href = url
  } catch (error) {
    win?.close()
    throw error
  }
}

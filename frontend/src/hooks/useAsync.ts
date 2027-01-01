import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react'
import { errorMessage } from '../api/client'
import { net } from '../app/net'

interface AsyncState<T> {
  data: T | undefined
  error: string | null
  loading: boolean
}

/**
 * Загружает данные при монтировании и при смене deps.
 * reload() перезапрашивает, не стирая уже показанные данные.
 */
export function useAsync<T>(load: () => Promise<T>, deps: DependencyList) {
  const [state, setState] = useState<AsyncState<T>>({ data: undefined, error: null, loading: true })
  const [tick, setTick] = useState(0)
  const loadRef = useRef(load)
  loadRef.current = load

  useEffect(() => {
    let alive = true
    setState((s) => ({ ...s, loading: true }))
    loadRef.current().then(
      (data) => alive && setState({ data, error: null, loading: false }),
      (error: unknown) =>
        alive && setState((s) => ({ ...s, error: errorMessage(error), loading: false })),
    )
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  // кнопка «Повторить» на полосе «Нет связи» перезагружает всё, что не загрузилось
  const failed = state.error !== null
  useEffect(() => (failed ? net.onRetry(reload) : undefined), [failed, reload])

  const setData = useCallback((data: T) => setState((s) => ({ ...s, data })), [])

  return { ...state, reload, setData }
}

/** Периодический вызов (опрос монитора). Пауза, пока вкладка скрыта. */
export function useInterval(callback: () => void, ms: number | null) {
  const ref = useRef(callback)
  ref.current = callback

  useEffect(() => {
    if (ms === null) return
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') ref.current()
    }, ms)
    return () => window.clearInterval(id)
  }, [ms])
}

/** Обёртка для действий по кнопке: флаг busy и текст ошибки. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const running = useRef(false)

  const run = useCallback(async <R,>(action: () => Promise<R>): Promise<R | undefined> => {
    if (running.current) return undefined // двойное нажатие
    running.current = true
    setBusy(true)
    setError(null)
    try {
      return await action()
    } catch (e) {
      setError(errorMessage(e))
      return undefined
    } finally {
      running.current = false
      setBusy(false)
    }
  }, [])

  return { busy, error, setError, run }
}

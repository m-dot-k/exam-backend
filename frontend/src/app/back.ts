/**
 * Кнопка «Назад» Android. Сначала её получают открытые окна и экраны (последний подписавшийся —
 * первый), иначе — переход назад по истории, а на первом экране приложение сворачивается.
 */
import { App } from '@capacitor/app'
import { useEffect, useRef } from 'react'
import { isApp } from './config'

const stack: { current: () => void }[] = []

export function useBackButton(handler: () => void, enabled = true) {
  const ref = useRef(handler)
  ref.current = handler

  useEffect(() => {
    if (!isApp || !enabled) return
    stack.push(ref)
    return () => {
      stack.splice(stack.lastIndexOf(ref), 1)
    }
  }, [enabled])
}

const ROOTS = ['/', '/start']

export function initBackButton() {
  void App.addListener('backButton', ({ canGoBack }) => {
    const top = stack[stack.length - 1]
    if (top) return top.current()
    if (canGoBack && !ROOTS.includes(window.location.pathname)) window.history.back()
    else void App.minimizeApp()
  })
}

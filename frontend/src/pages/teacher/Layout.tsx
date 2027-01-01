import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { useBackButton } from '../../app/back'
import { isApp } from '../../app/config'
import { useAuth } from '../../auth/AuthContext'
import { cx } from '../../components/ui'

interface MenuItem {
  to: string
  label: string
  /** Своя проверка активности: «Мои тесты» не должны подсвечиваться на /tests/new. */
  isActive?: (path: string) => boolean
}

const MENU: MenuItem[] = [
  { to: '/', label: 'Главная', isActive: (p) => p === '/' },
  { to: '/tests/new', label: 'Создать тест', isActive: (p) => p === '/tests/new' || /^\/tests\/\d+\/edit/.test(p) },
  {
    to: '/tests',
    label: 'Мои тесты',
    isActive: (p) => p === '/tests' || /^\/tests\/\d+\/(monitor|report)/.test(p),
  },
  { to: '/results', label: 'Результаты' },
  { to: '/print', label: 'Печать билетов' },
  { to: '/directories', label: 'Справочники' },
  { to: '/settings', label: 'Настройки' },
]

export function Layout() {
  const { teacher, logout } = useAuth()
  const { pathname } = useLocation()
  // на телефоне меню свёрнуто в кнопку
  const [menuOpen, setMenuOpen] = useState(false)
  useEffect(() => setMenuOpen(false), [pathname])
  useBackButton(() => setMenuOpen(false), menuOpen)

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <NavLink to="/" className="text-lg font-semibold text-indigo-700">
            Электронный экзамен
          </NavLink>
          {isApp && (
            <button
              type="button"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              className="ml-auto rounded-lg px-4 text-sm font-medium text-slate-700 ring-1 ring-slate-300"
            >
              {menuOpen ? 'Закрыть' : 'Меню'}
            </button>
          )}
          <nav className={cx(isApp ? 'w-full flex-col' : 'flex-wrap', isApp && !menuOpen ? 'hidden' : 'flex', 'gap-1')}>
            {MENU.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cx(
                    'rounded-lg px-3 py-1.5 text-sm font-medium',
                    isApp && 'py-3 text-base',
                    (item.isActive ? item.isActive(pathname) : isActive)
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-600 hover:bg-slate-100',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className={cx('ml-auto items-center gap-3 text-sm', isApp && !menuOpen ? 'hidden' : 'flex')}>
            <span className="text-slate-600">{teacher?.full_name || teacher?.username}</span>
            <button type="button" onClick={logout} className="px-2 text-slate-500 hover:text-slate-800">
              Выйти
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  )
}

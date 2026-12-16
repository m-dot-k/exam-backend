import { Link } from 'react-router'

export function NotFound() {
  return (
    <div className="py-20 text-center">
      <h1 className="text-2xl font-semibold text-slate-900">Страница не найдена</h1>
      <Link to="/" className="mt-4 inline-block text-indigo-600 hover:underline">
        На главную
      </Link>
    </div>
  )
}

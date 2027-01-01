/** Первые экраны приложения: выбор роли и вход студента по коду или QR. */
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button, ErrorBox, Field, Input } from '../components/ui'
import { activeAttempt, parseTestCode } from './activeAttempt'
import { scanQr } from './scan'

const page = 'flex min-h-dvh items-center justify-center px-4 py-8'
const panel = 'w-full max-w-sm space-y-4 rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200'

export function StartScreen() {
  const navigate = useNavigate()
  return (
    <div className={page}>
      <div className={panel}>
        <h1 className="text-center text-xl font-semibold text-slate-900">Электронный экзамен</h1>
        <Button className="w-full py-4 text-base" onClick={() => navigate('/student')}>
          Я студент
        </Button>
        <Button variant="secondary" className="w-full py-4 text-base" onClick={() => navigate('/')}>
          Я преподаватель
        </Button>
      </div>
    </div>
  )
}

export function StudentCodeScreen() {
  const navigate = useNavigate()
  const [input, setInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const active = activeAttempt.get()

  const open = (value: string) => {
    const code = parseTestCode(value)
    if (!code) return setError('Это не код теста. Проверьте и введите ещё раз.')
    navigate(`/t/${code}`)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    open(input)
  }

  const scan = async () => {
    setError(null)
    setScanning(true)
    try {
      open(await scanQr())
    } catch {
      setError('QR-код не отсканирован. Если доступ к камере запрещён, введите код вручную.')
    } finally {
      setScanning(false)
    }
  }

  return (
    <div className={page}>
      <div className={panel}>
        <h1 className="text-xl font-semibold text-slate-900">Вход на тест</h1>
        {active && (
          <Button className="w-full py-3 text-base" onClick={() => navigate(`/t/${active}`)}>
            Продолжить начатый тест
          </Button>
        )}
        <form onSubmit={submit} className="space-y-3">
          <Field label="Код теста" hint="Большие и маленькие буквы различаются.">
            <Input
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </Field>
          <Button type="submit" className="w-full py-3 text-base" disabled={!input.trim()}>
            Открыть тест
          </Button>
        </form>
        <Button variant="secondary" className="w-full py-3 text-base" busy={scanning} onClick={() => void scan()}>
          Сканировать QR-код
        </Button>
        <ErrorBox error={error} />
        <Button variant="ghost" className="w-full" onClick={() => navigate('/start')}>
          ← Назад
        </Button>
      </div>
    </div>
  )
}

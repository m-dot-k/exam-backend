import { useRef, useState } from 'react'
import { questionsApi, testsApi } from '../../../api/endpoints'
import type { ParseReport, Question } from '../../../api/types'
import { Badge, Button, Checkbox, ErrorBox, Loading } from '../../../components/ui'
import { useAction, useAsync } from '../../../hooks/useAsync'
import { questionTypes } from '../../../lib/labels'
import { QuestionEditor } from '../parts/QuestionEditor'
import { StepFrame, type StepProps } from './shared'

/**
 * Шаг 6. Загрузка билетов: образец GET /api/tests/sample-docx/,
 * файл POST /api/tests/{id}/upload-docx/, ошибки разбора из поля errors.
 */
export function StepUpload({ test, next, back, reloadTest }: StepProps) {
  const testId = test?.id ?? 0
  const questions = useAsync(() => questionsApi.list(testId), [testId])
  const fileRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [replace, setReplace] = useState(false)
  const [report, setReport] = useState<ParseReport | null>(null)
  const sample = useAction()
  const upload = useAction()
  const save = useAction()
  const remove = useAction()
  // вопрос в редакторе; 'new' — добавление вручную
  const [editing, setEditing] = useState<Question | 'new' | null>(null)

  const bank = questions.data ?? []
  const hasBank = bank.length > 0

  const submitUpload = () =>
    upload.run(async () => {
      if (!file) return
      if (hasBank && !confirm(`Заменить вопросы? Все ${bank.length} загруженных вопросов будут удалены.`)) return
      const result = await testsApi.uploadDocx(testId, file, replace)
      setReport(result)
      if (result.errors.length === 0) {
        setFile(null)
        setReplace(false)
        if (fileRef.current) fileRef.current.value = ''
        questions.reload()
        reloadTest()
      }
    })

  const refresh = () => {
    questions.reload()
    reloadTest()
  }

  const removeQuestion = (q: Question) =>
    remove.run(async () => {
      if (!confirm(`Удалить вопрос ${q.number}?`)) return
      await questionsApi.remove(testId, q.id)
      refresh()
    })

  return (
    <StepFrame
      step={6}
      title="Вопросы"
      hint="Билеты, вопросы и раздел «ОТВЕТЫ» — в одном Word-файле, как в образце. Одна картинка на вопрос. Если в файле есть ошибки, ничего не сохраняется."
      error={save.error}
      onBack={back}
      onNext={() => void save.run(() => next())}
      nextDisabled={!hasBank}
      busy={save.busy}
    >
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" busy={sample.busy} onClick={() => void sample.run(testsApi.downloadSampleDocx)}>
          Скачать образец .docx
        </Button>
        <ErrorBox error={sample.error} />
      </div>

      <div className="flex flex-wrap items-center gap-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
        <input
          ref={fileRef}
          type="file"
          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null)
            setReport(null)
          }}
          className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-indigo-700 hover:file:bg-indigo-100"
        />
        {hasBank && (
          <Checkbox
            label="Заменить загруженные вопросы"
            checked={replace}
            onChange={(e) => setReplace(e.target.checked)}
          />
        )}
        <Button disabled={!file || (hasBank && !replace)} busy={upload.busy} onClick={() => void submitUpload()}>
          Загрузить
        </Button>
      </div>
      {hasBank && file && !replace && (
        <p className="text-xs text-amber-700">Вопросы уже загружены. Отметьте «Заменить», чтобы загрузить новый файл.</p>
      )}
      <ErrorBox error={upload.error} />
      {report && <ParseReportView report={report} />}

      <div>
        <h3 className="mb-2 text-sm font-semibold text-slate-700">
          Загружено: вопросов {test?.questions_total ?? 0}, билетов {test?.tickets_total ?? 0}
        </h3>
        <ErrorBox error={questions.error} />
        {questions.loading && !questions.data ? (
          <Loading />
        ) : hasBank ? (
          <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-lg ring-1 ring-slate-200">
            {bank.map((q) => (
              <li key={q.id} className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm">
                <span className="w-16 shrink-0 text-slate-400">
                  {q.ticket_number != null ? `Б${q.ticket_number} · ` : ''}
                  {q.number}.
                </span>
                <span className="min-w-0 flex-1 truncate text-slate-800">{q.text}</span>
                {q.image && <Badge>картинка</Badge>}
                <Badge tone={q.type === 'open' ? 'violet' : 'blue'}>{questionTypes[q.type]}</Badge>
                <span className="flex shrink-0 gap-1">
                  <Button size="sm" variant="ghost" disabled={questions.loading} onClick={() => setEditing(q)}>
                    Изменить
                  </Button>
                  <Button size="sm" variant="ghost" className="text-red-600" busy={remove.busy} onClick={() => void removeQuestion(q)}>
                    Удалить
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">Вопросов пока нет.</p>
        )}
        <ErrorBox error={remove.error} />
        <Button variant="secondary" className="mt-3" busy={questions.loading} onClick={() => setEditing('new')}>
          + Добавить вопрос вручную
        </Button>
        {editing && (
          <QuestionEditor
            testId={testId}
            question={editing === 'new' ? null : editing}
            bank={bank}
            onClose={() => setEditing(null)}
            onSaved={refresh}
          />
        )}
      </div>
    </StepFrame>
  )
}

function ParseReportView({ report }: { report: ParseReport }) {
  const ok = report.errors.length === 0
  return (
    <div
      role={ok ? 'status' : 'alert'}
      className={`rounded-lg px-4 py-3 text-sm ring-1 ${
        ok ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-red-50 text-red-700 ring-red-200'
      }`}
    >
      <p className="font-medium">{ok ? 'Файл загружен.' : `Ошибок в файле: ${report.errors.length}. Вопросы не сохранены.`}</p>
      <p className="mt-1">
        Билетов: {report.tickets} · вопросов: {report.questions} · открытых: {report.open_questions} · с
        картинками: {report.with_images}
      </p>
      {!ok && (
        <ul className="mt-2 list-disc space-y-0.5 pl-5">
          {report.errors.map((e, i) => (
            <li key={i}>
              {e.question != null && <b>Вопрос {e.question}: </b>}
              {e.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

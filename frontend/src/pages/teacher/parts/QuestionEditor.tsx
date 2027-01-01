import { useState } from 'react'
import { questionsApi } from '../../../api/endpoints'
import type { Id, Question, QuestionInput, QuestionType } from '../../../api/types'
import { Button, Checkbox, ErrorBox, Field, Input, Modal, Select, Textarea } from '../../../components/ui'
import { useAction } from '../../../hooks/useAsync'
import { questionTypes } from '../../../lib/labels'

const LETTERS = ['а', 'б', 'в', 'г', 'д', 'е', 'ж', 'з', 'и', 'к']

interface Choice {
  text: string
  is_correct: boolean
}

const lines = (value: string) => value.split('\n').map((l) => l.trim()).filter(Boolean)

/**
 * Добавление и правка вопроса черновика: /api/tests/{id}/questions/.
 * Картинка отправляется отдельным multipart-запросом после сохранения текста.
 */
export function QuestionEditor({
  testId,
  question,
  bank,
  onClose,
  onSaved,
}: {
  testId: Id
  /** null — новый вопрос */
  question: Question | null
  bank: Question[]
  onClose: () => void
  onSaved: () => void
}) {
  // номер у нового вопроса — следующий свободный; сервер требует уникальности
  const [number, setNumber] = useState(String(question?.number ?? Math.max(0, ...bank.map((q) => q.number)) + 1))
  const [ticket, setTicket] = useState(question?.ticket != null ? String(question.ticket) : '')
  const [text, setText] = useState(question?.text ?? '')
  const [type, setType] = useState<QuestionType>(question?.type ?? 'single')
  const [points, setPoints] = useState(question?.points != null ? String(question.points) : '')
  const [choices, setChoices] = useState<Choice[]>(() =>
    question?.options.length
      ? question.options.map((o) => ({ text: o.text, is_correct: o.is_correct }))
      : [
          { text: '', is_correct: false },
          { text: '', is_correct: false },
        ],
  )
  const key = question?.open_key
  const [accepted, setAccepted] = useState(key?.accepted.join('\n') ?? '')
  const [reference, setReference] = useState(key?.reference ?? '')
  const [groups, setGroups] = useState(key?.keyword_groups.map((g) => g.join(' | ')).join('\n') ?? '')
  const [threshold, setThreshold] = useState(key?.threshold != null ? String(key.threshold) : '')
  const [image, setImage] = useState<File | null>(null)
  const [removeImage, setRemoveImage] = useState(false)
  // после создания повторное «Сохранить» (если не загрузилась картинка) правит тот же вопрос
  const [savedId, setSavedId] = useState<Id | null>(question?.id ?? null)
  const save = useAction()

  const tickets = new Map(bank.filter((q) => q.ticket != null).map((q) => [q.ticket as Id, q.ticket_number]))
  const filled = choices.filter((c) => c.text.trim())
  const correct = filled.filter((c) => c.is_correct).length

  const problem = !text.trim()
    ? 'Введите текст вопроса.'
    : !(Number(number) >= 1)
      ? 'Укажите номер вопроса.'
      : type === 'open'
        ? lines(accepted).length || reference.trim()
          ? null
          : 'Укажите допустимые ответы или эталонный ответ.'
        : filled.length < 2
          ? 'Нужно минимум два варианта.'
          : correct === 0
            ? 'Отметьте правильный вариант.'
            : type === 'single' && correct > 1
              ? 'Здесь правильным может быть только один вариант.'
              : null

  const setChoice = (index: number, patch: Partial<Choice>) =>
    setChoices((list) =>
      list.map((c, i) => {
        if (i === index) return { ...c, ...patch }
        return type === 'single' && patch.is_correct ? { ...c, is_correct: false } : c
      }),
    )

  const submit = () =>
    save.run(async () => {
      const body: QuestionInput = {
        ticket: ticket ? Number(ticket) : null,
        number: Number(number),
        text: text.trim(),
        type,
        points: points === '' ? null : points,
        options:
          type === 'open'
            ? []
            : filled.map((c, i) => ({ letter: LETTERS[i], text: c.text.trim(), is_correct: c.is_correct })),
        open_key:
          type === 'open'
            ? {
                reference: reference.trim(),
                accepted: lines(accepted),
                keyword_groups: lines(groups)
                  .map((l) => l.split('|').map((w) => w.trim()).filter(Boolean))
                  .filter((g) => g.length),
                threshold: threshold === '' ? null : Number(threshold),
              }
            : null,
      }
      let id = savedId
      if (id === null) {
        id = (await questionsApi.create(testId, body)).id
        setSavedId(id)
      } else await questionsApi.update(testId, id, body)
      if (image) await questionsApi.uploadImage(testId, id, image)
      else if (removeImage) await questionsApi.removeImage(testId, id)
      onSaved()
      onClose()
    })

  const close = () => {
    if (savedId !== (question?.id ?? null)) onSaved() // вопрос создан, но картинка не загрузилась
    onClose()
  }

  return (
    <Modal
      open
      wide
      title={question ? `Вопрос ${question.number}` : 'Новый вопрос'}
      onClose={close}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Отмена
          </Button>
          <Button busy={save.busy} disabled={problem !== null} onClick={() => void submit()}>
            Сохранить
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Номер">
          <Input type="number" min={1} value={number} onChange={(e) => setNumber(e.target.value)} />
        </Field>
        <Field label="Билет">
          <Select value={ticket} onChange={(e) => setTicket(e.target.value)}>
            <option value="">Без билета</option>
            {[...tickets].map(([id, n]) => (
              <option key={id} value={id}>
                Билет {n}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Баллы" hint="Пусто — из настроек">
          <Input type="number" min={0} step="0.01" value={points} onChange={(e) => setPoints(e.target.value)} />
        </Field>
      </div>

      <Field label="Тип вопроса">
        <Select value={type} onChange={(e) => setType(e.target.value as QuestionType)}>
          {(Object.keys(questionTypes) as QuestionType[]).map((t) => (
            <option key={t} value={t}>
              {questionTypes[t]}
            </option>
          ))}
        </Select>
      </Field>

      <Field label="Текст вопроса">
        <Textarea value={text} onChange={(e) => setText(e.target.value)} />
      </Field>

      {type === 'open' ? (
        <>
          <Field label="Допустимые короткие ответы" hint="По одному в строке.">
            <Textarea value={accepted} onChange={(e) => setAccepted(e.target.value)} />
          </Field>
          <Field label="Эталонный развёрнутый ответ">
            <Textarea value={reference} onChange={(e) => setReference(e.target.value)} />
          </Field>
          <Field label="Ключевые слова" hint="Строка — одна группа, синонимы через |">
            <Textarea placeholder={'данные | поля\nметоды | функции'} value={groups} onChange={(e) => setGroups(e.target.value)} />
          </Field>
          <Field label="Порог совпадения, %" hint="Пусто — из настроек">
            <Input type="number" min={1} max={100} value={threshold} onChange={(e) => setThreshold(e.target.value)} />
          </Field>
        </>
      ) : (
        <div className="space-y-2">
          <span className="block text-sm font-medium text-slate-700">Варианты (отметьте правильные)</span>
          {choices.map((c, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                type={type === 'single' ? 'radio' : 'checkbox'}
                className="size-5 shrink-0 accent-indigo-600"
                aria-label={`Вариант ${LETTERS[i]} правильный`}
                checked={c.is_correct}
                onChange={(e) => setChoice(i, { is_correct: e.target.checked })}
              />
              <span className="w-5 shrink-0 text-sm text-slate-500">{LETTERS[i]})</span>
              <Input value={c.text} onChange={(e) => setChoice(i, { text: e.target.value })} />
              <Button
                variant="ghost"
                aria-label={`Убрать вариант ${LETTERS[i]}`}
                disabled={choices.length <= 2}
                onClick={() => setChoices((list) => list.filter((_, n) => n !== i))}
              >
                ✕
              </Button>
            </div>
          ))}
          <Button
            variant="secondary"
            size="sm"
            disabled={choices.length >= LETTERS.length}
            onClick={() => setChoices((list) => [...list, { text: '', is_correct: false }])}
          >
            + Вариант
          </Button>
        </div>
      )}

      <div className="space-y-2">
        <span className="block text-sm font-medium text-slate-700">Картинка</span>
        {question?.image && !removeImage && (
          <img src={question.image} alt="Картинка вопроса" className="max-h-40 max-w-full rounded ring-1 ring-slate-200" />
        )}
        <input
          type="file"
          accept="image/*"
          className="w-full text-sm"
          onChange={(e) => setImage(e.target.files?.[0] ?? null)}
        />
        {question?.image && !image && (
          <Checkbox label="Удалить картинку" checked={removeImage} onChange={(e) => setRemoveImage(e.target.checked)} />
        )}
      </div>

      {problem && <p className="text-sm text-amber-700">{problem}</p>}
      <ErrorBox error={save.error} />
    </Modal>
  )
}

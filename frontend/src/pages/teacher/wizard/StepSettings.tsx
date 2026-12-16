import { useState } from 'react'
import type { IpPolicy, Test } from '../../../api/types'
import { Checkbox, Field, Input, Select } from '../../../components/ui'
import { useAction } from '../../../hooks/useAsync'
import { emptyToNull } from '../../../lib/format'
import { ipPolicies } from '../../../lib/labels'
import { StepFrame, type StepProps } from './shared'

/** Шаг 7. Настройки теста. */
export function StepSettings({ test, next, back }: StepProps & { test: Test }) {
  const [questionsCount, setQuestionsCount] = useState(String(test.questions_count))
  const [duration, setDuration] = useState(String(test.duration_minutes))
  const [examDate, setExamDate] = useState(test.exam_date ?? '')
  const [shuffle, setShuffle] = useState(test.shuffle)
  const [points, setPoints] = useState(test.points_per_question)
  const [maxScore, setMaxScore] = useState(test.max_score ?? '')
  const [blurLimit, setBlurLimit] = useState(String(test.blur_limit))
  const [ipPolicy, setIpPolicy] = useState<IpPolicy>(test.ip_policy)
  const save = useAction()

  const tooMany = Number(questionsCount) > test.questions_total
  const valid = Number(questionsCount) > 0 && Number(duration) > 0 && points !== '' && blurLimit !== ''

  const submit = () =>
    save.run(() =>
      next({
        questions_count: Number(questionsCount),
        duration_minutes: Number(duration),
        exam_date: examDate || null,
        shuffle,
        points_per_question: points,
        max_score: emptyToNull(maxScore),
        blur_limit: Number(blurLimit),
        ip_policy: ipPolicy,
      }),
    )

  return (
    <StepFrame
      step={7}
      title="Настройки"
      error={save.error}
      onBack={back}
      onNext={() => void submit()}
      nextDisabled={!valid}
      busy={save.busy}
    >
      <div className="grid gap-5 md:grid-cols-3">
        <Field
          label="Вопросов студенту"
          hint={<span className={tooMany ? 'text-red-600' : undefined}>Загружено {test.questions_total}</span>}
        >
          <Input type="number" min={1} value={questionsCount} onChange={(e) => setQuestionsCount(e.target.value)} />
        </Field>
        <Field label="Время, минут">
          <Input type="number" min={1} value={duration} onChange={(e) => setDuration(e.target.value)} />
        </Field>
        <Field label="Дата проведения">
          <Input type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
        </Field>
        <Field label="Баллов за вопрос" hint="Если у вопроса не задан свой вес.">
          <Input type="number" min={0} step="0.01" value={points} onChange={(e) => setPoints(e.target.value)} />
        </Field>
        <Field label="Максимальный балл" hint="Пусто — сумма баллов. Иначе сумма масштабируется.">
          <Input type="number" min={0} step="0.01" value={maxScore} onChange={(e) => setMaxScore(e.target.value)} />
        </Field>
        <Field label="Сворачиваний до автозавершения" hint="2 — первое предупреждение, второе завершает. 0 — не завершать.">
          <Input type="number" min={0} value={blurLimit} onChange={(e) => setBlurLimit(e.target.value)} />
        </Field>
        <Field label="Совпадение IP">
          <Select value={ipPolicy} onChange={(e) => setIpPolicy(e.target.value as IpPolicy)}>
            {(Object.keys(ipPolicies) as IpPolicy[]).map((p) => (
              <option key={p} value={p}>
                {ipPolicies[p]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Checkbox
        label="Случайный порядок вопросов и вариантов"
        checked={shuffle}
        onChange={(e) => setShuffle(e.target.checked)}
      />
    </StepFrame>
  )
}

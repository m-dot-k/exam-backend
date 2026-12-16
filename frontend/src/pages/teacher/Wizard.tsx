import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { authApi, testsApi } from '../../api/endpoints'
import type { LaunchInfo, Test } from '../../api/types'
import { Badge, ErrorBox, Loading, PageHeader, cx } from '../../components/ui'
import { useAsync } from '../../hooks/useAsync'
import { useCatalog } from '../../hooks/useCatalog'
import { testPath } from '../../lib/routes'
import { STEPS, type StepProps, type WizardDraft } from './wizard/shared'
import { StepDirection } from './wizard/StepDirection'
import { StepGroup } from './wizard/StepGroup'
import { StepLaunch } from './wizard/StepLaunch'
import { StepSettings } from './wizard/StepSettings'
import { StepSubject } from './wizard/StepSubject'
import { StepTemplate } from './wizard/StepTemplate'
import { StepUniversity } from './wizard/StepUniversity'
import { StepUpload } from './wizard/StepUpload'

const EMPTY_DRAFT: WizardDraft = { university: '', direction: '' }
const draftKey = (id: number) => `exam.wizard.${id}`

function readDraft(id: number | null): WizardDraft {
  if (!id) return EMPTY_DRAFT
  try {
    return { ...EMPTY_DRAFT, ...(JSON.parse(localStorage.getItem(draftKey(id)) ?? '{}') as Partial<WizardDraft>) }
  } catch {
    return EMPTY_DRAFT
  }
}

function writeDraft(id: number, draft: WizardDraft) {
  localStorage.setItem(draftKey(id), JSON.stringify(draft))
}

const clampStep = (n: number) => Math.min(Math.max(n, 1), STEPS.length)

/**
 * Мастер создания теста из 8 шагов: /tests/new и /tests/:id/edit (продолжение черновика).
 * Черновик создаётся на шаге 1 (POST /api/tests/), дальше каждый шаг сохраняет его PATCH-ем
 * вместе с wizard_step.
 */
export function Wizard() {
  const params = useParams()
  const id = params.id ? Number(params.id) : null
  const location = useLocation()
  const navigate = useNavigate()
  const catalog = useCatalog()
  const test = useAsync<Test | null>(() => (id ? testsApi.get(id) : Promise.resolve(null)), [id])
  const [viewStep, setViewStep] = useState<number | null>(
    (location.state as { step?: number } | null)?.step ?? null,
  )
  const [draft, setDraftState] = useState<WizardDraft>(() => readDraft(id))
  const draftRef = useRef(draft)
  const [launched, setLaunched] = useState<LaunchInfo | null>(null)

  const setDraft = useCallback(
    (patch: Partial<WizardDraft>) => {
      const next = { ...draftRef.current, ...patch }
      draftRef.current = next
      setDraftState(next)
      if (id) writeDraft(id, next)
    },
    [id],
  )

  // Вуз и направление черновика восстанавливаются из группы, если их нет в localStorage.
  const group = catalog.group(test.data?.group ?? null)
  useEffect(() => {
    if (group && !draftRef.current.university) {
      setDraft({ university: String(group.university), direction: group.direction ? String(group.direction) : '' })
    }
  }, [group, setDraft])

  if ((id && test.loading && !test.data) || (catalog.loading && !catalog.ready)) return <Loading />
  if (id && !test.data) return <ErrorBox error={test.error ?? 'Тест не найден.'} />

  const current = test.data ?? null
  if (current && current.status !== 'draft' && !launched) return <Navigate to={testPath(current)} replace />

  const reached = current ? clampStep(current.wizard_step) : 1
  let step = clampStep(viewStep ?? reached)
  // Без вуза дальнейшие шаги не работают (например, черновик открыт на другом компьютере).
  if (step > 1 && !draft.university) step = 1
  if (!current) step = 1

  const goTo = (n: number) => {
    setViewStep(clampStep(n))
    window.scrollTo({ top: 0 })
  }

  const next = async (data: Partial<Test> = {}) => {
    const target = clampStep(step + 1)
    if (!current) {
      const settings = await authApi.getSettings().catch(() => null)
      const created = await testsApi.create({
        ...(settings && {
          questions_count: settings.default_questions_count,
          duration_minutes: settings.default_duration_minutes,
        }),
        ...data,
        wizard_step: target,
      })
      writeDraft(created.id, draftRef.current)
      navigate(`/tests/${created.id}/edit`, { replace: true, state: { step: target } })
      return
    }
    const updated = await testsApi.update(current.id, {
      ...data,
      wizard_step: Math.max(current.wizard_step, target),
    })
    test.setData(updated)
    goTo(target)
  }

  const props: StepProps = {
    test: current,
    draft,
    setDraft,
    catalog,
    next,
    back: () => goTo(step - 1),
    reloadTest: test.reload,
  }

  return (
    <>
      <PageHeader
        title={current?.subject ? `Тест: ${catalog.subjectName(current.subject)}` : 'Создание теста'}
        subtitle={
          current ? (
            <span className="flex items-center gap-2">
              <Badge>{launched ? 'Запущен' : 'Черновик'}</Badge>
              <span>сохраняется после каждого шага</span>
            </span>
          ) : (
            'Черновик создаётся после первого шага'
          )
        }
      />

      <ol className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
        {STEPS.map((label, index) => {
          const n = index + 1
          const available = !launched && current !== null && n <= reached && (n === 1 || Boolean(draft.university))
          return (
            <li key={label}>
              <button
                type="button"
                disabled={!available || n === step}
                onClick={() => goTo(n)}
                aria-current={n === step ? 'step' : undefined}
                className={cx(
                  'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium ring-1',
                  n === step
                    ? 'bg-indigo-600 text-white ring-indigo-600'
                    : available
                      ? 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'
                      : 'bg-slate-100 text-slate-400 ring-slate-200',
                )}
              >
                <span
                  className={cx(
                    'flex size-5 shrink-0 items-center justify-center rounded-full text-[11px]',
                    n === step ? 'bg-white text-indigo-700' : n < reached ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600',
                  )}
                >
                  {n < reached && n !== step ? '✓' : n}
                </span>
                {label}
              </button>
            </li>
          )
        })}
      </ol>

      {step === 1 || !current ? (
        <StepUniversity {...props} />
      ) : step === 2 ? (
        <StepDirection {...props} />
      ) : step === 3 ? (
        <StepSubject {...props} />
      ) : step === 4 ? (
        <StepGroup {...props} />
      ) : step === 5 ? (
        <StepTemplate {...props} />
      ) : step === 6 ? (
        <StepUpload {...props} />
      ) : step === 7 ? (
        <StepSettings {...props} test={current} />
      ) : (
        <StepLaunch {...props} test={current} launched={launched} onLaunched={setLaunched} />
      )}
    </>
  )
}

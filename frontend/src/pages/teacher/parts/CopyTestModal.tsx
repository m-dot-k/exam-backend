import { useState } from 'react'
import { useNavigate } from 'react-router'
import { testsApi } from '../../../api/endpoints'
import type { Group, Test } from '../../../api/types'
import { Button, ErrorBox, Field, Modal, Select } from '../../../components/ui'
import { useAction } from '../../../hooks/useAsync'

/** POST /api/tests/{id}/copy/ — копия с вопросами для другой группы или повторного запуска. */
export function CopyTestModal({
  test,
  groups,
  onClose,
}: {
  test: Test | null
  groups: Group[]
  onClose: () => void
}) {
  const navigate = useNavigate()
  const [group, setGroup] = useState('')
  const { busy, error, run } = useAction()

  const submit = () =>
    run(async () => {
      if (!test) return
      const copy = await testsApi.copy(test.id, group ? Number(group) : null)
      setGroup('')
      onClose()
      navigate(`/tests/${copy.id}/edit`)
    })

  return (
    <Modal
      open={test !== null}
      title="Копия теста"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Отмена
          </Button>
          <Button busy={busy} onClick={() => void submit()}>
            Создать копию
          </Button>
        </>
      }
    >
      <p className="text-sm text-slate-600">
        Будет создан новый черновик с теми же вопросами и настройками. Он откроется в мастере.
      </p>
      <Field label="Группа для копии">
        <Select value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="">Та же группа</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name} {g.academic_year && `(${g.academic_year})`}
            </option>
          ))}
        </Select>
      </Field>
      <ErrorBox error={error} />
    </Modal>
  )
}

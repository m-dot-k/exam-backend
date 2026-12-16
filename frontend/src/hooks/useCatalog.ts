import { useMemo } from 'react'
import { groupsApi, subjectsApi, universitiesApi } from '../api/endpoints'
import type { Group, Id, Subject, University } from '../api/types'
import { useAsync } from './useAsync'

const NO_SUBJECTS: Subject[] = []
const NO_GROUPS: Group[] = []
const NO_UNIVERSITIES: University[] = []

/** Предметы, группы и вузы — чтобы показывать названия вместо ID. */
export function useCatalog() {
  const state = useAsync(
    () => Promise.all([subjectsApi.list(), groupsApi.list(), universitiesApi.list()]),
    [],
  )
  const subjects = state.data?.[0] ?? NO_SUBJECTS
  const groups = state.data?.[1] ?? NO_GROUPS
  const universities = state.data?.[2] ?? NO_UNIVERSITIES

  return useMemo(() => {
    const byId = <T extends { id: Id }>(items: T[]) => new Map(items.map((i) => [i.id, i]))
    const subjectMap = byId<Subject>(subjects)
    const groupMap = byId<Group>(groups)
    const universityMap = byId<University>(universities)
    return {
      /** Справочники хотя бы раз загрузились */
      ready: subjects !== NO_SUBJECTS,
      loading: state.loading,
      error: state.error,
      reload: state.reload,
      subjects,
      groups,
      universities,
      subjectName: (id: Id | null) => (id ? (subjectMap.get(id)?.name ?? `#${id}`) : '—'),
      groupName: (id: Id | null) => (id ? (groupMap.get(id)?.name ?? `#${id}`) : '—'),
      group: (id: Id | null) => (id ? groupMap.get(id) : undefined),
      universityName: (id: Id | null) => (id ? (universityMap.get(id)?.name ?? `#${id}`) : '—'),
    }
  }, [state.loading, state.error, state.reload, subjects, groups, universities])
}

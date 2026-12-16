import { api } from './api';
import { useQuery } from './useQuery';

import type { AcademicYear, StudentResultsResponse } from './types';

export interface StudentResults extends StudentResultsResponse {
  /** Name of the current term when it has nothing published and an earlier term is shown instead. */
  waitingFor?: string;
}

/**
 * Published results for a student. With no term chosen it shows the current term,
 * and falls back to the latest earlier term that has been published, so families
 * are not met with a blank page for most of the term.
 */
export function useStudentResults(studentId?: string, semesterId = '') {
  return useQuery<StudentResults | undefined>(async () => {
    if (!studentId) return undefined;
    const load = (id: string) =>
      api
        .get<StudentResultsResponse>(
          `/students/${studentId}/results${id ? `?semesterId=${id}` : ''}`,
        )
        .then((r) => r.data);

    const chosen = await load(semesterId);
    if (semesterId || chosen.results.length > 0) return chosen;

    const { data: year } = await api.get<AcademicYear>('/academic-years/active');
    const current = new Date(chosen.semester.startDate).getTime();
    const earlier = year.semesters
      .filter((s) => new Date(s.startDate).getTime() < current)
      .sort((a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime());
    for (const term of earlier) {
      const past = await load(term.id);
      if (past.results.length > 0) return { ...past, waitingFor: chosen.semester.name };
    }
    return chosen;
  }, [studentId, semesterId]);
}

import { useState } from 'react';

import { GpaTrend } from '../components/Chart';
import { Icon } from '../components/Icon';
import { SubjectResults } from '../components/SubjectResults';
import { useToast } from '../components/toast';
import { EmptyState, PageHeader, Stat, StatStrip, TableSkeleton } from '../components/ui';
import { api, apiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useQuery } from '../lib/useQuery';
import { useStudentResults } from '../lib/useStudentResults';
import { downloadBlob, ordinal } from '../lib/utils';

import type { AcademicYear } from '../lib/types';

interface TrendPoint {
  semester: string;
  year: string;
  gpa: number;
  average: number;
  position: number | null;
}

export default function MyGrades() {
  const toast = useToast();
  const { user } = useAuth();
  const isParent = user?.role === 'PARENT';
  const children = user?.parent?.children ?? [];
  const [childId, setChildId] = useState(children[0]?.id ?? '');
  const [semesterId, setSemesterId] = useState('');

  const studentId = isParent ? childId : user?.student?.id;

  const { data: year } = useQuery(
    () => api.get<AcademicYear>('/academic-years/active').then((r) => r.data),
    [],
  );

  const { data, loading, error } = useStudentResults(studentId, semesterId);

  const { data: trend } = useQuery(
    () =>
      studentId
        ? api
            .get<{ points: TrendPoint[] }>(`/analytics/gpa-trends?studentId=${studentId}`)
            .then((r) => r.data)
        : Promise.resolve(undefined),
    [studentId],
  );

  const downloadTranscript = async () => {
    try {
      const res = await api.get(`/report-cards/transcript/${studentId}/pdf`, {
        responseType: 'blob',
      });
      downloadBlob(res.data as Blob, 'transcript.pdf');
    } catch (err) {
      toast('error', apiError(err));
    }
  };

  if (!studentId) {
    return (
      <EmptyState
        title="No student linked"
        hint={
          isParent
            ? 'Select one of your children above.'
            : 'Your account is not linked to a student profile.'
        }
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={isParent ? 'Academic progress' : 'My grades'}
        subtitle="Published results, GPA history and transcripts."
        actions={
          <button className="btn-secondary" onClick={() => void downloadTranscript()}>
            <Icon name="download" size={15} /> Download transcript
          </button>
        }
      />

      <div className="mb-6 grid gap-3 sm:flex">
        {isParent && (
          <div className="sm:w-72">
            <label className="label" htmlFor="grades-child">
              Child
            </label>
            <select
              id="grades-child"
              className="input"
              value={childId}
              onChange={(e) => setChildId(e.target.value)}
            >
              {children.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.user.name} ·{' '}
                  {c.classRoom ? `${c.classRoom.name} ${c.classRoom.stream}` : c.admissionNumber}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="sm:w-56">
          <label className="label" htmlFor="grades-term">
            Term
          </label>
          <select
            id="grades-term"
            className="input"
            value={semesterId}
            onChange={(e) => setSemesterId(e.target.value)}
          >
            <option value="">Latest published</option>
            {year?.semesters.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.isCurrent ? ' (current)' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="card">
          <TableSkeleton />
        </div>
      ) : !data ? (
        <div className="card">
          <EmptyState
            title="We couldn't load these results"
            hint={error ?? undefined}
            icon="warning"
          />
        </div>
      ) : (
        <div className="space-y-6">
          {data.gpa && (
            <StatStrip>
              <Stat
                label="Average score"
                value={`${data.gpa.average.toFixed(1)}%`}
                hint="all subjects"
              />
              <Stat
                label="Position in class"
                value={data.gpa.position ? ordinal(data.gpa.position) : '—'}
                hint={data.gpa.classSize ? `of ${data.gpa.classSize} students` : undefined}
              />
              <Stat label="GPA" value={data.gpa.gpa.toFixed(2)} hint="out of 4.00" />
              <Stat label="Credits" value={data.gpa.totalCredits} hint="credit units" />
            </StatStrip>
          )}

          <section className="card overflow-hidden">
            <div className="border-b border-stone-200 px-4 py-4 sm:px-5 dark:border-stone-800">
              <h2 className="card-title">Subject results, {data.semester.name}</h2>
              {data.waitingFor && (
                <p className="text-sm text-stone-600 dark:text-stone-400">
                  {data.waitingFor} is not published yet.
                </p>
              )}
            </div>
            {data.results.length === 0 ? (
              <EmptyState
                title={`${data.semester.name} is not published yet`}
                hint="Choose another term above, or wait for the notification."
                icon="book"
              />
            ) : (
              <SubjectResults
                results={data.results}
                studentId={studentId}
                semesterId={data.semester.id}
              />
            )}
          </section>

          {trend && trend.points.length > 0 && (
            <section className="card p-5">
              <h2 className="card-title mb-3">GPA by term</h2>
              <GpaTrend
                label="GPA"
                points={trend.points.map((p) => ({ term: p.semester, gpa: p.gpa }))}
              />
            </section>
          )}
        </div>
      )}
    </div>
  );
}

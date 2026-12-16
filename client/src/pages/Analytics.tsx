import { useEffect, useState } from 'react';

import { Chart, CHART } from '../components/Chart';
import { EmptyState, PageHeader, TableSkeleton } from '../components/ui';
import { api } from '../lib/api';
import { useQuery } from '../lib/useQuery';

import type { ChartConfiguration } from 'chart.js';

import type { AcademicYear, ClassRoom } from '../lib/types';

interface SubjectPerf {
  subjectId: string;
  code: string;
  name: string;
  average: number;
  highest: number;
  lowest: number;
  entries: number;
}
interface ClassPerf {
  classId: string;
  name: string;
  students: number;
  averageGpa: number | null;
  averageScore: number | null;
}

export default function Analytics() {
  const [semesterId, setSemesterId] = useState('');
  const [classId, setClassId] = useState('');

  const { data: year } = useQuery(
    () => api.get<AcademicYear>('/academic-years/active').then((r) => r.data),
    [],
  );
  const { data: classes } = useQuery(
    () => api.get<{ data: ClassRoom[] }>('/classes').then((r) => r.data),
    [],
  );

  useEffect(() => {
    if (year && !semesterId) {
      const current = year.semesters.find((s) => s.isCurrent) ?? year.semesters[0];
      if (current) setSemesterId(current.id);
    }
  }, [year, semesterId]);
  useEffect(() => {
    if (classes && !classId && classes.data[0]) setClassId(classes.data[0].id);
  }, [classes, classId]);

  const { data: subjectPerf, loading: loadingSubjects } = useQuery(
    () =>
      classId && semesterId
        ? api
            .get<{ data: SubjectPerf[] }>(
              `/analytics/subject-performance?classId=${classId}&semesterId=${semesterId}`,
            )
            .then((r) => r.data)
        : Promise.resolve(undefined),
    [classId, semesterId],
  );

  const { data: classPerf, loading: loadingClasses } = useQuery(
    () =>
      semesterId
        ? api
            .get<{ data: ClassPerf[] }>(`/analytics/class-performance?semesterId=${semesterId}`)
            .then((r) => r.data)
        : Promise.resolve(undefined),
    [semesterId],
  );

  const subjectConfig: ChartConfiguration = {
    type: 'bar',
    data: {
      labels: (subjectPerf?.data ?? []).map((s) => s.code),
      datasets: [
        {
          label: 'Class average',
          data: (subjectPerf?.data ?? []).map((s) => s.average),
          backgroundColor: CHART.main,
          borderRadius: 2,
        },
        {
          label: 'Highest',
          data: (subjectPerf?.data ?? []).map((s) => s.highest),
          backgroundColor: CHART.mute,
          borderRadius: 2,
        },
        {
          label: 'Lowest',
          data: (subjectPerf?.data ?? []).map((s) => s.lowest),
          backgroundColor: CHART.accent,
          borderRadius: 2,
        },
      ],
    },
    options: {
      maintainAspectRatio: false,
      scales: { y: { min: 0, max: 100 } },
      plugins: { legend: { position: 'bottom' } },
    },
  };

  const classConfig: ChartConfiguration = {
    type: 'bar',
    data: {
      labels: (classPerf?.data ?? []).map((c) => c.name),
      datasets: [
        {
          label: 'Average GPA',
          data: (classPerf?.data ?? []).map((c) => c.averageGpa ?? 0),
          backgroundColor: CHART.main,
          borderRadius: 2,
        },
      ],
    },
    options: {
      maintainAspectRatio: false,
      indexAxis: 'y',
      scales: { x: { min: 0, max: 4 } },
      plugins: { legend: { display: false } },
    },
  };

  return (
    <div>
      <PageHeader title="Analytics" subtitle="Subject, class and school-wide performance." />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:max-w-xl">
        <div>
          <label className="label" htmlFor="analytics-f1">
            Term
          </label>
          <select
            id="analytics-f1"
            className="input"
            value={semesterId}
            onChange={(e) => setSemesterId(e.target.value)}
          >
            {year?.semesters.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="analytics-f2">
            Class (for subject analysis)
          </label>
          <select
            id="analytics-f2"
            className="input"
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
          >
            {classes?.data.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.stream}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="card-title mb-4">
            Subject performance, {classes?.data.find((c) => c.id === classId)?.name ?? ''}
          </h2>
          {loadingSubjects ? (
            <TableSkeleton rows={4} cols={2} />
          ) : (subjectPerf?.data.length ?? 0) > 0 ? (
            <Chart config={subjectConfig} height={320} />
          ) : (
            <EmptyState
              title="Nothing published for this term"
              icon="bar-chart"
              hint="Choose another term above, or publish this one first."
            />
          )}
        </div>
        <div className="card p-5">
          <h2 className="card-title mb-4">Average GPA by class</h2>
          {loadingClasses ? (
            <TableSkeleton rows={4} cols={2} />
          ) : classPerf?.data.some((c) => c.averageGpa !== null) ? (
            <Chart config={classConfig} height={320} />
          ) : (
            <EmptyState
              title="Nothing published for this term"
              hint="Choose another term above, or publish this one first."
              icon="bar-chart"
            />
          )}
        </div>
      </div>

      {(subjectPerf?.data.length ?? 0) > 0 && (
        <div className="card mt-4 overflow-hidden">
          <h3 className="border-b border-stone-200 px-5 py-3.5 font-semibold dark:border-stone-800">
            Subject breakdown
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-stone-200 dark:border-stone-800">
                <tr>
                  <th className="th">Subject</th>
                  <th className="th text-right">Average</th>
                  <th className="th text-right">Highest</th>
                  <th className="th text-right">Lowest</th>
                  <th className="th text-right">Students</th>
                </tr>
              </thead>
              <tbody>
                {subjectPerf!.data.map((s) => (
                  <tr
                    key={s.subjectId}
                    className="border-b border-stone-100 last:border-0 dark:border-stone-800"
                  >
                    <td className="td">
                      <span className="font-medium">{s.name}</span>{' '}
                      <span className="text-xs text-stone-500 dark:text-stone-400">{s.code}</span>
                    </td>
                    <td className="td text-right font-semibold">{s.average}%</td>
                    <td className="td text-right">{s.highest}%</td>
                    <td className="td text-right">{s.lowest}%</td>
                    <td className="td text-right">{s.entries}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

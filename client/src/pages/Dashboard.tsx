import { useState } from 'react';
import { Link } from 'react-router-dom';

import { GpaTrend } from '../components/Chart';
import { Icon } from '../components/Icon';
import { SubjectResults } from '../components/SubjectResults';
import { Badge, EmptyState, PageHeader, Stat, StatStrip } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useQuery } from '../lib/useQuery';
import { useStudentResults } from '../lib/useStudentResults';
import { cx, fmtDate, gradeBadgeClass, ordinal } from '../lib/utils';

import type { DashboardStats, TeacherRow } from '../lib/types';

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="skeleton h-28" />
      <div className="skeleton h-72" />
    </div>
  );
}

function LoadError({ message, retry }: { message: string | null; retry: () => void }) {
  return (
    <div className="card">
      <EmptyState
        title="We couldn't load your dashboard"
        hint={message ?? undefined}
        icon="warning"
        action={
          <button className="btn-secondary" onClick={retry}>
            Try again
          </button>
        }
      />
    </div>
  );
}

/** How many results earned each letter, best grade first. */
function GradeDistribution({ rows: unsorted }: { rows: DashboardStats['distribution'] }) {
  // "B+" must come before "B", which plain alphabetical order gets wrong.
  const rank = (letter: string) =>
    letter.charCodeAt(0) * 10 + (letter.endsWith('+') ? 0 : letter.endsWith('-') ? 2 : 1);
  const rows = [...unsorted].sort((a, b) => rank(a.letter) - rank(b.letter));
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  const top = Math.max(...rows.map((r) => r.count));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.letter} className="grid grid-cols-[2rem_1fr_6.5rem] items-center gap-3 text-sm">
          <span className="font-semibold text-stone-900 dark:text-white">{r.letter}</span>
          <span className="h-5 rounded-sm bg-stone-100 dark:bg-stone-800">
            <span
              className={cx(
                'block h-full rounded-sm',
                r.letter.startsWith('F') ? 'bg-rose-700' : 'bg-brand-600 dark:bg-brand-400',
              )}
              style={{ width: `${(r.count / top) * 100}%` }}
            />
          </span>
          <span className="text-right tabular-nums text-stone-600 dark:text-stone-400">
            {r.count} ({Math.round((r.count / total) * 100)}%)
          </span>
        </li>
      ))}
    </ul>
  );
}

const RELEASE_STEPS = [
  {
    title: 'Enter marks',
    text: 'Teachers fill in and submit their marks sheets.',
    to: '/grade-entry',
    link: 'Open grade entry',
  },
  {
    title: 'Approve',
    text: 'Check each sheet. Grades and positions are worked out for you.',
    to: '/approvals',
    link: 'Open approvals',
  },
  {
    title: 'Publish',
    text: 'Release results, then generate the report cards.',
    to: '/report-cards',
    link: 'Open report cards',
  },
];

/** Shown until the active term has results, in place of a page of empty charts. */
function TermNotPublished({ term }: { term: string }) {
  return (
    <section className="card p-5 sm:p-6">
      <h2 className="font-display text-xl font-semibold text-stone-900 dark:text-white">
        {term} has no published results yet
      </h2>
      <p className="mt-1 max-w-prose text-sm text-stone-600 dark:text-stone-400">
        Grade distribution, top students and recent results appear here after the last step.
      </p>
      <ol className="mt-5 grid gap-5 md:grid-cols-3">
        {RELEASE_STEPS.map((s, i) => (
          <li key={s.title} className="border-t-2 border-brand-700 pt-3 dark:border-brand-400">
            <div className="font-semibold text-stone-900 dark:text-white">
              {i + 1}. {s.title}
            </div>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{s.text}</p>
            <Link
              to={s.to}
              className="mt-2 inline-block py-1 text-sm font-semibold text-brand-700 hover:underline dark:text-brand-300"
            >
              {s.link}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

function StudentRanking({
  title,
  hint,
  rows,
}: {
  title: string;
  hint: string;
  rows: DashboardStats['topStudents'];
}) {
  return (
    <section className="card overflow-hidden">
      <div className="px-5 pb-3 pt-4">
        <h2 className="card-title">{title}</h2>
        <p className="text-sm text-stone-600 dark:text-stone-400">{hint}</p>
      </div>
      <table className="w-full">
        <thead className="sr-only">
          <tr>
            <th>Student</th>
            <th>Average</th>
            <th>GPA</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.studentId} className="border-t border-stone-200 dark:border-stone-800">
              <td className="td pl-5">
                <Link
                  to={`/students/${s.studentId}`}
                  className="font-medium text-stone-900 hover:underline dark:text-white"
                >
                  {s.name}
                </Link>
                <div className="text-stone-500 dark:text-stone-400">{s.className}</div>
              </td>
              <td className="td text-right text-stone-600 dark:text-stone-400">
                {s.average.toFixed(1)}%
              </td>
              <td className="td w-28 whitespace-nowrap pr-5 text-right font-semibold">
                {s.gpa.toFixed(2)} GPA
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function AdminDashboard() {
  const { data, loading, error, refetch } = useQuery(
    () => api.get<DashboardStats>('/analytics/dashboard').then((r) => r.data),
    [],
  );

  if (loading) return <DashboardSkeleton />;
  if (!data) return <LoadError message={error} retry={() => void refetch()} />;

  const term = data.activeSemester?.name ?? 'This term';
  const pending = data.pendingSubmissions;
  const hasResults = data.distribution.length > 0;

  return (
    <div className="space-y-6">
      {pending > 0 && (
        <Link
          to="/approvals"
          className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-lg border border-gold-400 bg-gold-100 px-5 py-4 text-stone-900 transition-colors hover:bg-gold-200 dark:border-gold-700 dark:bg-gold-950 dark:text-gold-100 dark:hover:bg-gold-900"
        >
          <span>
            <span className="block font-semibold">
              {pending} marks {pending === 1 ? 'sheet is' : 'sheets are'} waiting for your approval
            </span>
            <span className="text-sm">
              Results stay hidden from families until you approve them.
            </span>
          </span>
          <span className="font-semibold underline underline-offset-4">Review now</span>
        </Link>
      )}

      <StatStrip>
        <Stat
          label="Students"
          value={data.counts.students}
          hint={`in ${data.counts.classes} classes`}
        />
        <Stat
          label="Teachers"
          value={data.counts.teachers}
          hint={`covering ${data.counts.subjects} subjects`}
        />
        <Stat
          label="Average score"
          value={data.averagePerformance !== null ? `${data.averagePerformance}%` : '—'}
          hint={data.averagePerformance !== null ? term : `${term}, not published`}
        />
        <Stat label="Current term" value={term} hint={data.activeSemester?.academicYear?.name} />
      </StatStrip>

      {!hasResults && <TermNotPublished term={term} />}

      <div className={cx('grid items-start gap-6', hasResults && 'lg:grid-cols-[3fr_2fr]')}>
        {hasResults && (
          <section className="card p-5">
            <h2 className="card-title mb-4">Grades awarded in {term}</h2>
            <GradeDistribution rows={data.distribution} />
          </section>
        )}
        {data.gpaTrend.length > 0 && (
          <section className="card p-5">
            <h2 className="card-title mb-3">School average GPA</h2>
            <GpaTrend
              label="Average GPA"
              points={data.gpaTrend.map((t) => ({ term: t.semester, gpa: t.average ?? 0 }))}
            />
          </section>
        )}
      </div>

      {hasResults && (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <StudentRanking
              title="Top students"
              hint={`Highest GPA in ${term}`}
              rows={data.topStudents}
            />
            <StudentRanking
              title="Lowest GPA"
              hint="Students who may need extra support"
              rows={data.bottomStudents}
            />
          </div>

          <section className="card overflow-hidden">
            <h2 className="card-title px-5 py-4">Recently published</h2>
            <ul className="divide-y divide-stone-200 border-t border-stone-200 dark:divide-stone-800 dark:border-stone-800">
              {data.recentResults.map((r) => (
                <li key={r.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                  <div className="min-w-0 flex-1 sm:flex sm:gap-6">
                    <div className="font-medium text-stone-900 sm:w-56 dark:text-white">
                      {r.student}
                    </div>
                    <div className="text-stone-600 dark:text-stone-400">{r.subject}</div>
                  </div>
                  <span className="hidden text-stone-500 sm:block dark:text-stone-400">
                    {fmtDate(r.computedAt)}
                  </span>
                  <span className="w-16 text-right font-semibold tabular-nums">
                    {r.percentage.toFixed(1)}%
                  </span>
                  <Badge className={cx('min-w-9 justify-center', gradeBadgeClass(r.letterGrade))}>
                    {r.letterGrade}
                  </Badge>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

function TeacherDashboard() {
  const { data, loading, error, refetch } = useQuery(
    () => api.get<TeacherRow>('/teachers/me').then((r) => r.data),
    [],
  );
  const { data: questions } = useQuery(
    () => api.get<{ openCount: number }>('/mark-questions?status=open').then((r) => r.data),
    [],
  );
  if (loading) return <DashboardSkeleton />;
  if (!data) return <LoadError message={error} retry={() => void refetch()} />;

  // Group by class. A class taught in two subjects still counts its students once.
  const classes = [...new Map(data.assignments.map((a) => [a.classRoom.id, a.classRoom])).values()];
  const students = classes.reduce((sum, c) => sum + (c._count?.students ?? 0), 0);

  return (
    <div className="space-y-6">
      {(questions?.openCount ?? 0) > 0 && (
        <Link
          to="/questions"
          className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-lg border border-gold-400 bg-gold-100 px-5 py-4 text-stone-900 transition-colors hover:bg-gold-200 dark:border-gold-700 dark:bg-gold-950 dark:text-gold-100 dark:hover:bg-gold-900"
        >
          <span className="font-semibold">
            {questions!.openCount} {questions!.openCount === 1 ? 'question' : 'questions'} about
            marks waiting for your reply
          </span>
          <span className="font-semibold underline underline-offset-4">Reply now</span>
        </Link>
      )}

      <StatStrip cols={3}>
        <Stat label="Students you teach" value={students} />
        <Stat label="Classes" value={classes.length} />
        <Stat label="Subjects" value={new Set(data.assignments.map((a) => a.subject.id)).size} />
      </StatStrip>

      {data.assignments.length === 0 ? (
        <div className="card">
          <EmptyState
            title="No classes assigned yet"
            hint="Ask an administrator to assign your subjects and classes."
          />
        </div>
      ) : (
        <section>
          <h2 className="font-display text-xl font-semibold text-stone-900 dark:text-white">
            Your marks sheets
          </h2>
          <div className="mt-3 grid items-start gap-6 lg:grid-cols-2">
            {classes.map((c) => (
              <div key={c.id} className="card overflow-hidden">
                <div className="flex items-baseline justify-between gap-3 px-5 py-4">
                  <h3 className="card-title">
                    {c.name} {c.stream}
                  </h3>
                  <span className="text-sm text-stone-600 dark:text-stone-400">
                    {c._count?.students ?? 0} students
                  </span>
                </div>
                <ul>
                  {data.assignments
                    .filter((a) => a.classRoom.id === c.id)
                    .map((a) => (
                      <li
                        key={a.subject.id}
                        className="border-t border-stone-200 dark:border-stone-800"
                      >
                        <Link
                          to={`/grade-entry?classId=${c.id}&subjectId=${a.subject.id}`}
                          className="group flex min-h-14 items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-brand-50 dark:hover:bg-stone-800"
                        >
                          <span>
                            <span className="font-medium text-stone-900 dark:text-white">
                              {a.subject.name}
                            </span>{' '}
                            <span className="text-sm text-stone-500 dark:text-stone-400">
                              {a.subject.code}
                            </span>
                          </span>
                          <span className="shrink-0 text-sm font-semibold text-brand-700 group-hover:underline dark:text-brand-300">
                            Enter marks
                          </span>
                        </Link>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function StudentDashboard() {
  const { user } = useAuth();
  const isParent = user?.role === 'PARENT';
  const children = user?.parent?.children ?? [];
  const [childId, setChildId] = useState(children[0]?.id ?? '');
  const targetId = isParent ? childId : user?.student?.id;
  const child = children.find((c) => c.id === childId);
  const { data, loading, error, refetch } = useStudentResults(targetId);

  if (!targetId)
    return (
      <div className="card">
        <EmptyState
          title="No student linked"
          hint="Contact the school to link a student to your account."
          icon="users"
        />
      </div>
    );

  return (
    <div className="space-y-6">
      {isParent && children.length > 1 && (
        <div className="max-w-sm">
          <label className="label" htmlFor="child-switcher">
            Showing results for
          </label>
          <select
            id="child-switcher"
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

      {loading ? (
        <DashboardSkeleton />
      ) : !data ? (
        <LoadError message={error} retry={() => void refetch()} />
      ) : (
        <>
          {data.waitingFor && (
            <p className="text-sm text-stone-700 dark:text-stone-300">
              <strong className="font-semibold">{data.waitingFor} is not published yet.</strong>{' '}
              These are the results from {data.semester.name}. You&apos;ll get a notification when
              new ones are out.
            </p>
          )}
          {data.gpa && (
            <StatStrip cols={3}>
              <Stat
                label="Average score"
                value={`${data.gpa.average.toFixed(1)}%`}
                hint={data.semester.name}
              />
              <Stat
                label="Position in class"
                value={data.gpa.position ? ordinal(data.gpa.position) : '—'}
                hint={data.gpa.classSize ? `of ${data.gpa.classSize} students` : undefined}
              />
              <Stat label="GPA" value={data.gpa.gpa.toFixed(2)} hint="out of 4.00" />
            </StatStrip>
          )}
          <section className="card overflow-hidden">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-stone-200 px-4 py-4 sm:px-5 dark:border-stone-800">
              <h2 className="card-title">
                {isParent && child ? `${child.user.name.split(' ')[0]}'s results` : 'Your results'},{' '}
                {data.semester.name}
              </h2>
              <Link
                to="/grades"
                className="text-sm font-semibold text-brand-700 hover:underline dark:text-brand-300"
              >
                All terms
              </Link>
            </div>
            {data.results.length === 0 ? (
              <EmptyState
                title="No published results yet"
                hint="You'll get a notification when grades are published."
                icon="book"
              />
            ) : (
              <SubjectResults
                results={data.results}
                studentId={targetId}
                semesterId={data.semester.id}
              />
            )}
          </section>
          <Link to="/report-cards" className="btn-secondary">
            <Icon name="file-text" size={16} /> Report cards
          </Link>
        </>
      )}
    </div>
  );
}

export default function Dashboard() {
  const { user, hasRole } = useAuth();
  const subtitle = hasRole('ADMIN')
    ? 'Enrolment, results and what needs your attention.'
    : hasRole('TEACHER')
      ? 'Pick a class and subject to enter marks.'
      : hasRole('PARENT')
        ? "Your child's latest published results."
        : 'Your latest published results.';

  return (
    <div>
      <PageHeader title={`Welcome, ${user?.name.split(' ')[0]}`} subtitle={subtitle} />
      {hasRole('ADMIN') ? (
        <AdminDashboard />
      ) : hasRole('TEACHER') ? (
        <TeacherDashboard />
      ) : (
        <StudentDashboard />
      )}
    </div>
  );
}

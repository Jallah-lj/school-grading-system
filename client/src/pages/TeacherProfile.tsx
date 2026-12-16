import { Link, useNavigate, useParams } from 'react-router-dom';

import { Icon } from '../components/Icon';
import { Badge, EmptyState, Spinner, Stat, StatStrip } from '../components/ui';
import { api } from '../lib/api';
import { useQuery } from '../lib/useQuery';
import { fmtDate, initials } from '../lib/utils';

interface TeacherDetail {
  id: string;
  staffNumber: string;
  qualification?: string | null;
  photoUrl?: string | null;
  hireDate?: string | null;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    isActive: boolean;
    phone?: string | null;
    lastLoginAt?: string | null;
  };
  assignments: {
    id?: string;
    subject: { id: string; code: string; name: string };
    classRoom: { id: string; name: string; stream: string; _count?: { students: number } };
  }[];
  homeroomClasses?: {
    id: string;
    name: string;
    stream: string;
    _count?: { students: number };
  }[];
}

interface TeacherProfileProps {
  /** Optional id override — used when rendering a teacher's own profile. */
  profileId?: string;
  /** When true, shows the page as a read-only self-profile. */
  self?: boolean;
}

export default function TeacherProfile({ profileId, self = false }: TeacherProfileProps = {}) {
  const { id: paramId } = useParams<{ id: string }>();
  const id = profileId ?? paramId;
  const navigate = useNavigate();

  const {
    data: teacher,
    loading,
    error,
  } = useQuery(() => {
    if (!id) return Promise.resolve(undefined);
    // Self-profile uses the /me endpoint; otherwise the detail page by id.
    const url = self ? '/teachers/me' : `/teachers/${id}`;
    return api.get<TeacherDetail>(url).then((r) => r.data);
  }, [id, self]);

  if (!id) return null;

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center gap-3 text-stone-500 dark:text-stone-400">
        <Spinner /> Loading profile…
      </div>
    );
  }

  if (error || !teacher) {
    return (
      <div className="card">
        <EmptyState
          title="Teacher not found"
          hint={error ?? 'This teacher may have been removed.'}
          icon="users"
        />
        <div className="pb-6 text-center">
          <button className="btn-secondary" onClick={() => navigate(self ? '/' : '/teachers')}>
            {self ? 'Back to dashboard' : 'Back to teachers'}
          </button>
        </div>
      </div>
    );
  }

  const uniqueClasses = new Set(teacher.assignments.map((a) => a.classRoom.id)).size;
  const uniqueSubjects = new Set(teacher.assignments.map((a) => a.subject.id)).size;
  // A class taught in two subjects still counts its students once.
  const totalStudents = [
    ...new Map(teacher.assignments.map((a) => [a.classRoom.id, a.classRoom])).values(),
  ].reduce((sum, c) => sum + (c._count?.students ?? 0), 0);

  return (
    <div>
      <button
        className="btn-ghost mb-4 px-2 py-1.5 text-sm"
        onClick={() => navigate(self ? '/' : '/teachers')}
      >
        <Icon name="arrow-left" size={15} /> {self ? 'Back to dashboard' : 'Back to teachers'}
      </button>

      <div className="mb-6 flex flex-wrap items-center gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-brand-700 font-display text-xl font-semibold text-white">
          {teacher.photoUrl ? (
            <img src={teacher.photoUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            initials(teacher.user.name)
          )}
        </div>
        <div className="min-w-0 flex-1 basis-56">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-stone-900 dark:text-white">
              {teacher.user.name}
            </h1>
            {!teacher.user.isActive && (
              <Badge className="bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-400">
                Account disabled
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-sm text-stone-600 dark:text-stone-400">
            {teacher.qualification ? `${teacher.qualification} · ` : ''}
            {teacher.staffNumber}
          </p>
        </div>
        {!self && (
          <Link to="/teachers" className="btn-secondary">
            Manage assignments
          </Link>
        )}
      </div>

      <div className="mb-6">
        <StatStrip cols={3}>
          <Stat label="Students taught" value={totalStudents} />
          <Stat label="Classes" value={uniqueClasses} />
          <Stat label="Subjects" value={uniqueSubjects} />
        </StatStrip>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-1">
          <div className="card p-5">
            <h2 className="card-title mb-3">Profile details</h2>
            <dl className="space-y-3 text-sm">
              {[
                ['Full name', teacher.user.name],
                ['Staff number', teacher.staffNumber],
                ['Email', teacher.user.email],
                ['Phone', teacher.user.phone || '—'],
                ['Qualification', teacher.qualification || '—'],
                ['Hire date', fmtDate(teacher.hireDate)],
                ['Joined system', fmtDate(teacher.createdAt)],
                ['Last login', fmtDate(teacher.user.lastLoginAt)],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="flex justify-between gap-3 border-b border-stone-100 pb-2 last:border-0 dark:border-stone-800"
                >
                  <dt className="text-stone-500 dark:text-stone-400">{label}</dt>
                  <dd className="min-w-0 break-words text-right font-medium text-stone-800 dark:text-stone-200">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {(teacher.homeroomClasses?.length ?? 0) > 0 && (
            <div className="card p-5">
              <h2 className="card-title mb-3">Homeroom classes</h2>
              <ul className="space-y-2">
                {teacher.homeroomClasses!.map((c) => (
                  <li
                    key={c.id}
                    className="flex items-center justify-between rounded-lg bg-stone-50 px-3 py-2 text-sm dark:bg-stone-800/60"
                  >
                    <span className="font-medium">
                      {c.name} {c.stream}
                    </span>
                    <span className="text-xs text-stone-500 dark:text-stone-400">
                      {c._count?.students ?? 0} students
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="min-w-0 lg:col-span-2">
          <div className="card overflow-hidden">
            <div className="border-b border-stone-200 px-5 py-3.5 dark:border-stone-800">
              <h2 className="font-semibold">Teaching assignments</h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Subject and class combinations this teacher is responsible for.
              </p>
            </div>
            {teacher.assignments.length === 0 ? (
              <EmptyState
                title="No assignments yet"
                hint="Assign subjects and classes from the Teachers page."
                icon="book"
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr>
                      <th className="th">Subject</th>
                      <th className="th">Code</th>
                      <th className="th">Class</th>
                      <th className="th text-right">Students</th>
                    </tr>
                  </thead>
                  <tbody>
                    {teacher.assignments.map((a) => (
                      <tr
                        key={a.id ?? `${a.subject.id}-${a.classRoom.id}`}
                        className="border-t border-stone-100 dark:border-stone-800"
                      >
                        <td className="td font-medium">{a.subject.name}</td>
                        <td className="td font-mono text-xs font-semibold text-brand-700 dark:text-brand-400">
                          {a.subject.code}
                        </td>
                        <td className="td">
                          {a.classRoom.name} {a.classRoom.stream}
                        </td>
                        <td className="td text-right">{a.classRoom._count?.students ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

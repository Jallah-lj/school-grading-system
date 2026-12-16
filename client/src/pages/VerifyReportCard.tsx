import { Link, useParams } from 'react-router-dom';

import { Icon } from '../components/Icon';
import { Spinner } from '../components/ui';
import { api, apiUrl } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useQuery } from '../lib/useQuery';
import { cx, ordinal } from '../lib/utils';

import type { ReactNode } from 'react';

import type { ReportCardDetail, SignatureSlot } from '../lib/types';

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="font-doc text-lg font-bold text-brand-900 print:text-base">{children}</h2>;
}

function Signature({ label, sig }: { label: string; sig: SignatureSlot | null }) {
  return (
    <div className="min-w-0 text-center">
      <div className="flex h-12 items-end justify-center">
        {sig?.dataUrl && (
          <img
            src={sig.dataUrl}
            alt={`Signature of ${sig.name}`}
            className="max-h-12 max-w-full object-contain"
          />
        )}
      </div>
      <div className="border-t border-stone-500 pt-1.5">
        {sig?.name && <div className="font-doc text-base font-bold leading-tight">{sig.name}</div>}
        <div className="text-xs leading-snug text-stone-600">{sig?.title ?? label}</div>
      </div>
    </div>
  );
}

/**
 * Public report card (opened from the QR code, or from the Report cards page).
 * One layout serves phone, tablet, desktop and A4 print. The paper stays white in
 * dark mode so it always looks like, and prints as, the official document.
 * Note: A4 is about 730px wide, so print picks up `sm:` styles but not `md:`.
 */
export default function VerifyReportCard() {
  const { code } = useParams<{ code: string }>();
  const { user } = useAuth();
  const { data, loading, error } = useQuery(
    () => api.get<ReportCardDetail>(`/report-cards/verify/${code}`).then((r) => r.data),
    [code],
  );
  const home = user ? '/report-cards' : '/login';
  const homeLabel = user ? 'Report cards' : 'Sign in';

  if (loading) {
    return (
      <div
        role="status"
        className="flex min-h-dvh items-center justify-center gap-3 text-sm text-stone-600 dark:text-stone-400"
      >
        <Spinner className="text-brand-700 dark:text-brand-300" /> Checking this report card…
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-4">
        <div className="card max-w-md p-6 text-center sm:p-8">
          <Icon name="x-circle" size={32} className="mx-auto text-rose-700 dark:text-rose-400" />
          <h1 className="mt-3 font-display text-xl font-semibold text-stone-900 dark:text-white">
            Report card not verified
          </h1>
          <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400">
            {error ?? 'This report card could not be found.'} Check the code on the card, or ask the
            school office.
          </p>
          <Link to={home} className="btn-secondary mt-5">
            {homeLabel}
          </Link>
        </div>
      </div>
    );
  }

  const { school, student, semester, gpa, results } = data;
  const details: [string, string][] = [
    ['Class', student.className],
    ['Admission no.', student.admissionNumber],
    ['Credits', gpa ? String(gpa.totalCredits) : '—'],
    ['Date issued', data.publishedAt ? longDate(data.publishedAt) : '—'],
  ];
  const summary = [
    {
      label: 'Average',
      value: gpa ? `${gpa.average.toFixed(1)}%` : '—',
      hint: `${results.length} subject${results.length === 1 ? '' : 's'}`,
    },
    {
      label: 'Position',
      value: gpa?.position ? ordinal(gpa.position) : '—',
      hint: gpa?.classSize ? `out of ${gpa.classSize}` : 'in class',
    },
    { label: 'GPA', value: gpa ? gpa.gpa.toFixed(2) : '—', hint: 'out of 4.00' },
  ];
  const remarks = [
    { title: "Class teacher's remarks", body: data.teacherRemarks },
    { title: "Principal's remarks", body: data.principalRemarks },
  ];
  const scale = data.gradingScale ?? [];
  // A long subject list prints with tighter rows so the card still fits one A4 page.
  const dense = results.length > 10;
  const cell = cx('px-1 py-2.5 sm:px-3 sm:py-2', dense ? 'print:py-0.5' : 'print:py-1.5');

  return (
    <div className="verify-report-page min-h-dvh px-2 py-3 sm:px-6 sm:py-8">
      <div className="no-print mx-auto mb-3 flex max-w-4xl items-center justify-between gap-2 sm:mb-4">
        <Link to={home} className="btn-ghost px-2.5">
          <Icon name="arrow-left" size={16} /> {homeLabel}
        </Link>
        <button className="btn-primary" onClick={() => window.print()}>
          <Icon name="printer" size={16} /> Print or save PDF
        </button>
      </div>

      <main className="verify-paper print-area mx-auto max-w-4xl border-t-8 border-brand-900 bg-white text-stone-900 shadow-sm">
        <div className="px-4 pb-6 pt-5 sm:px-10 sm:pb-8 sm:pt-7 print:px-2 print:pb-3 print:pt-3">
          {/* Letterhead */}
          <header className="text-center">
            {school.hasBadge && (
              <img
                src={apiUrl('/school/badge')}
                alt=""
                onError={(e) => {
                  e.currentTarget.hidden = true;
                }}
                className="mx-auto mb-2 h-16 w-16 object-contain sm:h-20 sm:w-20 print:mb-1 print:h-12 print:w-12"
              />
            )}
            <p className="font-doc text-balance text-2xl font-bold leading-tight text-brand-900 sm:text-3xl print:text-2xl">
              {school.name}
            </p>
            {school.motto && (
              <p className="font-doc mt-0.5 text-balance text-base italic text-stone-600 print:text-sm">
                {school.motto}
              </p>
            )}
            <div className="mt-4 border-y border-gold-500 py-2 print:mt-2 print:py-1">
              <h1 className="font-doc text-lg font-bold leading-snug sm:text-xl print:text-lg">
                Student report card
              </h1>
              <p className="text-sm text-stone-700">
                {semester.name}, academic year {semester.academicYear}
              </p>
            </div>
          </header>

          {/* Student */}
          <section aria-label="Student" className="mt-5 print:mt-3">
            <div className="text-xs text-stone-600">Student</div>
            <div className="font-doc break-words text-2xl font-bold leading-tight sm:text-[1.75rem] print:text-xl">
              {student.name}
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4 print:mt-2">
              {details.map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-xs text-stone-600">{label}</dt>
                  <dd className="break-words text-sm font-semibold sm:text-base print:text-sm">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Key figures */}
          <dl className="mt-5 grid grid-cols-3 divide-x divide-brand-600 bg-brand-900 text-center text-white print:mt-3">
            {summary.map((s) => (
              <div key={s.label} className="min-w-0 px-1 py-3 sm:py-4 print:py-2">
                <dt className="text-xs text-brand-100 sm:text-sm print:text-xs">{s.label}</dt>
                <dd className="font-doc text-2xl font-bold leading-tight sm:text-3xl print:text-2xl">
                  {s.value}
                </dd>
                <dd className="text-xs text-brand-200">{s.hint}</dd>
              </div>
            ))}
          </dl>

          {/* Results: the same table everywhere; phones fold code and remark under the subject. */}
          <section className="mt-6 print:mt-3">
            <SectionTitle>Subject results</SectionTitle>
            <table className="mt-2 w-full text-sm sm:text-base print:mt-1 print:text-sm">
              <thead>
                <tr className="border-b-2 border-brand-900 text-left text-xs text-stone-700 sm:text-sm print:text-xs">
                  <th scope="col" className="py-2 pr-1.5 font-semibold sm:pr-3 print:py-1">
                    Subject
                  </th>
                  <th scope="col" className="px-1 text-right font-semibold sm:px-3">
                    Score
                  </th>
                  <th scope="col" className="px-1 text-center font-semibold sm:px-3">
                    Grade
                  </th>
                  <th scope="col" className="hidden px-3 text-right font-semibold sm:table-cell">
                    Point
                  </th>
                  <th scope="col" className="pl-1 text-right font-semibold sm:px-3">
                    Rank
                  </th>
                  <th scope="col" className="hidden pl-3 font-semibold sm:table-cell">
                    Remark
                  </th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.code} className="border-b border-stone-200">
                    <th scope="row" className={cx(cell, 'pl-0! text-left font-normal')}>
                      <span className="font-semibold [overflow-wrap:anywhere]">{r.name}</span>
                      <span className="hidden text-sm text-stone-600 sm:inline"> {r.code}</span>
                      {r.remark && (
                        <span className="block text-xs text-stone-600 sm:hidden">{r.remark}</span>
                      )}
                    </th>
                    <td className={cx(cell, 'text-right')}>{r.percentage.toFixed(1)}%</td>
                    <td
                      className={cx(
                        cell,
                        'text-center font-bold',
                        r.letterGrade.startsWith('F') ? 'text-rose-700' : 'text-brand-800',
                      )}
                    >
                      {r.letterGrade}
                    </td>
                    <td className={cx(cell, 'hidden text-right sm:table-cell')}>
                      {r.gradePoint.toFixed(1)}
                    </td>
                    <td className={cx(cell, 'pr-0! text-right sm:pr-3!')}>{ordinal(r.position)}</td>
                    <td className={cx(cell, 'hidden min-w-24 pr-0! text-stone-700 sm:table-cell')}>
                      {r.remark}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {scale.length > 0 && (
              <p className="mt-2.5 text-xs leading-relaxed text-stone-600 print:mt-1.5">
                <span className="font-semibold text-stone-800">Grades:</span>{' '}
                {scale.map((b, i) => (
                  <span key={b.letter}>
                    <span className="whitespace-nowrap">
                      <span className="font-semibold text-stone-800">{b.letter}</span>{' '}
                      {i > 0 && i === scale.length - 1
                        ? `below ${scale[i - 1]!.minScore}%`
                        : `${b.minScore}%+`}
                    </span>
                    {i < scale.length - 1 && ', '}
                  </span>
                ))}
              </p>
            )}
          </section>

          {/* Remarks */}
          <section className="mt-6 grid gap-4 sm:grid-cols-2 sm:gap-8 print:mt-3">
            {remarks.map((r) => (
              <div key={r.title} className="min-w-0">
                <SectionTitle>{r.title}</SectionTitle>
                <p className="mt-1 break-words text-base leading-relaxed text-stone-800 print:text-sm print:leading-snug">
                  {r.body || 'No remarks this term.'}
                </p>
              </div>
            ))}
          </section>

          {/* Two signatures side by side, with the code between them when there is room. */}
          <section
            aria-label="Signatures and verification"
            className="mt-7 grid grid-cols-2 items-end gap-x-6 gap-y-6 sm:grid-cols-[1fr_auto_1fr] sm:gap-x-10 print:mt-4"
          >
            <Signature label="Class teacher" sig={data.signatures?.classTeacher ?? null} />
            <div className="order-last col-span-2 text-center sm:order-none sm:col-span-1">
              {data.qr && (
                <img
                  src={data.qr}
                  alt="QR code that opens this report card"
                  className="mx-auto h-28 w-28 sm:h-24 sm:w-24 print:h-16 print:w-16"
                />
              )}
              <div className="text-xs text-stone-600">Scan to verify</div>
              <div className="font-mono text-sm font-semibold print:text-xs">
                {data.verificationCode}
              </div>
            </div>
            <Signature label="Principal" sig={data.signatures?.principal ?? null} />
          </section>
        </div>
      </main>

      <p className="no-print mx-auto mt-4 flex max-w-xl items-start justify-center gap-2 px-3 text-sm text-stone-700 dark:text-stone-300">
        <Icon
          name="shield-check"
          size={18}
          className="mt-0.5 shrink-0 text-brand-700 dark:text-brand-300"
        />
        <span className="text-pretty">
          Verified against {school.name}&apos;s records. If a printed copy shows different results,
          trust this page.
        </span>
      </p>
    </div>
  );
}

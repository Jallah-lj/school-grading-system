import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';

import { Icon } from '../components/Icon';
import { Spinner } from '../components/ui';
import { api, apiError, apiUrl } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useQuery } from '../lib/useQuery';

import type { SchoolPublicInfo } from '../lib/types';

const schema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});
type FormValues = z.infer<typeof schema>;

/** Illustration only: shows visitors what a published card looks like. */
const SAMPLE_MARKS = [
  { subject: 'Mathematics', score: '81.4', grade: 'A' },
  { subject: 'Kinyarwanda', score: '76.9', grade: 'B' },
  { subject: 'Physics', score: '62.2', grade: 'C' },
  { subject: 'History', score: '73.5', grade: 'B' },
];

function Crest({ school, size }: { school?: SchoolPublicInfo; size: 'h-11 w-11' | 'h-9 w-9' }) {
  return school?.hasBadge ? (
    <img
      src={apiUrl('/school/badge')}
      alt=""
      className={`${size} shrink-0 rounded-md bg-white object-contain p-1`}
    />
  ) : (
    <div
      aria-hidden="true"
      className={`${size} flex shrink-0 items-center justify-center rounded-md bg-gold-300 font-display text-xl font-bold text-brand-950`}
    >
      {(school?.name ?? 'S')[0]}
    </div>
  );
}

function SampleReportCard({ school }: { school?: SchoolPublicInfo }) {
  return (
    <figure className="max-w-sm">
      <div className="rounded-sm bg-white px-6 pb-5 pt-5 text-stone-800">
        <div className="flex items-center gap-3 border-b-2 border-brand-900 pb-3">
          <Crest school={school} size="h-9 w-9" />
          <div className="font-doc leading-tight">
            <div className="text-base font-bold">{school?.name ?? 'Your school'}</div>
            <div className="text-sm text-stone-600">Student report card</div>
          </div>
        </div>
        <table className="mt-2 w-full text-sm">
          <tbody>
            {SAMPLE_MARKS.map((m) => (
              <tr key={m.subject} className="border-b border-stone-200">
                <td className="py-1.5">{m.subject}</td>
                <td className="py-1.5 text-right">{m.score}%</td>
                <td className="w-10 py-1.5 text-right font-bold">{m.grade}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 flex items-end justify-between">
          <div>
            <div className="text-sm text-stone-600">Position in class</div>
            <div className="font-doc text-2xl font-bold leading-tight">4th of 31</div>
          </div>
          <Icon name="qr" size={44} />
        </div>
      </div>
      <figcaption className="mt-3 text-sm text-brand-200">
        Sample card. Scan the code on a real one to confirm the school issued it.
      </figcaption>
    </figure>
  );
}

function LegalLinks({ className }: { className?: string }) {
  return (
    <span className={`flex gap-4 ${className ?? ''}`}>
      <Link to="/terms" className="hover:underline">
        Terms
      </Link>
      <Link to="/privacy" className="hover:underline">
        Privacy
      </Link>
    </span>
  );
}

function FieldError({ id, children }: { id: string; children?: string }) {
  if (!children) return null;
  return (
    <p id={id} className="mt-1.5 text-sm font-medium text-rose-700 dark:text-rose-400">
      {children}
    </p>
  );
}

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
  });
  const { data: school } = useQuery(
    () => api.get<SchoolPublicInfo>('/school/public').then((r) => r.data),
    [],
  );

  const onSubmit = async (values: FormValues) => {
    setError(null);
    try {
      await login(values.email, values.password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(apiError(err));
    }
  };

  const copyright = `© ${new Date().getFullYear()} ${school?.name ?? 'School Grading System'}`;
  const schoolName = school?.name ?? 'School Grading System';

  return (
    <div className="flex min-h-dvh">
      {/* Branding panel */}
      <div className="hidden w-[46%] flex-col justify-between gap-8 bg-brand-900 px-12 py-9 text-white lg:flex xl:px-16">
        <div className="flex items-center gap-3">
          <Crest school={school} size="h-11 w-11" />
          <div className="min-w-0">
            <div className="font-display text-lg font-semibold leading-tight">{schoolName}</div>
            {school?.motto && <div className="text-sm text-brand-200">{school.motto}</div>}
          </div>
        </div>

        <div>
          <p className="mb-7 max-w-md text-balance font-display text-3xl font-semibold leading-tight tracking-tight">
            Marks, results and report cards for our school
          </p>
          <SampleReportCard school={school} />
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-sm text-brand-200">
          <span>{copyright}</span>
          <LegalLinks />
        </footer>
      </div>

      {/* Form panel */}
      <main className="flex flex-1 flex-col">
        <div className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6">
          <div className="w-full max-w-md">
            <div className="mb-6 flex items-center gap-3 lg:hidden">
              <Crest school={school} size="h-11 w-11" />
              <div className="min-w-0">
                <div className="font-display text-xl font-semibold leading-tight text-stone-900 dark:text-white">
                  {schoolName}
                </div>
                {school?.motto && (
                  <div className="text-sm text-stone-600 dark:text-stone-400">{school.motto}</div>
                )}
              </div>
            </div>

            <div className="card p-5 sm:p-8">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-stone-900 dark:text-white">
                Sign in
              </h1>
              <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-400">
                Use the email and password your school gave you.
              </p>

              {error && (
                <div
                  role="alert"
                  className="mt-5 flex items-start gap-2.5 rounded-md border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                >
                  <Icon name="warning" size={16} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-5" noValidate>
                <div>
                  <label className="label" htmlFor="email">
                    Email address
                  </label>
                  <input
                    id="email"
                    type="email"
                    className="input"
                    placeholder="you@school.rw"
                    autoComplete="email"
                    aria-invalid={!!errors.email}
                    aria-describedby="email-error"
                    {...register('email')}
                  />
                  <FieldError id="email-error">{errors.email?.message}</FieldError>
                </div>

                <div>
                  <label className="label" htmlFor="password">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      className="input pr-12"
                      autoComplete="current-password"
                      aria-invalid={!!errors.password}
                      aria-describedby="password-error"
                      {...register('password')}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      title={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-md text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
                    >
                      <Icon name={showPassword ? 'eye-off' : 'eye'} size={18} />
                    </button>
                  </div>
                  <FieldError id="password-error">{errors.password?.message}</FieldError>
                </div>

                <button type="submit" className="btn-primary w-full" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <Spinner className="text-white" />
                      Signing in…
                    </>
                  ) : (
                    'Sign in'
                  )}
                </button>
              </form>
            </div>

            <p className="mt-5 text-sm text-stone-600 dark:text-stone-400">
              <Link
                to="/forgot-password"
                className="font-semibold text-brand-700 hover:underline dark:text-brand-300"
              >
                Forgot your password?
              </Link>{' '}
              For a new account, ask the school office.
            </p>
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-4 text-sm text-stone-600 sm:px-6 dark:text-stone-400 lg:hidden">
          <span>{copyright}</span>
          <LegalLinks />
        </footer>
      </main>
    </div>
  );
}

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';

import { Icon } from '../components/Icon';
import { PasswordField } from '../components/PasswordField';
import { Spinner } from '../components/ui';
import { api, apiError } from '../lib/api';
import { newPasswordSchema } from '../lib/password';

const RESEND_SECONDS = 60;

const emailSchema = z.object({ email: z.string().trim().email('Enter a valid email address') });
const resetSchema = z
  .object({
    code: z
      .string()
      .transform((v) => v.replace(/\D/g, ''))
      .pipe(z.string().length(6, 'Enter the 6 digits from the email')),
    password: newPasswordSchema,
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, {
    message: 'The two passwords do not match',
    path: ['confirm'],
  });

type Step = 'email' | 'code' | 'office' | 'done';

export default function ForgotPassword() {
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [minutes, setMinutes] = useState(10);
  const [wait, setWait] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const emailForm = useForm<z.infer<typeof emailSchema>>({ resolver: zodResolver(emailSchema) });
  const resetForm = useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema) });

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const requestCode = async (address: string) => {
    setError(null);
    try {
      const { data } = await api.post<{ delivery?: 'email' | 'office'; expiresInMinutes?: number }>(
        '/auth/forgot-password',
        { email: address },
      );
      setEmail(address);
      if (data.delivery !== 'email') {
        setStep('office');
        return;
      }
      setMinutes(data.expiresInMinutes ?? 10);
      setWait(RESEND_SECONDS);
      setStep('code');
    } catch (err) {
      setError(apiError(err));
    }
  };

  const resetPassword = async (values: z.infer<typeof resetSchema>) => {
    setError(null);
    try {
      await api.post('/auth/reset-password', {
        email,
        code: values.code,
        newPassword: values.password,
      });
      setStep('done');
    } catch (err) {
      setError(apiError(err));
    }
  };

  const heading = {
    email: 'Reset your password',
    code: 'Check your email',
    office: 'Ask the school office',
    done: 'Password changed',
  }[step];

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-8">
      <div className="w-full max-w-md">
        <div className="card p-5 sm:p-8">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-stone-900 dark:text-white">
            {heading}
          </h1>

          {error && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-md border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
            >
              <Icon name="warning" size={16} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {step === 'email' && (
            <form
              onSubmit={emailForm.handleSubmit((v) => requestCode(v.email.toLowerCase()))}
              className="mt-2"
              noValidate
            >
              <p className="text-sm text-stone-600 dark:text-stone-400">
                We&apos;ll email you a code to set a new password.
              </p>
              <label className="label mt-5" htmlFor="email">
                Email address
              </label>
              <input
                id="email"
                type="email"
                className="input"
                placeholder="you@school.rw"
                autoComplete="email"
                aria-invalid={!!emailForm.formState.errors.email}
                aria-describedby="email-error"
                {...emailForm.register('email')}
              />
              <p
                id="email-error"
                className="mt-1.5 text-sm font-medium text-rose-700 empty:hidden dark:text-rose-400"
              >
                {emailForm.formState.errors.email?.message}
              </p>
              <button
                type="submit"
                className="btn-primary mt-5 w-full"
                disabled={emailForm.formState.isSubmitting}
              >
                {emailForm.formState.isSubmitting ? (
                  <>
                    <Spinner className="text-white" /> Sending…
                  </>
                ) : (
                  'Email me a code'
                )}
              </button>
            </form>
          )}

          {step === 'code' && (
            <form
              onSubmit={resetForm.handleSubmit(resetPassword)}
              className="mt-2 space-y-5"
              noValidate
            >
              <p className="text-sm text-stone-600 dark:text-stone-400">
                If <strong className="break-words text-stone-900 dark:text-white">{email}</strong>{' '}
                has an account, a 6-digit code is on its way. It works for {minutes} minutes. Look
                in spam too.
              </p>
              <div>
                <label className="label" htmlFor="code">
                  Code from the email
                </label>
                <input
                  id="code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={9}
                  className="input text-center text-lg font-semibold tabular-nums tracking-[0.3em]"
                  aria-invalid={!!resetForm.formState.errors.code}
                  aria-describedby="code-error"
                  {...resetForm.register('code')}
                />
                <p
                  id="code-error"
                  className="mt-1.5 text-sm font-medium text-rose-700 empty:hidden dark:text-rose-400"
                >
                  {resetForm.formState.errors.code?.message}
                </p>
              </div>
              <PasswordField
                id="password"
                label="New password"
                autoComplete="new-password"
                hint="At least 8 characters, with a letter and a number."
                error={resetForm.formState.errors.password?.message}
                {...resetForm.register('password')}
              />
              <PasswordField
                id="confirm"
                label="New password again"
                autoComplete="new-password"
                error={resetForm.formState.errors.confirm?.message}
                {...resetForm.register('confirm')}
              />
              <button
                type="submit"
                className="btn-primary w-full"
                disabled={resetForm.formState.isSubmitting}
              >
                {resetForm.formState.isSubmitting ? 'Saving…' : 'Set new password'}
              </button>
              <div className="flex flex-wrap justify-between gap-x-4 text-sm">
                <button
                  type="button"
                  className="py-1 font-semibold text-brand-700 hover:underline disabled:font-normal disabled:text-stone-600 disabled:no-underline dark:text-brand-300 dark:disabled:text-stone-400"
                  disabled={wait > 0}
                  onClick={() => void requestCode(email)}
                >
                  {wait > 0 ? `Send another code in ${wait}s` : 'Send another code'}
                </button>
                <button
                  type="button"
                  className="py-1 font-semibold text-brand-700 hover:underline dark:text-brand-300"
                  onClick={() => {
                    setError(null);
                    setStep('email');
                  }}
                >
                  Use a different email
                </button>
              </div>
            </form>
          )}

          {step === 'office' && (
            <p className="mt-2 text-sm leading-relaxed text-stone-700 dark:text-stone-300">
              This school does not send password emails yet. Contact the school office, and an
              administrator will set a new password for you.
            </p>
          )}

          {step === 'done' && (
            <>
              <p className="mt-2 text-sm text-stone-700 dark:text-stone-300">
                For your safety, you were signed out on every device.
              </p>
              <Link to="/login" className="btn-primary mt-5 w-full">
                Sign in with the new password
              </Link>
            </>
          )}
        </div>
        {step !== 'done' && (
          <Link to="/login" className="btn-ghost mt-3 px-2.5">
            <Icon name="arrow-left" size={16} /> Back to sign in
          </Link>
        )}
      </div>
    </main>
  );
}

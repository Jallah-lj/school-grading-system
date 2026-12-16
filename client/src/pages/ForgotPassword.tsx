import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';

import { Icon } from '../components/Icon';
import { Spinner } from '../components/ui';
import { api, apiError } from '../lib/api';

const schema = z.object({ email: z.string().email('Enter a valid email address') });
type FormValues = z.infer<typeof schema>;

export default function ForgotPassword() {
  const navigate = useNavigate();
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [code, setCode] = useState<string | null>(null);
  const [expiresIn, setExpiresIn] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [resendDisabled, setResendDisabled] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormValues) => {
    setError(null);
    try {
      const { data } = await api.post('/auth/forgot-password', {
        email: values.email.toLowerCase().trim(),
      });
      if (data.code) {
        setCode(data.code);
        setExpiresIn(data.expiresInSeconds ?? 600);
        setStep('code');
      } else {
        // Email not found — same message as before, no code shown.
        setError(data.message ?? 'If an account exists, a verification code has been generated.');
      }
    } catch (err) {
      setError(apiError(err));
    }
  };

  const handleResend = async () => {
    if (resendDisabled) return;
    setError(null);
    try {
      const { data } = await api.post('/auth/forgot-password', {
        email:
          (document.querySelector('input[type="email"]') as HTMLInputElement)?.value
            ?.toLowerCase()
            .trim() ?? '',
      });
      if (data.code) {
        setCode(data.code);
        setExpiresIn(data.expiresInSeconds ?? 600);
        setResendDisabled(true);
        window.setTimeout(() => setResendDisabled(false), 10_000);
      }
    } catch (err) {
      setError(apiError(err));
    }
  };

  return (
    <div className="flex min-h-dvh dark:bg-stone-950">
      <div className="flex flex-1 flex-col items-center justify-center p-6">
        <div className="w-full max-w-md">
          <div className="card p-5 sm:p-8">
            <a
              href="/"
              className="inline-flex items-center gap-2 text-sm font-semibold text-brand-600 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300"
            >
              <Icon name="arrow-left" size={16} />
              Back to sign in
            </a>

            <h2 className="mt-6 text-[26px] font-semibold font-display tracking-tight text-stone-900 dark:text-white">
              Reset your password
            </h2>

            {step === 'form' && (
              <>
                <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
                  Enter your email and we'll generate a verification code you can use to set a new
                  password.
                </p>

                {error && (
                  <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300">
                    <Icon name="x-circle" size={16} className="mt-0.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-5" noValidate>
                  <div>
                    <label className="label" htmlFor="email">
                      Email address
                    </label>
                    <div className="relative">
                      <Icon
                        name="mail"
                        size={16}
                        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-500 dark:text-stone-500"
                      />
                      <input
                        id="email"
                        type="email"
                        className="input pl-10"
                        placeholder="you@school.rw"
                        autoComplete="email"
                        {...register('email')}
                      />
                    </div>
                    {errors.email && (
                      <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        <Icon name="x-circle" size={13} />
                        {errors.email.message}
                      </p>
                    )}
                  </div>
                  <button
                    type="submit"
                    className="btn-primary w-full py-2.5 text-sm font-semibold"
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? (
                      <>
                        <Spinner className="h-4 w-4 animate-spin text-white" />
                        Sending…
                      </>
                    ) : (
                      'Generate verification code'
                    )}
                  </button>
                </form>
              </>
            )}

            {step === 'code' && code && (
              <div className="mt-6 space-y-5">
                <div className="rounded-lg border border-brand-200 bg-brand-50 px-4 py-4 text-sm text-brand-700 dark:border-brand-800/60 dark:bg-brand-950/30 dark:text-brand-300">
                  <div className="flex items-start gap-2.5">
                    <Icon name="key" size={16} className="mt-0.5 shrink-0" />
                    <div>
                      <p className="font-semibold">Your verification code</p>
                      <p className="mt-1">
                        Enter this code on the next page along with your new password. The code
                        expires in <span className="font-mono font-bold">{expiresIn}</span> seconds.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-stone-200 p-5 text-center dark:border-stone-700 dark:bg-stone-800/50">
                  <p className="text-xs font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    Verification Code
                  </p>
                  <p className="mt-2 text-3xl font-mono font-bold tracking-[0.15em] text-stone-800 dark:text-stone-100 select-all">
                    {code.split('').join(' ')}
                  </p>
                  <p className="mt-1 text-xs text-stone-500 dark:text-stone-500">
                    {expiresIn > 0 ? `Expires in ${expiresIn}s` : 'Expired'}
                  </p>
                </div>

                <button
                  type="button"
                  className="btn-primary w-full py-2.5 text-sm font-semibold"
                  onClick={() =>
                    navigate('/reset-password-code', {
                      state: {
                        email: (document.querySelector('input[type="email"]') as HTMLInputElement)
                          ?.value,
                      },
                    })
                  }
                >
                  Continue to reset password
                </button>

                <button
                  type="button"
                  className="w-full py-2 text-center text-sm text-stone-500 hover:text-stone-700 dark:text-stone-400 dark:hover:text-stone-200"
                  disabled={resendDisabled}
                  onClick={handleResend}
                >
                  {resendDisabled ? 'Code regenerated' : 'Generate new code'}
                </button>
              </div>
            )}
          </div>
          <p className="mt-6 text-center text-xs text-stone-500 dark:text-stone-500">
            © {new Date().getFullYear()} School Grading System. All rights reserved.
          </p>
        </div>
      </div>
    </div>
  );
}

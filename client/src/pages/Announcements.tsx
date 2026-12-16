import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { EmailDelivery, useEmailStatus } from '../components/EmailDelivery';
import { Icon } from '../components/Icon';
import { Spinner, PageHeader } from '../components/ui';
import { api, apiError } from '../lib/api';
import { useAuth } from '../lib/auth';

const schema = z.object({
  title: z.string().min(1, 'Title is required').max(200),
  message: z.string().min(1, 'Message is required').max(2000),
  audience: z
    .enum(['ALL', 'STUDENTS', 'PARENTS', 'TEACHERS', 'STUDENTS_AND_PARENTS'])
    .default('ALL'),
  link: z
    .string()
    .url('Enter a full address, starting with https://')
    .regex(/^https?:\/\//i, 'Enter a full address, starting with https://')
    .optional()
    .or(z.literal('')),
  includeEmail: z.boolean().optional().default(true),
});

type FormValues = z.infer<typeof schema>;

export default function Announcements() {
  const { hasRole } = useAuth();
  const [result, setResult] = useState<{ notifiedInApp: number; emailing: number } | null>(null);
  const email = useEmailStatus();
  const emailReady = email.data?.ready ?? false;
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { audience: 'ALL', includeEmail: true },
  });

  if (!hasRole('ADMIN')) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-bold text-stone-900 dark:text-white">Access denied</h2>
          <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">
            Only administrators can send announcements.
          </p>
        </div>
      </div>
    );
  }

  const onSubmit = async (values: FormValues) => {
    setError(null);
    setResult(null);
    try {
      const { data } = await api.post('/announcements/broadcast', {
        title: values.title,
        message: values.message,
        audience: values.audience,
        link: values.link || undefined,
        includeEmail: emailReady && values.includeEmail,
      });
      setResult({ notifiedInApp: data.notifiedInApp, emailing: data.emailing });
      reset();
      if (data.emailing > 0) email.watch();
    } catch (err) {
      setError(apiError(err));
    }
  };

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Announcements"
        subtitle="Send a message to students, parents, teachers or everyone."
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="card p-4 sm:p-6">
          {result && (
            <div
              role="status"
              className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-4 text-sm text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300"
            >
              <div className="flex items-start gap-2.5">
                <Icon name="check-circle" size={16} className="mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold">Announcement sent</p>
                  <p className="mt-1">
                    {result.notifiedInApp} {result.notifiedInApp === 1 ? 'person' : 'people'}{' '}
                    notified in the app.
                    {result.emailing > 0 &&
                      ` Emailing ${result.emailing} of them now. The outcome will show under Email delivery.`}
                  </p>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300">
              <Icon name="x-circle" size={16} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
            <div>
              <label className="label" htmlFor="title">
                Title
              </label>
              <input
                id="title"
                type="text"
                className="input"
                placeholder="Term 2 grades released"
                {...register('title')}
              />
              {errors.title && (
                <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                  <Icon name="x-circle" size={13} />
                  {errors.title.message}
                </p>
              )}
            </div>

            <div>
              <label className="label" htmlFor="message">
                Message
              </label>
              <textarea
                id="message"
                rows={4}
                className="input min-h-[120px] resize-y"
                placeholder="Your announcement details..."
                {...register('message')}
              />
              {errors.message && (
                <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                  <Icon name="x-circle" size={13} />
                  {errors.message.message}
                </p>
              )}
            </div>

            <div>
              <label className="label" htmlFor="audience">
                Audience
              </label>
              <select id="audience" className="input" {...register('audience')}>
                <option value="ALL">All users</option>
                <option value="STUDENTS">Students only</option>
                <option value="PARENTS">Parents only</option>
                <option value="TEACHERS">Teachers only</option>
                <option value="STUDENTS_AND_PARENTS">Students & Parents</option>
              </select>
            </div>

            <div>
              <label className="label" htmlFor="link">
                Link to open (optional)
              </label>
              <input
                id="link"
                type="url"
                className="input"
                placeholder="https://..."
                {...register('link')}
              />
              {errors.link && (
                <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                  <Icon name="x-circle" size={13} />
                  {errors.link.message}
                </p>
              )}
            </div>

            <div>
              <label className="flex min-h-11 items-center gap-2.5 text-stone-800 dark:text-stone-200">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-brand-700"
                  disabled={!emailReady}
                  {...register('includeEmail')}
                />
                <span className={emailReady ? '' : 'text-stone-500 dark:text-stone-400'}>
                  Also send by email
                </span>
              </label>
              {email.data && !emailReady && (
                <p className="text-sm text-stone-600 dark:text-stone-400">
                  Email isn&apos;t set up yet, so people will only see this in the app.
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
                  <Spinner className="h-4 w-4 animate-spin text-white" /> Sending…
                </>
              ) : (
                'Send announcement'
              )}
            </button>
          </form>
        </div>
        <EmailDelivery email={email} />
      </div>
    </div>
  );
}

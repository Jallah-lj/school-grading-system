import { useCallback, useEffect, useRef, useState } from 'react';

import { api, apiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useQuery } from '../lib/useQuery';
import { timeAgo } from '../lib/utils';

import { useToast } from './toast';

interface EmailStatus {
  ready: boolean;
  from: string | null;
  problem: string | null;
  recent: {
    id: string;
    createdAt: string;
    purpose: string;
    total: number;
    sent: number;
    error?: string;
  }[];
}

/** Email setup and recent sends. `watch` keeps checking until a new result arrives. */
export function useEmailStatus() {
  const { data, error, refetch } = useQuery(
    () => api.get<EmailStatus>('/admin/email').then((r) => r.data),
    [],
  );
  const [watching, setWatching] = useState(false);
  const lastSeen = useRef<string | undefined>(undefined);
  const newest = data?.recent[0]?.id;

  useEffect(() => {
    if (!watching) return;
    if (newest !== lastSeen.current) {
      setWatching(false);
      return;
    }
    const timer = setInterval(() => void refetch(), 3000);
    const giveUp = setTimeout(() => setWatching(false), 120_000);
    return () => {
      clearInterval(timer);
      clearTimeout(giveUp);
    };
  }, [watching, newest, refetch]);

  const watch = useCallback(() => {
    lastSeen.current = newest;
    setWatching(true);
  }, [newest]);

  return { data, error, watching, watch };
}

export function EmailDelivery({ email }: { email: ReturnType<typeof useEmailStatus> }) {
  const { user } = useAuth();
  const toast = useToast();
  const [to, setTo] = useState(user?.email ?? '');
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const { data, error, watching } = email;

  const test = async () => {
    setTesting(true);
    setTestError(null);
    try {
      const { data: result } = await api.post<{ sent: boolean; error: string | null }>(
        '/admin/email/test',
        { to },
      );
      if (result.sent) toast('success', `Test email sent to ${to}. Check the spam folder too.`);
      else setTestError(result.error ?? 'The email was not sent.');
    } catch (err) {
      setTestError(apiError(err));
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="card p-4 sm:p-5" aria-labelledby="email-delivery">
      <h2 id="email-delivery" className="card-title">
        Email delivery
      </h2>
      {!data ? (
        <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
          {error ? `We couldn't check the email setup. ${error}` : 'Checking the setup…'}
        </p>
      ) : !data.ready ? (
        <p className="mt-2 text-sm text-amber-900 dark:text-amber-300">
          <strong>Not working yet.</strong> {data.problem}
        </p>
      ) : (
        <>
          <p className="mt-1 break-words text-sm text-stone-600 dark:text-stone-400">
            Sent from {data.from}
          </p>
          <form
            className="mt-4"
            onSubmit={(e) => {
              e.preventDefault();
              void test();
            }}
          >
            <label className="label" htmlFor="test-to">
              Send a test to
            </label>
            <input
              id="test-to"
              type="email"
              required
              className="input"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
            <button type="submit" className="btn-secondary mt-2.5" disabled={testing}>
              {testing ? 'Sending…' : 'Send test email'}
            </button>
            {testError && (
              <p
                role="alert"
                className="mt-2.5 break-words text-sm text-rose-700 dark:text-rose-300"
              >
                {testError}
              </p>
            )}
          </form>
        </>
      )}

      {watching && (
        <p role="status" className="mt-4 text-sm text-stone-700 dark:text-stone-300">
          Sending emails…
        </p>
      )}
      {data && data.recent.length > 0 && (
        <>
          <h3 className="mt-5 text-sm font-semibold text-stone-900 dark:text-white">
            Recent messages
          </h3>
          <ul className="divide-y divide-stone-200 dark:divide-stone-700">
            {data.recent.map((r) => (
              <li key={r.id} className="py-2.5 text-sm">
                <div className="break-words font-medium text-stone-900 dark:text-white">
                  {r.purpose}
                </div>
                <div className="text-stone-600 dark:text-stone-400">
                  {r.sent} of {r.total} sent, {timeAgo(r.createdAt)}
                </div>
                {r.error && (
                  <div className="break-words text-rose-700 dark:text-rose-300">{r.error}</div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

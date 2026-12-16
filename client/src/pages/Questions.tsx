import { useState } from 'react';
import { Link } from 'react-router-dom';

import { useToast } from '../components/toast';
import { EmptyState, PageHeader, TableSkeleton } from '../components/ui';
import { api, apiError } from '../lib/api';
import { useQuery } from '../lib/useQuery';
import { cx, fmtDate, timeAgo } from '../lib/utils';

interface StaffQuestion {
  id: string;
  student: string;
  studentId: string;
  subject: string;
  subjectId: string;
  className: string;
  classId: string;
  term: string;
  semesterId: string;
  message: string;
  askedByName: string;
  askedAt: string;
  reply: string | null;
  repliedByName: string | null;
  repliedAt: string | null;
}

type Status = 'open' | 'answered';

function QuestionCard({ q, onAnswered }: { q: StaffQuestion; onAnswered: () => void }) {
  const toast = useToast();
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);

  const send = async () => {
    setSending(true);
    try {
      await api.post(`/mark-questions/${q.id}/reply`, { reply });
      toast('success', `Reply sent to ${q.askedByName}`);
      onAnswered();
    } catch (err) {
      toast('error', apiError(err));
      setSending(false);
    }
  };

  return (
    <li className="card p-4 sm:p-5">
      <h2 className="card-title">
        {q.student}, {q.subject}
      </h2>
      <p className="text-sm text-stone-600 dark:text-stone-400">
        {q.className} · {q.term} ·{' '}
        <Link
          to={`/grade-entry?classId=${q.classId}&subjectId=${q.subjectId}&semesterId=${q.semesterId}`}
          className="font-semibold text-brand-700 hover:underline dark:text-brand-300"
        >
          Open marks sheet
        </Link>
      </p>
      <p className="mt-3 whitespace-pre-line break-words text-stone-900 dark:text-white">
        {q.message}
      </p>
      <p className="mt-1 text-sm text-stone-600 dark:text-stone-400" title={fmtDate(q.askedAt)}>
        {q.askedByName}, {timeAgo(q.askedAt)}
      </p>

      {q.reply ? (
        <div className="mt-4 rounded-md bg-brand-50 px-3 py-2.5 dark:bg-brand-900/40">
          <p className="text-sm text-stone-700 dark:text-stone-300">
            {q.repliedByName} replied, {fmtDate(q.repliedAt)}
          </p>
          <p className="whitespace-pre-line break-words text-stone-900 dark:text-white">
            {q.reply}
          </p>
        </div>
      ) : (
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label className="label" htmlFor={`reply-${q.id}`}>
            Your reply
          </label>
          <textarea
            id={`reply-${q.id}`}
            className="input min-h-20"
            maxLength={600}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
          />
          <button
            type="submit"
            className="btn-primary mt-3"
            disabled={sending || reply.trim().length < 5}
          >
            {sending ? 'Sending…' : 'Send reply'}
          </button>
        </form>
      )}
    </li>
  );
}

/** Staff inbox for questions students and parents ask about published marks. */
export default function Questions() {
  const [status, setStatus] = useState<Status>('open');
  const { data, loading, error, refetch } = useQuery(
    () =>
      api
        .get<{ openCount: number; data: StaffQuestion[] }>(`/mark-questions?status=${status}`)
        .then((r) => r.data),
    [status],
  );
  const answered = () => {
    void refetch();
    window.dispatchEvent(new Event('questions-changed')); // updates the menu badge
  };

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Questions about marks"
        subtitle="Students and parents can ask about a published result. Each question gets one reply."
      />
      <div className="mb-5 inline-flex gap-1 rounded-lg border border-stone-200 bg-white p-1 dark:border-stone-800 dark:bg-stone-900">
        {(
          [
            ['open', 'Waiting'],
            ['answered', 'Answered'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            aria-pressed={status === value}
            onClick={() => setStatus(value)}
            className={cx(
              'min-h-10 rounded-md px-4 text-sm font-medium transition-colors pointer-coarse:min-h-11',
              status === value
                ? 'bg-brand-700 text-white dark:bg-brand-600'
                : 'text-stone-700 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800',
            )}
          >
            {label}
            {value === 'open' && data && data.openCount > 0 ? ` (${data.openCount})` : ''}
          </button>
        ))}
      </div>

      {loading && !data ? (
        <div className="card">
          <TableSkeleton rows={3} cols={1} />
        </div>
      ) : error || !data ? (
        <div className="card">
          <EmptyState
            title="We couldn't load the questions"
            hint={error ?? undefined}
            icon="warning"
            action={
              <button className="btn-secondary" onClick={() => void refetch()}>
                Try again
              </button>
            }
          />
        </div>
      ) : data.data.length === 0 ? (
        <div className="card">
          <EmptyState
            title={status === 'open' ? 'No questions waiting' : 'No answered questions yet'}
            hint={
              status === 'open'
                ? 'You get a notification when a student or parent asks about a mark.'
                : undefined
            }
            icon="inbox"
          />
        </div>
      ) : (
        <ul className="space-y-4">
          {data.data.map((q) => (
            <QuestionCard key={q.id} q={q} onAnswered={answered} />
          ))}
        </ul>
      )}
    </div>
  );
}

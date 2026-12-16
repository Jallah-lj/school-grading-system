import { useState } from 'react';

import { api, apiError } from '../lib/api';
import { isAbsence, markText, type MarkValue } from '../lib/marks';
import { useQuery } from '../lib/useQuery';
import { cx, fmtDate } from '../lib/utils';

import { useToast } from './toast';

interface Part {
  id: string;
  name: string;
  weight: number;
  maxScore: number;
  mark: MarkValue;
  points: number | null;
  outOf: number | null;
}

interface Question {
  id: string;
  message: string;
  askedByName: string;
  askedAt: string;
  reply: string | null;
  repliedByName: string | null;
  repliedAt: string | null;
}

interface Breakdown {
  percentage: number;
  components: Part[];
  addsUp: boolean;
  classAverage: number | null;
  previous: { term: string; percentage: number } | null;
  questions: Question[];
  canAsk: boolean;
}

/** "66.82" → "66.8", "40" → "40" */
const short = (n: number) => String(Math.round(n * 10) / 10);

function PartRow({ part }: { part: Part }) {
  const excused = part.mark === 'EXCUSED';
  return (
    <li className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 py-2.5 sm:grid-cols-[minmax(0,11rem)_1fr_6.5rem] sm:items-center">
      <div className="min-w-0">
        <div className="font-medium text-stone-900 dark:text-white">{part.name}</div>
        <div
          className={cx(
            'text-sm',
            isAbsence(part.mark)
              ? 'font-medium text-amber-900 dark:text-amber-300'
              : 'text-stone-600 dark:text-stone-400',
          )}
        >
          {part.mark === null
            ? 'No mark entered'
            : isAbsence(part.mark)
              ? markText(part.mark)
              : `Scored ${short(part.mark as number)} of ${short(part.maxScore)}`}
        </div>
      </div>
      {part.points !== null && part.outOf !== null ? (
        <>
          <div className="text-right text-sm tabular-nums sm:order-last">
            <strong className="text-base text-stone-900 dark:text-white">
              {short(part.points)}
            </strong>{' '}
            <span className="text-stone-600 dark:text-stone-400">of {short(part.outOf)}</span>
          </div>
          <div
            aria-hidden="true"
            className="col-span-2 h-2 rounded-sm bg-stone-200 sm:col-span-1 dark:bg-stone-700"
          >
            <div
              className="h-full rounded-sm bg-brand-600 dark:bg-brand-400"
              style={{ width: `${part.outOf > 0 ? (part.points / part.outOf) * 100 : 0}%` }}
            />
          </div>
        </>
      ) : (
        <div className="text-right text-sm text-stone-600 sm:col-span-2 dark:text-stone-400">
          {excused ? 'Not counted' : `Worth ${short(part.weight)}%`}
        </div>
      )}
    </li>
  );
}

function QuestionThread({ q }: { q: Question }) {
  return (
    <li className="space-y-2 py-3">
      <div>
        <p className="text-sm text-stone-600 dark:text-stone-400">
          {q.askedByName}, {fmtDate(q.askedAt)}
        </p>
        <p className="whitespace-pre-line break-words text-stone-900 dark:text-white">
          {q.message}
        </p>
      </div>
      {q.reply ? (
        <div className="rounded-md bg-brand-50 px-3 py-2.5 dark:bg-brand-900/40">
          <p className="text-sm text-stone-700 dark:text-stone-300">
            {q.repliedByName} replied, {fmtDate(q.repliedAt)}
          </p>
          <p className="whitespace-pre-line break-words text-stone-900 dark:text-white">
            {q.reply}
          </p>
        </div>
      ) : (
        <p className="text-sm font-medium text-amber-900 dark:text-amber-300">
          Waiting for the teacher to reply
        </p>
      )}
    </li>
  );
}

/** How one result was reached, with room to ask the teacher about it. */
export function MarkBreakdown({
  studentId,
  subjectId,
  semesterId,
}: {
  studentId: string;
  subjectId: string;
  semesterId: string;
}) {
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const { data, error, refetch } = useQuery(
    () =>
      api
        .get<Breakdown>(
          `/students/${studentId}/results/${subjectId}/breakdown?semesterId=${semesterId}`,
        )
        .then((r) => r.data),
    [studentId, subjectId, semesterId],
  );

  if (error) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm text-stone-700 dark:text-stone-300">
        We couldn&apos;t load the details. {error}
        <button className="btn-secondary" onClick={() => void refetch()}>
          Try again
        </button>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="space-y-2" role="status" aria-label="Loading the details">
        <div className="skeleton h-10" />
        <div className="skeleton h-10" />
        <div className="skeleton h-10" />
      </div>
    );
  }

  // Worked out from the rounded figures, so it matches the numbers on screen.
  const change = data.previous
    ? Number(short(data.percentage)) - Number(short(data.previous.percentage))
    : 0;
  const send = async () => {
    setSending(true);
    try {
      await api.post('/mark-questions', { studentId, subjectId, semesterId, message });
      setAsking(false);
      setMessage('');
      toast('success', 'Question sent. You will get a notification when it is answered.');
      await refetch();
    } catch (err) {
      toast('error', apiError(err));
    } finally {
      setSending(false);
    }
  };
  const fieldId = `question-${subjectId}`;

  return (
    <div className="max-w-3xl">
      <ul className="divide-y divide-stone-200 dark:divide-stone-700">
        {data.components.map((c) => (
          <PartRow key={c.id} part={c} />
        ))}
      </ul>
      {data.addsUp ? (
        <div className="flex items-baseline justify-between border-t-2 border-brand-900 py-2.5 dark:border-brand-400">
          <span className="font-semibold text-stone-900 dark:text-white">Total</span>
          <span className="text-sm tabular-nums">
            <strong className="text-base text-stone-900 dark:text-white">
              {short(data.percentage)}
            </strong>{' '}
            <span className="text-stone-600 dark:text-stone-400">of 100</span>
          </span>
        </div>
      ) : (
        <p className="border-t border-stone-200 py-2.5 text-sm text-stone-700 dark:border-stone-700 dark:text-stone-300">
          The weights for this subject changed after these results were approved, so the points for
          each part are not shown. The result stays {short(data.percentage)}%.
        </p>
      )}

      {(data.previous || data.classAverage !== null) && (
        <dl className="flex flex-wrap gap-x-8 gap-y-1 text-sm text-stone-700 dark:text-stone-300">
          {data.previous && (
            <div className="flex gap-1.5">
              <dt>{data.previous.term}:</dt>
              <dd className="tabular-nums">
                {short(data.previous.percentage)}%
                {Math.abs(change) >= 0.05 && (
                  <strong className="font-semibold">
                    {' '}
                    ({change > 0 ? 'up' : 'down'} {short(Math.abs(change))} since then)
                  </strong>
                )}
              </dd>
            </div>
          )}
          {data.classAverage !== null && (
            <div className="flex gap-1.5">
              <dt>Class average:</dt>
              <dd className="tabular-nums">{short(data.classAverage)}%</dd>
            </div>
          )}
        </dl>
      )}

      {data.questions.length > 0 && (
        <ul className="mt-4 divide-y divide-stone-200 border-t border-stone-200 dark:divide-stone-700 dark:border-stone-700">
          {data.questions.map((q) => (
            <QuestionThread key={q.id} q={q} />
          ))}
        </ul>
      )}

      {data.canAsk &&
        (asking ? (
          <form
            className="mt-4"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <label className="label" htmlFor={fieldId}>
              Your question
            </label>
            <textarea
              id={fieldId}
              className="input min-h-24"
              autoFocus
              maxLength={600}
              value={message}
              placeholder="Example: the CAT shows 58, but my paper says 68"
              onChange={(e) => setMessage(e.target.value)}
              aria-describedby={`${fieldId}-note`}
            />
            <p id={`${fieldId}-note`} className="mt-1.5 text-sm text-stone-600 dark:text-stone-400">
              The subject teacher and the school administrators can read this. The student and their
              parent can too.
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="submit"
                className="btn-primary"
                disabled={sending || message.trim().length < 5}
              >
                {sending ? 'Sending…' : 'Send question'}
              </button>
              <button type="button" className="btn-secondary" onClick={() => setAsking(false)}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button className="btn-secondary mt-4" onClick={() => setAsking(true)}>
            Ask about this mark
          </button>
        ))}
    </div>
  );
}

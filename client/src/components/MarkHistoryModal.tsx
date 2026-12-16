import { api } from '../lib/api';
import { markText, type MarkValue } from '../lib/marks';
import { useQuery } from '../lib/useQuery';
import { fmtDateTime } from '../lib/utils';

import { EmptyState, Modal, TableSkeleton } from './ui';

interface Change {
  id: string;
  student: string;
  component: string;
  from: MarkValue;
  to: MarkValue;
  reason: string;
  changedBy: string;
  changedAt: string;
}

function ChangeList({ scope }: { scope: string }) {
  const { data, loading, error } = useQuery(
    () => api.get<{ data: Change[] }>(`/grades/history?${scope}`).then((r) => r.data),
    [scope],
  );
  if (loading) return <TableSkeleton rows={4} cols={1} />;
  if (error || !data)
    return (
      <EmptyState title="We couldn't load the history" hint={error ?? undefined} icon="warning" />
    );
  if (data.data.length === 0)
    return (
      <EmptyState
        title="No changes yet"
        hint="Once marks have been submitted, every later change is listed here with the reason."
        icon="clock"
      />
    );
  return (
    <ul className="-my-3 divide-y divide-stone-200 dark:divide-stone-800">
      {data.data.map((c) => (
        <li key={c.id} className="py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <span className="font-semibold text-stone-900 dark:text-white">
              {c.student}, {c.component}
            </span>
            <span className="text-sm tabular-nums">
              <span className="text-stone-600 dark:text-stone-400">{markText(c.from)}</span>
              {' to '}
              <strong>{markText(c.to)}</strong>
            </span>
          </div>
          <p className="mt-0.5 break-words text-sm text-stone-800 dark:text-stone-200">
            {c.reason}
          </p>
          <p className="mt-0.5 text-sm text-stone-600 dark:text-stone-400">
            {c.changedBy}, {fmtDateTime(c.changedAt)}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** Who changed which mark, from what, to what, and why. */
export function MarkHistoryModal({
  open,
  onClose,
  scope,
}: {
  open: boolean;
  onClose: () => void;
  scope: string;
}) {
  return (
    <Modal open={open} onClose={onClose} title="Changes to marks" wide>
      <ChangeList scope={scope} />
    </Modal>
  );
}

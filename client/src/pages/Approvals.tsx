import { useState } from 'react';
import { Link } from 'react-router-dom';

import { ConfirmDialog } from '../components/ConfirmDialog';
import { Icon } from '../components/Icon';
import { useToast } from '../components/toast';
import { Badge, EmptyState, Modal, PageHeader, TableSkeleton } from '../components/ui';
import { api, apiError } from '../lib/api';
import { useQuery } from '../lib/useQuery';
import { fmtDate, timeAgo } from '../lib/utils';

import type { PendingApproval } from '../lib/types';

export default function Approvals() {
  const toast = useToast();
  const { data, loading, error, refetch } = useQuery(
    () =>
      api.get<{ data: PendingApproval[] }>('/grades/pending-approvals').then((r) => r.data.data),
    [],
  );
  const [approving, setApproving] = useState<PendingApproval | null>(null);
  const [returning, setReturning] = useState<PendingApproval | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const rows = data ?? [];
  const totalMarks = rows.reduce((a, r) => a + r.marks, 0);

  const approve = async () => {
    if (!approving) return;
    setBusy(true);
    try {
      const { classId, subjectId, semesterId } = approving;
      const { data: res } = await api.post('/grades/approve', { classId, subjectId, semesterId });
      toast('success', `Approved. Computed results for ${res.resultsComputed} students`);
      setApproving(null);
      void refetch();
    } catch (err) {
      toast('error', apiError(err));
    } finally {
      setBusy(false);
    }
  };

  const sendBack = async () => {
    if (!returning) return;
    setBusy(true);
    try {
      const { classId, subjectId, semesterId } = returning;
      await api.post('/grades/unlock', {
        classId,
        subjectId,
        semesterId,
        to: 'DRAFT',
        note: note.trim() || undefined,
      });
      toast('success', 'Returned to the teacher for correction');
      setReturning(null);
      setNote('');
      void refetch();
    } catch (err) {
      toast('error', apiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Approvals"
        subtitle="Check each sheet, then approve it. Grades, GPA and positions are worked out for you."
        actions={
          rows.length > 0 ? (
            <Badge className="bg-gold-100 text-gold-900 dark:bg-gold-950 dark:text-gold-200">
              {rows.length} sheet{rows.length === 1 ? '' : 's'} · {totalMarks} marks waiting
            </Badge>
          ) : undefined
        }
      />

      <div className="card overflow-hidden">
        {loading ? (
          <TableSkeleton rows={4} cols={7} />
        ) : error ? (
          <EmptyState title="Failed to load" hint={error} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon="check-circle"
            title="Nothing awaiting approval"
            hint="Marks sheets appear here when teachers submit them. You'll get a notification too."
          />
        ) : (
          <ul className="divide-y divide-stone-200 dark:divide-stone-800">
            {rows.map((r) => (
              <li
                key={`${r.classId}-${r.subjectId}-${r.semesterId}`}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-5"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-stone-900 dark:text-white">
                    {r.subjectName}, {r.className} {r.stream}
                  </div>
                  <div className="mt-0.5 text-sm text-stone-600 dark:text-stone-400">
                    {r.semesterName} · {r.marks} marks for {r.students} students
                  </div>
                  <div className="text-sm text-stone-600 dark:text-stone-400">
                    {r.teachers.length > 0 && `${r.teachers.join(', ')} · `}
                    <span title={fmtDate(r.submittedAt)}>submitted {timeAgo(r.submittedAt)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    to={`/grade-entry?classId=${r.classId}&subjectId=${r.subjectId}&semesterId=${r.semesterId}`}
                    className="btn-ghost"
                  >
                    Check marks
                  </Link>
                  <button
                    className="btn-secondary"
                    onClick={() => {
                      setReturning(r);
                      setNote('');
                    }}
                  >
                    Return
                  </button>
                  <button className="btn-primary" onClick={() => setApproving(r)}>
                    Approve
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={!!approving}
        busy={busy}
        title="Approve marks"
        message={`Approve ${approving?.marks} marks for ${approving?.className} ${approving?.stream}, ${approving?.subjectName} (${approving?.semesterName})? Totals, letter grades, grade points, GPA and class positions will be computed automatically.`}
        confirmText="Approve & Compute"
        onConfirm={() => void approve()}
        onCancel={() => setApproving(null)}
      />

      <Modal open={!!returning} onClose={() => setReturning(null)} title="Return for correction">
        <p className="mb-4 text-sm text-stone-600 dark:text-stone-300">
          Send{' '}
          <strong>
            {returning?.className} {returning?.stream}, {returning?.subjectName}
          </strong>{' '}
          back to
          {returning?.teachers.length ? ` ${returning.teachers.join(', ')}` : ' the teacher'} as a
          draft. They will be notified and can edit and resubmit.
        </p>
        <label className="label" htmlFor="approvals-f1">
          Note to the teacher (optional)
        </label>
        <textarea
          id="approvals-f1"
          className="input min-h-24 resize-y"
          placeholder="e.g. Two students are missing the CAT mark. Please complete and resubmit."
          value={note}
          maxLength={500}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => setReturning(null)}>
            Cancel
          </button>
          <button className="btn-danger" onClick={() => void sendBack()} disabled={busy}>
            {busy ? (
              'Returning…'
            ) : (
              <>
                <Icon name="corner-up-left" size={14} /> Return to teacher
              </>
            )}
          </button>
        </div>
      </Modal>
    </div>
  );
}

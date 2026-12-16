import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { AbsencePicker } from '../components/AbsencePicker';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Icon } from '../components/Icon';
import { MarkHistoryModal } from '../components/MarkHistoryModal';
import { MarksImportModal } from '../components/MarksImportModal';
import { useToast } from '../components/toast';
import { EmptyState, Modal, PageHeader, Spinner, TableSkeleton } from '../components/ui';
import { api, apiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import {
  ABSENCES,
  cellText,
  isAbsence,
  markText,
  parseMark,
  toMark,
  typeIntoCell,
} from '../lib/marks';
import {
  gradeDraftKey,
  getOfflineDraft,
  removeOfflineDraft,
  saveOfflineDraft,
} from '../lib/offlineDrafts';
import { useQuery } from '../lib/useQuery';
import { cx, downloadBlob } from '../lib/utils';

import type {
  ClipboardEvent as ReactClipboardEvent,
  KeyboardEvent as ReactKeyboardEvent,
} from 'react';

import type {
  AcademicYear,
  ClassRoom,
  GradeGrid,
  GradeStatus,
  Subject,
  TeacherRow,
} from '../lib/types';

// cell value: string so the input can be temporarily empty / partial
type CellMap = Record<string, Record<string, string>>;

const STAGES: { status: GradeStatus; label: string }[] = [
  { status: 'DRAFT', label: 'Draft' },
  { status: 'SUBMITTED', label: 'Submitted' },
  { status: 'APPROVED', label: 'Approved' },
  { status: 'PUBLISHED', label: 'Published' },
];

const isOverMax = (value: string | undefined, maxScore: number) =>
  value !== undefined && value !== '' && Number(value) > maxScore;

/** Where this marks sheet is on its way to families. */
function SheetStage({ status }: { status: GradeStatus }) {
  const at = Math.max(
    0,
    STAGES.findIndex((s) => s.status === status),
  );
  return (
    <ol className="grid grid-cols-4 gap-1.5 sm:w-96" aria-label="Marks sheet status">
      {STAGES.map((s, i) => (
        <li
          key={s.status}
          aria-current={i === at ? 'step' : undefined}
          className={cx(
            'border-t-4 pt-1.5 text-xs sm:text-sm',
            i <= at
              ? 'border-brand-700 dark:border-brand-400'
              : 'border-stone-300 dark:border-stone-700',
            i === at
              ? 'font-semibold text-stone-900 dark:text-white'
              : 'text-stone-600 dark:text-stone-400',
          )}
        >
          {s.label}
        </li>
      ))}
    </ol>
  );
}

interface ActiveCell {
  studentId: string;
  componentId: string;
  el: HTMLInputElement;
}

const Key = ({ children }: { children: string }) => (
  <kbd className="rounded border border-stone-300 bg-white px-1.5 font-sans text-xs font-semibold dark:border-stone-600 dark:bg-stone-800">
    {children}
  </kbd>
);

export default function GradeEntry() {
  const toast = useToast();
  const { hasRole, user } = useAuth();
  const [params] = useSearchParams();

  const [semesterId, setSemesterId] = useState(params.get('semesterId') ?? '');
  const [classId, setClassId] = useState(params.get('classId') ?? '');
  const [subjectId, setSubjectId] = useState(params.get('subjectId') ?? '');
  const [cells, setCells] = useState<CellMap>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<null | 'submit' | 'approve' | 'publish' | 'unlock'>(null);
  const [acting, setActing] = useState(false);
  // speed-entry toolkit state
  const [importOpen, setImportOpen] = useState(false);
  const [fillComp, setFillComp] = useState<{ id: string; name: string; maxScore: number } | null>(
    null,
  );
  const [fillValue, setFillValue] = useState('');
  const [fillEmptyOnly, setFillEmptyOnly] = useState(true);
  const [saveState, setSaveState] = useState<
    'idle' | 'dirty' | 'saving' | 'saved' | 'queued' | 'error'
  >('idle');
  const cellRefs = useRef<Record<string, Record<string, HTMLInputElement | null>>>({});
  const editVersionRef = useRef(0);
  const lastFailedVersionRef = useRef<number | null>(null);
  const saveInFlightRef = useRef(false);
  /** Reason for changing marks that were submitted before. */
  const reasonRef = useRef<string | undefined>(undefined);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [activeCell, setActiveCell] = useState<ActiveCell | null>(null);

  // ── Reference data ----------------------------------------
  const { data: year } = useQuery(
    () => api.get<AcademicYear>('/academic-years/active').then((r) => r.data),
    [],
  );
  const { data: classes } = useQuery(
    () => api.get<{ data: ClassRoom[] }>('/classes').then((r) => r.data),
    [],
  );
  const { data: subjects } = useQuery(
    () => api.get<{ data: Subject[] }>('/subjects').then((r) => r.data),
    [],
  );
  const { data: myTeacher } = useQuery(
    () =>
      user?.role === 'TEACHER'
        ? api.get<TeacherRow>('/teachers/me').then((r) => r.data)
        : Promise.resolve(undefined),
    [user?.role],
  );

  useEffect(() => {
    if (year && !semesterId) {
      const current = year.semesters.find((s) => s.isCurrent) ?? year.semesters[0];
      if (current) setSemesterId(current.id);
    }
  }, [year, semesterId]);

  // For teachers, restrict dropdowns to assigned pairs
  const allowedClasses = useMemo(() => {
    if (hasRole('ADMIN') || !myTeacher) return classes?.data ?? [];
    const ids = new Set(myTeacher.assignments.map((a) => a.classRoom.id));
    return (classes?.data ?? []).filter((c) => ids.has(c.id));
  }, [classes, myTeacher, hasRole]);

  const allowedSubjects = useMemo(() => {
    if (hasRole('ADMIN') || !myTeacher) return subjects?.data ?? [];
    const ids = new Set(
      myTeacher.assignments
        .filter((a) => !classId || a.classRoom.id === classId)
        .map((a) => a.subject.id),
    );
    return (subjects?.data ?? []).filter((s) => ids.has(s.id));
  }, [subjects, myTeacher, classId, hasRole]);

  const ready = classId && subjectId && semesterId;

  // ── Grid data ----------------------------------------
  const {
    data: grid,
    loading,
    error,
    refetch,
  } = useQuery(
    () =>
      ready
        ? api
            .get<GradeGrid>(
              `/grades/grid?classId=${classId}&subjectId=${subjectId}&semesterId=${semesterId}`,
            )
            .then((r) => r.data)
        : Promise.resolve(undefined),
    [classId, subjectId, semesterId],
  );

  useEffect(() => {
    if (!grid) return;
    const next: CellMap = {};
    for (const s of grid.students) {
      next[s.id] = {};
      for (const c of grid.components) {
        const entry = grid.entries[s.id]?.[c.id];
        next[s.id][c.id] = entry ? (entry.absence ?? String(entry.score)) : '';
      }
    }
    const offline = getOfflineDraft(gradeDraftKey(classId, subjectId, semesterId));
    if (offline) {
      for (const entry of offline.payload.entries) {
        if (next[entry.studentId]) {
          for (const [componentId, score] of Object.entries(entry.scores)) {
            if (componentId in next[entry.studentId])
              next[entry.studentId][componentId] = score === null ? '' : String(score);
          }
        }
      }
      reasonRef.current = offline.payload.reason;
      setDirty(true);
      setSaveState('queued');
    } else {
      setDirty(false);
      setSaveState('idle');
    }
    setCells(next);
  }, [grid, classId, subjectId, semesterId]);

  const setCell = (studentId: string, componentId: string, value: string) => {
    if ((cells[studentId]?.[componentId] ?? '') === value) return;
    setCells((m) => ({ ...m, [studentId]: { ...m[studentId], [componentId]: value } }));
    editVersionRef.current += 1;
    setDirty(true);
  };

  // ── Speed toolkit: keyboard navigation, Excel paste, column fill ------------
  const focusCell = (row: number, col: number) => {
    if (!grid) return;
    const s = grid.students[row];
    const c = grid.components[col];
    if (!s || !c) return;
    const el = cellRefs.current[s.id]?.[c.id];
    el?.focus();
    el?.select();
  };

  const handleCellKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>, row: number, col: number) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      focusCell(row + (e.shiftKey ? -1 : 1), col);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusCell(row - 1, col);
    }
  };

  /** Paste a block of Excel cells (tabs = columns, newlines = rows) into the grid. */
  const handlePaste = (e: ReactClipboardEvent<HTMLInputElement>, row: number, col: number) => {
    if (!grid || !editable) return;
    const text = e.clipboardData.getData('text/plain');
    if (!text || !/[\t\n]/.test(text)) return; // single value: let onChange handle it
    e.preventDefault();
    const matrix = text
      .replace(/\r/g, '')
      .split('\n')
      .filter((r) => r.length > 0)
      .map((r) => r.split('\t'));
    setCells((prev) => {
      const next: CellMap = { ...prev };
      matrix.forEach((vals, dr) => {
        const s = grid.students[row + dr];
        if (!s) return;
        next[s.id] = { ...(next[s.id] ?? {}) };
        vals.forEach((rawVal, dc) => {
          const comp = grid.components[col + dc];
          if (!comp) return;
          const v = parseMark(rawVal);
          if (!v) return; // keep existing on blank/junk
          next[s.id][comp.id] = v;
        });
      });
      return next;
    });
    editVersionRef.current += 1;
    setDirty(true);
  };

  const applyFill = () => {
    if (!fillComp || !grid || fillValue === '') return;
    const value = parseMark(fillValue);
    if (!value || isOverMax(value, fillComp.maxScore)) {
      toast(
        'error',
        `Use a mark from 0 to ${fillComp.maxScore}, or Absent, Excused or Not submitted`,
      );
      return;
    }
    const targets = grid.students.filter(
      (s) => !fillEmptyOnly || (cells[s.id]?.[fillComp.id] ?? '') === '',
    );
    const count = targets.length;
    setCells((prev) => {
      const next: CellMap = { ...prev };
      for (const s of targets) next[s.id] = { ...next[s.id], [fillComp.id]: value };
      return next;
    });
    editVersionRef.current += 1;
    setDirty(true);
    toast(
      'success',
      `${fillComp.name}: ${markText(toMark(value))} for ${count} student${count === 1 ? '' : 's'}`,
    );
    setFillComp(null);
  };

  // Live weighted preview per student
  const preview = (studentId: string): string => {
    // Excused work is left out and the other weights are scaled up, as on the server.
    const counted = (grid?.components ?? []).filter((c) => cells[studentId]?.[c.id] !== 'EXCUSED');
    const totalWeight = counted.reduce((a, c) => a + c.weight, 0);
    if (totalWeight === 0) return 'Excused';
    const earned = counted.reduce((a, c) => {
      const score = Number(cells[studentId]?.[c.id] ?? '');
      return (
        a + (Number.isFinite(score) ? (c.weight * Math.min(score, c.maxScore)) / c.maxScore : 0)
      );
    }, 0);
    return ((earned / totalWeight) * 100).toFixed(1);
  };

  const progress = useMemo(() => {
    let filled = 0;
    let overMax = 0;
    for (const s of grid?.students ?? []) {
      for (const c of grid?.components ?? []) {
        const v = cells[s.id]?.[c.id] ?? '';
        if (v !== '') filled += 1;
        if (isOverMax(v, c.maxScore)) overMax += 1;
      }
    }
    const total = (grid?.students.length ?? 0) * (grid?.components.length ?? 0);
    return { filled, total, missing: total - filled, overMax };
  }, [grid, cells]);

  /** How many components a student has marks for, so a part-filled total is not read as a fail. */
  const enteredFor = (studentId: string) =>
    (grid?.components ?? []).filter((c) => (cells[studentId]?.[c.id] ?? '') !== '').length;

  const save = async (silent = false): Promise<boolean> => {
    if (!grid || saveInFlightRef.current) return false;
    const savingVersion = editVersionRef.current;
    saveInFlightRef.current = true;
    setSaving(true);
    const payload = {
      classId,
      subjectId,
      semesterId,
      entries: grid.students.map((s) => ({
        studentId: s.id,
        scores: Object.fromEntries(
          // A mark above the maximum is left out, so one typo does not block the
          // whole sheet from saving. The cell stays flagged until it is corrected.
          grid.components
            .filter((c) => !isOverMax(cells[s.id]?.[c.id], c.maxScore))
            .map((c) => {
              return [c.id, toMark(cells[s.id]?.[c.id] ?? '')];
            }),
        ),
      })),
      reason: reasonRef.current,
    };
    // A draft is stored locally before any request, so closing the app or losing
    // signal cannot discard marks typed on a phone.
    const offlineKey = gradeDraftKey(classId, subjectId, semesterId);
    if (!navigator.onLine) {
      saveOfflineDraft({ key: offlineKey, savedAt: new Date().toISOString(), payload });
      setSaveState('queued');
      setDirty(true);
      if (!silent) toast('success', 'Draft saved on this device and will sync when online');
      setSaving(false);
      saveInFlightRef.current = false;
      return true;
    }
    try {
      await api.post('/grades/entry', payload);
      // Do not mark the grid clean if the teacher changed another cell while
      // this request was in flight; the effect below will queue one more save.
      lastFailedVersionRef.current = null;
      removeOfflineDraft(offlineKey);
      if (editVersionRef.current === savingVersion) setDirty(false);
      if (!silent) toast('success', 'Marks saved as draft');
      return true;
    } catch (err) {
      // Axios has no response for a connectivity failure. Queue only those;
      // validation/permission failures remain visible rather than being retried forever.
      if (!navigator.onLine || (err as { response?: unknown }).response === undefined) {
        saveOfflineDraft({ key: offlineKey, savedAt: new Date().toISOString(), payload });
        setSaveState('queued');
        if (!silent) toast('success', 'Draft saved on this device and will sync when online');
        return true;
      }
      lastFailedVersionRef.current = savingVersion;
      toast('error', apiError(err));
      return false;
    } finally {
      saveInFlightRef.current = false;
      setSaving(false);
    }
  };

  const status = grid?.status ?? 'EMPTY';
  const editable = grid?.editable ?? false;
  const requiresReason = grid?.requiresReason ?? false;

  // Auto-save drafts ~2s after the teacher stops typing.
  useEffect(() => {
    if (
      !dirty ||
      !editable ||
      // Submitted marks are only changed on purpose, with a reason, never by auto-save.
      requiresReason ||
      !ready ||
      saving ||
      lastFailedVersionRef.current === editVersionRef.current
    )
      return;
    setSaveState('dirty');
    const t = setTimeout(() => {
      void (async () => {
        setSaveState('saving');
        const ok = await save(true);
        setSaveState(ok ? (navigator.onLine ? 'saved' : 'queued') : 'error');
      })();
    }, 1800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cells, dirty, editable, requiresReason, ready, saving]);

  // Retry the locally queued draft as soon as the browser regains a connection.
  useEffect(() => {
    const sync = () => {
      if (dirty && editable && ready && (!requiresReason || reasonRef.current))
        void save(true).then((ok) => setSaveState(ok ? 'saved' : 'queued'));
    };
    window.addEventListener('online', sync);
    return () => window.removeEventListener('online', sync);
    // save intentionally reads the current grid/cells from this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, editable, requiresReason, ready, cells]);

  const manualSave = async () => {
    if (requiresReason) {
      setReason('');
      setReasonOpen(true);
      return;
    }
    const ok = await save();
    setSaveState(ok ? (navigator.onLine ? 'saved' : 'queued') : 'error');
  };

  const saveWithReason = async () => {
    reasonRef.current = reason.trim();
    const ok = await save();
    if (!ok) return; // the error is already on screen; keep what was typed
    setReasonOpen(false);
    if (navigator.onLine) {
      reasonRef.current = undefined;
      setSaveState('saved');
      void refetch(); // a corrected mark goes back to draft, so the stage may change
    } else {
      setSaveState('queued');
    }
  };

  const downloadMarksTemplate = async () => {
    try {
      const res = await api.get(
        `/grades/import/template?classId=${classId}&subjectId=${subjectId}&semesterId=${semesterId}`,
        { responseType: 'blob' },
      );
      downloadBlob(res.data as Blob, 'marks_template.xlsx');
    } catch (err) {
      toast('error', apiError(err));
    }
  };

  const act = async () => {
    if (!confirm) return;
    setActing(true);
    try {
      if (confirm === 'submit') {
        if (dirty && !requiresReason && !(await save())) return;
        const { data } = await api.post('/grades/submit', { classId, subjectId, semesterId });
        toast('success', `${data.submitted} marks submitted for approval`);
      } else if (confirm === 'approve') {
        const { data } = await api.post('/grades/approve', { classId, subjectId, semesterId });
        toast('success', `Approved. Computed results for ${data.resultsComputed} students`);
      } else if (confirm === 'publish') {
        const { data } = await api.post('/grades/publish', { classId, subjectId, semesterId });
        toast('success', `Published. ${data.notified} students & parents notified.`);
      } else {
        const { data } = await api.post('/grades/unlock', {
          classId,
          subjectId,
          semesterId,
          to: 'SUBMITTED',
        });
        toast('success', `${data.unlocked} marks reopened for correction`);
      }
      setConfirm(null);
      void refetch();
    } catch (err) {
      toast('error', apiError(err));
    } finally {
      setActing(false);
    }
  };

  const exportCsv = async () => {
    try {
      const res = await api.get(
        `/reports/gradesheet.csv?classId=${classId}&subjectId=${subjectId}&semesterId=${semesterId}`,
        { responseType: 'blob' },
      );
      downloadBlob(res.data as Blob, 'gradesheet.csv');
    } catch (err) {
      toast('error', apiError(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="Grade entry"
        subtitle="Type the marks. Totals, grades and GPA are worked out for you."
        actions={
          <>
            {ready && (
              <button className="btn-secondary" onClick={() => void exportCsv()}>
                <Icon name="download" size={15} /> Export CSV
              </button>
            )}
          </>
        }
      />

      <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="gradeentry-f1">
            Term
          </label>
          <select
            id="gradeentry-f1"
            className="input"
            value={semesterId}
            onChange={(e) => setSemesterId(e.target.value)}
          >
            <option value="">Select term…</option>
            {year?.semesters.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.isCurrent ? ' (current)' : ''}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="gradeentry-f2">
            Class
          </label>
          <select
            id="gradeentry-f2"
            className="input"
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
          >
            <option value="">Select class…</option>
            {allowedClasses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.stream}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="gradeentry-f3">
            Subject
          </label>
          <select
            id="gradeentry-f3"
            className="input"
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
          >
            <option value="">Select subject…</option>
            {allowedSubjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!ready ? (
        <div className="card">
          <EmptyState
            title="Choose a term, class and subject"
            hint="Teachers only see the classes and subjects they are assigned to."
            icon="edit"
          />
        </div>
      ) : loading ? (
        <div className="card">
          <TableSkeleton rows={8} cols={7} />
        </div>
      ) : error ? (
        <div className="card">
          <EmptyState
            title="We couldn't load this marks sheet"
            hint={error}
            icon="warning"
            action={
              <button className="btn-secondary" onClick={() => void refetch()}>
                Try again
              </button>
            }
          />
        </div>
      ) : !grid ? null : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            <SheetStage status={status} />
            <div className="flex flex-wrap gap-2">
              <button
                className="btn-secondary"
                onClick={() => void downloadMarksTemplate()}
                disabled={grid.students.length === 0}
                title="Download an Excel sheet with this class list. Fill it offline, then import it."
              >
                <Icon name="download" size={16} /> Excel template
              </button>
              <button
                className="btn-secondary"
                onClick={() => setImportOpen(true)}
                disabled={!editable || grid.students.length === 0}
                title="Import marks from an Excel or CSV file"
              >
                <Icon name="upload" size={16} /> Import marks
              </button>
              {requiresReason && (
                <button className="btn-secondary" onClick={() => setHistoryOpen(true)}>
                  <Icon name="clock" size={16} /> Change history
                </button>
              )}
            </div>
          </div>
          {!editable && status !== 'EMPTY' && (
            <p className="flex items-center gap-2 text-sm text-stone-700 dark:text-stone-300">
              <Icon name="lock" size={16} />
              {status === 'APPROVED'
                ? 'These marks are approved. Only an administrator can change them.'
                : 'These marks are published and locked.'}
            </p>
          )}

          {editable && grid.students.length > 0 && grid.components.length > 0 && (
            <div className="space-y-1 text-sm text-stone-700 dark:text-stone-300">
              {requiresReason && (
                <p className="font-semibold text-stone-900 dark:text-white">
                  These marks were submitted before, so changes need a reason and are kept in the
                  history.
                </p>
              )}
              <p className="pointer-coarse:hidden">
                No score? Type <Key>A</Key> for absent, <Key>E</Key> for excused or <Key>N</Key> for
                not submitted. Press Enter for the next student, or paste cells from Excel.
              </p>
              <p className="hidden pointer-coarse:block">
                No score? Tap the box, then choose Absent, Excused or Not submitted.
              </p>
              <p className="text-stone-600 dark:text-stone-400">
                Excused work is left out of the total. Absent, not submitted and blank count as
                zero.
              </p>
            </div>
          )}

          {grid.components.length === 0 ? (
            <div className="card">
              <EmptyState
                title="This subject has no assessment components"
                hint="An administrator can add them under Administration, Subjects. The weights must add up to 100."
              />
            </div>
          ) : grid.students.length === 0 ? (
            <div className="card">
              <EmptyState
                title="No students in this class"
                hint="Assign students to the class first."
                icon="users"
              />
            </div>
          ) : (
            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[740px]">
                  <thead>
                    <tr>
                      <th className="th sticky left-0 z-10 w-32 min-w-32 border-r border-stone-200 bg-stone-50 align-bottom dark:border-stone-700 dark:bg-stone-800 sm:w-56">
                        Student
                      </th>
                      {grid.components.map((c) => (
                        <th key={c.id} className="th px-2 text-center align-bottom">
                          {c.name}
                          <div className="font-normal text-stone-600 dark:text-stone-400">
                            {c.weight}%, max {c.maxScore}
                          </div>
                          {editable && (
                            <button
                              className="rounded px-1.5 py-1 font-medium text-brand-700 hover:bg-brand-100 hover:underline dark:text-brand-300 dark:hover:bg-brand-500/10"
                              title={`Give everyone the same ${c.name} mark`}
                              aria-label={`Fill ${c.name} for everyone`}
                              onClick={() => {
                                setFillComp(c);
                                setFillValue('');
                                setFillEmptyOnly(true);
                              }}
                            >
                              Fill all
                            </button>
                          )}
                        </th>
                      ))}
                      <th className="th pr-5 text-right align-bottom">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grid.students.map((s, si) => {
                      const entered = enteredFor(s.id);
                      const complete = entered === grid.components.length;
                      return (
                        <tr
                          key={s.id}
                          className="group border-t border-stone-200 focus-within:bg-brand-50 dark:border-stone-800 dark:focus-within:bg-stone-800"
                        >
                          <th
                            scope="row"
                            className="td sticky left-0 z-10 border-r border-stone-200 bg-white text-left font-normal group-focus-within:bg-brand-50 dark:border-stone-700 dark:bg-stone-900 dark:group-focus-within:bg-stone-800"
                          >
                            <div className="font-medium text-stone-900 dark:text-white">
                              {s.name}
                            </div>
                            <div className="text-xs text-stone-500 dark:text-stone-400">
                              {s.admissionNumber}
                            </div>
                          </th>
                          {grid.components.map((c, ci) => {
                            const value = cells[s.id]?.[c.id] ?? '';
                            const over = isOverMax(value, c.maxScore);
                            return (
                              <td key={c.id} className="td p-1.5 text-center align-top">
                                <input
                                  ref={(el) => {
                                    (cellRefs.current[s.id] ??= {})[c.id] = el;
                                  }}
                                  type="text"
                                  inputMode="decimal"
                                  className={cx(
                                    'input mx-auto w-20 px-1.5 text-center tabular-nums',
                                    isAbsence(value) &&
                                      'font-medium text-amber-900 dark:text-amber-300',
                                  )}
                                  value={cellText(value)}
                                  disabled={!editable}
                                  aria-label={`${c.name} for ${s.name}, out of ${c.maxScore}`}
                                  title={isAbsence(value) ? markText(value) : undefined}
                                  aria-invalid={over}
                                  onChange={(e) => {
                                    const next = typeIntoCell(value, e.target.value);
                                    if (next !== undefined) setCell(s.id, c.id, next);
                                  }}
                                  onFocus={(e) => {
                                    if (isAbsence(value)) e.currentTarget.select();
                                    setActiveCell({
                                      studentId: s.id,
                                      componentId: c.id,
                                      el: e.currentTarget,
                                    });
                                  }}
                                  onBlur={() => setActiveCell(null)}
                                  onKeyDown={(e) => handleCellKeyDown(e, si, ci)}
                                  onPaste={(e) => handlePaste(e, si, ci)}
                                />
                                {over && (
                                  <div className="mt-0.5 text-xs font-medium text-rose-700 dark:text-rose-400">
                                    Max {c.maxScore}
                                  </div>
                                )}
                              </td>
                            );
                          })}
                          <td className="td whitespace-nowrap pr-5 text-right">
                            {entered === 0 ? (
                              <span className="text-stone-500 dark:text-stone-400">No marks</span>
                            ) : (
                              <>
                                <div
                                  className={cx(
                                    'text-base',
                                    complete
                                      ? 'font-semibold text-stone-900 dark:text-white'
                                      : 'text-stone-700 dark:text-stone-300',
                                  )}
                                >
                                  {preview(s.id)}
                                </div>
                                {!complete && (
                                  <div className="text-xs text-stone-500 dark:text-stone-400">
                                    {entered} of {grid.components.length} in
                                  </div>
                                )}
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Stays in reach however long the class list is. */}
          {grid.students.length > 0 && grid.components.length > 0 && (
            <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] z-10 flex items-center justify-between gap-3 rounded-lg border border-stone-300 bg-white px-4 py-3 shadow-lg shadow-brand-950/10 dark:border-stone-700 dark:bg-stone-900 lg:bottom-4">
              <div className="text-sm">
                <div className="font-semibold tabular-nums text-stone-900 dark:text-white">
                  {progress.filled} of {progress.total} marks entered
                </div>
                <div
                  role="status"
                  aria-live="polite"
                  className="text-stone-600 dark:text-stone-400"
                >
                  {progress.overMax > 0 ? (
                    <span className="font-medium text-rose-700 dark:text-rose-400">
                      {progress.overMax} {progress.overMax === 1 ? 'mark is' : 'marks are'} above
                      the maximum and not saved
                    </span>
                  ) : saveState === 'dirty' && !requiresReason ? (
                    'Unsaved changes'
                  ) : saveState === 'saving' ? (
                    <span className="flex items-center gap-1.5">
                      <Spinner className="h-4 w-4 text-brand-700 dark:text-brand-300" /> Saving
                    </span>
                  ) : saveState === 'saved' && !dirty ? (
                    'All changes saved'
                  ) : saveState === 'queued' ? (
                    <span className="text-amber-800 dark:text-amber-400">
                      Saved on this device. It syncs when you are back online.
                    </span>
                  ) : saveState === 'error' ? (
                    <span className="font-medium text-rose-700 dark:text-rose-400">
                      Could not save. Change any mark to try again.
                    </span>
                  ) : editable && requiresReason ? (
                    dirty ? (
                      'Changes not saved yet'
                    ) : (
                      'No unsaved changes'
                    )
                  ) : editable ? (
                    'Changes save as you type'
                  ) : null}
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                {editable && (
                  <button
                    className={cx('btn-secondary', !requiresReason && 'max-sm:hidden')}
                    onClick={() => void manualSave()}
                    disabled={saving || (requiresReason && !dirty)}
                  >
                    {saving ? 'Saving…' : requiresReason ? 'Save changes' : 'Save draft'}
                  </button>
                )}
                {editable && !hasRole('ADMIN') && (
                  <button
                    className="btn-primary"
                    onClick={() => setConfirm('submit')}
                    disabled={
                      progress.overMax > 0 || progress.filled === 0 || (requiresReason && dirty)
                    }
                  >
                    {status === 'SUBMITTED' ? 'Submit again' : 'Submit for approval'}
                  </button>
                )}
                {hasRole('ADMIN') && (status === 'APPROVED' || status === 'PUBLISHED') && (
                  <button className="btn-secondary" onClick={() => setConfirm('unlock')}>
                    Unlock for correction
                  </button>
                )}
                {hasRole('ADMIN') && status === 'SUBMITTED' && (
                  <button
                    className="btn-primary"
                    onClick={() => setConfirm('approve')}
                    disabled={progress.overMax > 0}
                  >
                    Approve and compute
                  </button>
                )}
                {hasRole('ADMIN') && status === 'APPROVED' && (
                  <button className="btn-primary" onClick={() => setConfirm('publish')}>
                    Publish to families
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={!!confirm}
        busy={acting}
        danger={confirm === 'unlock'}
        title={
          {
            submit: 'Submit marks',
            approve: 'Approve marks',
            publish: 'Publish results',
            unlock: 'Reopen marks',
          }[confirm ?? 'submit']
        }
        message={
          {
            submit: `${
              progress.missing > 0
                ? `${progress.missing} of ${progress.total} marks are still blank and will count as zero. If a student was away, cancel and mark them absent or excused. `
                : ''
            }Send these marks to the administrator? You can still edit them until they are approved.`,
            approve:
              'Approve these marks? The system will automatically compute totals, letter grades, grade points, GPA and class positions.',
            publish:
              'Publish results to students and parents? They will receive a notification immediately.',
            unlock:
              'Reopen these marks for correction? Published students will lose access until re-published.',
          }[confirm ?? 'submit']
        }
        confirmText={
          {
            submit: 'Submit',
            approve: 'Approve and compute',
            publish: 'Publish',
            unlock: 'Unlock',
          }[confirm ?? 'submit']
        }
        onConfirm={() => void act()}
        onCancel={() => setConfirm(null)}
      />

      {/* Fill a whole column with one value */}
      <Modal
        open={!!fillComp}
        onClose={() => setFillComp(null)}
        title={`Fill column: "${fillComp?.name ?? ''}"`}
      >
        <p className="mb-4 text-sm text-stone-600 dark:text-stone-300">
          Give every student the same entry for <strong>{fillComp?.name}</strong>: a mark up to{' '}
          {fillComp?.maxScore}, or one of the choices below.
        </p>
        <label className="label" htmlFor="gradeentry-f4">
          Mark for everyone
        </label>
        <input
          id="gradeentry-f4"
          type="text"
          inputMode="decimal"
          className="input"
          autoFocus
          value={cellText(fillValue)}
          onChange={(e) => {
            const next = typeIntoCell(fillValue, e.target.value);
            if (next !== undefined) setFillValue(next);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') applyFill();
          }}
        />
        <div className="mt-2 flex flex-wrap gap-2">
          {ABSENCES.map((a) => (
            <button
              key={a.value}
              type="button"
              className="btn-secondary"
              aria-pressed={fillValue === a.value}
              onClick={() => setFillValue(a.value)}
            >
              {a.label}
            </button>
          ))}
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm text-stone-600 dark:text-stone-300">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand-600"
            checked={fillEmptyOnly}
            onChange={(e) => setFillEmptyOnly(e.target.checked)}
          />
          Only fill empty cells (keep marks already entered)
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => setFillComp(null)}>
            Cancel
          </button>
          <button className="btn-primary" disabled={fillValue === ''} onClick={applyFill}>
            Apply to column
          </button>
        </div>
      </Modal>

      {activeCell && editable && (
        <AbsencePicker
          anchor={activeCell.el}
          value={cells[activeCell.studentId]?.[activeCell.componentId] ?? ''}
          onPick={(v) => setCell(activeCell.studentId, activeCell.componentId, v)}
        />
      )}

      <Modal
        open={reasonOpen}
        onClose={() => setReasonOpen(false)}
        title="Why are you changing marks?"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void saveWithReason();
          }}
        >
          <p className="text-sm text-stone-700 dark:text-stone-300">
            These marks were submitted before. Your name, the old mark, the new mark and this reason
            are kept in the history.
          </p>
          <label className="label mt-4" htmlFor="change-reason">
            Reason
          </label>
          <input
            id="change-reason"
            className="input"
            autoFocus
            maxLength={300}
            value={reason}
            placeholder="Example: question 4 was added up wrongly"
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => setReasonOpen(false)}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={saving || reason.trim().length < 3}
            >
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      </Modal>

      {ready && (
        <MarkHistoryModal
          open={historyOpen}
          onClose={() => setHistoryOpen(false)}
          scope={`classId=${classId}&subjectId=${subjectId}&semesterId=${semesterId}`}
        />
      )}

      <MarksImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => void refetch()}
        ctx={
          ready
            ? {
                classId,
                subjectId,
                semesterId,
                requiresReason,
                classLabel: (() => {
                  const c = (classes?.data ?? []).find((x) => x.id === classId);
                  return c ? `${c.name} ${c.stream}` : '';
                })(),
                subjectLabel: subjects?.data.find((x) => x.id === subjectId)?.name ?? '',
                semesterLabel: year?.semesters.find((x) => x.id === semesterId)?.name ?? '',
              }
            : null
        }
      />
    </div>
  );
}

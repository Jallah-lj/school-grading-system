import { useState } from 'react';

import { useMediaQuery } from '../lib/useMediaQuery';
import { cx, gradeBadgeClass, ordinal } from '../lib/utils';

import { Icon } from './Icon';
import { MarkBreakdown } from './MarkBreakdown';
import { Badge } from './ui';

import type { SubjectResultRow } from '../lib/types';

function Grade({ letter }: { letter: string }) {
  return <Badge className={`min-w-9 justify-center ${gradeBadgeClass(letter)}`}>{letter}</Badge>;
}

const Chevron = ({ open }: { open: boolean }) => (
  <Icon
    name="chevron-down"
    size={18}
    className={cx(
      'shrink-0 text-stone-500 transition-transform dark:text-stone-400',
      open && 'rotate-180',
    )}
  />
);

/** Subject results: a table on wide screens, a list on phones. Each one opens to show how it was reached. */
export function SubjectResults({
  results,
  studentId,
  semesterId,
}: {
  results: SubjectResultRow[];
  studentId: string;
  semesterId: string;
}) {
  const wide = useMediaQuery('(min-width: 768px)');
  const [openId, setOpenId] = useState<string | null>(null);
  const toggle = (id: string) => setOpenId((current) => (current === id ? null : id));
  const detail = (r: SubjectResultRow) => (
    <MarkBreakdown studentId={studentId} subjectId={r.subjectId} semesterId={semesterId} />
  );

  if (!wide) {
    return (
      <ul className="divide-y divide-stone-200 dark:divide-stone-800">
        {results.map((r) => {
          const open = openId === r.id;
          return (
            <li key={r.id}>
              <button
                className="flex w-full items-center gap-3 px-4 py-3 text-left"
                aria-expanded={open}
                aria-controls={`result-${r.id}`}
                onClick={() => toggle(r.id)}
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-stone-900 dark:text-white">
                    {r.subject.name}
                  </span>
                  <span className="block text-sm text-stone-600 dark:text-stone-400">
                    {r.remark}
                    {r.position ? ` · ${ordinal(r.position)} in class` : ''}
                  </span>
                </span>
                <span className="font-semibold tabular-nums">{r.percentage.toFixed(1)}%</span>
                <Grade letter={r.letterGrade} />
                <Chevron open={open} />
              </button>
              {open && (
                <div
                  id={`result-${r.id}`}
                  className="bg-stone-50 px-4 pb-5 pt-1 dark:bg-stone-800/40"
                >
                  {detail(r)}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr>
            <th className="th">Subject</th>
            <th className="th text-right">Score</th>
            <th className="th text-center">Grade</th>
            <th className="th text-right">Grade point</th>
            <th className="th text-right">Credits</th>
            <th className="th text-right">Class rank</th>
            <th className="th">Remark</th>
          </tr>
        </thead>
        {results.map((r) => {
          const open = openId === r.id;
          return (
            <tbody key={r.id} className="border-t border-stone-200 dark:border-stone-800">
              <tr
                className="cursor-pointer transition-colors hover:bg-stone-50 dark:hover:bg-stone-800/40"
                onClick={() => toggle(r.id)}
              >
                <td className="td">
                  {/* The row is a bigger target for the mouse; this button is the real control. */}
                  <button
                    className="flex items-center gap-2 text-left"
                    aria-expanded={open}
                    aria-controls={`result-${r.id}`}
                    title="Show how this result was reached"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggle(r.id);
                    }}
                  >
                    <Chevron open={open} />
                    <span>
                      <span className="font-medium text-stone-900 dark:text-white">
                        {r.subject.name}
                      </span>{' '}
                      <span className="text-stone-500 dark:text-stone-400">{r.subject.code}</span>
                    </span>
                  </button>
                </td>
                <td className="td text-right font-semibold">{r.percentage.toFixed(1)}%</td>
                <td className="td text-center">
                  <Grade letter={r.letterGrade} />
                </td>
                <td className="td text-right">{r.gradePoint.toFixed(1)}</td>
                <td className="td text-right">{r.subject.creditUnits}</td>
                <td className="td text-right">{ordinal(r.position)}</td>
                <td className="td text-stone-600 dark:text-stone-400">{r.remark}</td>
              </tr>
              {open && (
                <tr id={`result-${r.id}`} className="bg-stone-50 dark:bg-stone-800/40">
                  <td colSpan={7} className="px-5 pb-5 pl-11 pt-1">
                    {detail(r)}
                  </td>
                </tr>
              )}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

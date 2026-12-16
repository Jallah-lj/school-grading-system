import { gradeBadgeClass, ordinal } from '../lib/utils';

import { Badge } from './ui';

import type { SubjectResultRow } from '../lib/types';

/** Subject results as a table on wide screens and a readable list on phones. */
export function SubjectResults({ results }: { results: SubjectResultRow[] }) {
  return (
    <>
      <ul className="divide-y divide-stone-200 md:hidden dark:divide-stone-800">
        {results.map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="font-medium text-stone-900 dark:text-white">{r.subject.name}</div>
              <div className="text-sm text-stone-600 dark:text-stone-400">
                {r.remark}
                {r.position ? ` · ${ordinal(r.position)} in class` : ''}
              </div>
            </div>
            <div className="text-right font-semibold tabular-nums">{r.percentage.toFixed(1)}%</div>
            <Badge className={`min-w-9 justify-center ${gradeBadgeClass(r.letterGrade)}`}>
              {r.letterGrade}
            </Badge>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto md:block">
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
          <tbody>
            {results.map((r) => (
              <tr key={r.id} className="border-t border-stone-200 dark:border-stone-800">
                <td className="td">
                  <span className="font-medium text-stone-900 dark:text-white">
                    {r.subject.name}
                  </span>{' '}
                  <span className="text-stone-500 dark:text-stone-400">{r.subject.code}</span>
                </td>
                <td className="td text-right font-semibold">{r.percentage.toFixed(1)}%</td>
                <td className="td text-center">
                  <Badge className={`min-w-9 justify-center ${gradeBadgeClass(r.letterGrade)}`}>
                    {r.letterGrade}
                  </Badge>
                </td>
                <td className="td text-right">{r.gradePoint.toFixed(1)}</td>
                <td className="td text-right">{r.subject.creditUnits}</td>
                <td className="td text-right">{ordinal(r.position)}</td>
                <td className="td text-stone-600 dark:text-stone-400">{r.remark}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

import type { GradeStatus, MarkAbsence } from '@prisma/client';

export const ABSENCES = ['ABSENT', 'EXCUSED', 'NOT_SUBMITTED'] as const satisfies MarkAbsence[];

export const ABSENCE_LABEL: Record<MarkAbsence, string> = {
  ABSENT: 'Absent',
  EXCUSED: 'Excused',
  NOT_SUBMITTED: 'Not submitted',
};

/** What a cell can hold: a score, a reason for having none, or null for blank. */
export type MarkValue = number | MarkAbsence | null;

const WORDS: Record<string, MarkAbsence> = {
  a: 'ABSENT',
  abs: 'ABSENT',
  absent: 'ABSENT',
  e: 'EXCUSED',
  ex: 'EXCUSED',
  exc: 'EXCUSED',
  excused: 'EXCUSED',
  n: 'NOT_SUBMITTED',
  ns: 'NOT_SUBMITTED',
  notsubmitted: 'NOT_SUBMITTED',
};

/** Read "A", "Absent", "N/S" and similar from a spreadsheet cell. */
export const parseAbsence = (text: string): MarkAbsence | undefined =>
  WORDS[text.toLowerCase().replace(/[^a-z]/g, '')];

export const isAbsence = (v: MarkValue | undefined): v is MarkAbsence => typeof v === 'string';

/** Stored columns → cell value. */
export const markOf = (
  entry: { score: number; absence: MarkAbsence | null } | undefined,
): MarkValue => (entry ? (entry.absence ?? entry.score) : null);

/** Cell value → stored columns. */
export const columnsOf = (value: number | MarkAbsence) => ({
  score: isAbsence(value) ? 0 : value,
  absence: isAbsence(value) ? value : null,
});

export interface MarkChange {
  studentId: string;
  componentId: string;
  from: MarkValue;
  to: MarkValue;
  statusBefore: GradeStatus | null;
}

/** Cell values in the marks sheet: a typed number, one of these words, or '' for blank. */
export type Absence = 'ABSENT' | 'EXCUSED' | 'NOT_SUBMITTED';
export type MarkValue = number | Absence | null;

export const ABSENCES: { value: Absence; key: string; short: string; label: string }[] = [
  { value: 'ABSENT', key: 'A', short: 'Absent', label: 'Absent' },
  { value: 'EXCUSED', key: 'E', short: 'Excused', label: 'Excused' },
  { value: 'NOT_SUBMITTED', key: 'N', short: 'Not sub.', label: 'Not submitted' },
];

export const isAbsence = (v: unknown): v is Absence => ABSENCES.some((a) => a.value === v);

/** Text shown inside a cell. */
export const cellText = (v: string): string => ABSENCES.find((a) => a.value === v)?.short ?? v;

/** Text for sentences and history. */
export const markText = (v: MarkValue): string =>
  v === null ? 'Blank' : (ABSENCES.find((a) => a.value === v)?.label ?? String(v));

const WORDS: Record<string, Absence> = {
  a: 'ABSENT',
  abs: 'ABSENT',
  absent: 'ABSENT',
  e: 'EXCUSED',
  ex: 'EXCUSED',
  exc: 'EXCUSED',
  excused: 'EXCUSED',
  n: 'NOT_SUBMITTED',
  ns: 'NOT_SUBMITTED',
  notsub: 'NOT_SUBMITTED',
  notsubmitted: 'NOT_SUBMITTED',
};

/** A number, "A", "Absent", "N/S"… → a cell value. Undefined when it is not a mark. */
export function parseMark(text: string): string | undefined {
  const t = text.trim();
  if (t === '') return '';
  if (/^\d*\.?\d*$/.test(t)) return t;
  return WORDS[t.toLowerCase().replace(/[^a-z]/g, '')];
}

/**
 * Work out a cell's new value from what its box now contains. A cell showing
 * "Absent" is replaced by the next key pressed, and cleared by Backspace.
 */
export function typeIntoCell(previous: string, text: string): string | undefined {
  if (isAbsence(previous)) {
    const shown = cellText(previous);
    if (text.length < shown.length && shown.startsWith(text)) return '';
    return parseMark(text.replace(shown, ''));
  }
  return parseMark(text);
}

/** Cell → API value. */
export const toMark = (cell: string): MarkValue =>
  cell === '' ? null : isAbsence(cell) ? cell : Number(cell);

export const QUESTION_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export type QuestionNumber = (typeof QUESTION_NUMBERS)[number];

export const SUBPART_KEYS = ['a', 'b', 'c', 'd'] as const;
export type SubpartKey = (typeof SUBPART_KEYS)[number];

export interface SubpartMarks {
  a: number | null;
  b: number | null;
  c: number | null;
  d: number | null;
}

export interface QuestionMarks {
  questionNumber: QuestionNumber;
  subparts: SubpartMarks;
  handwrittenTotal: number | null;
  calculatedTotal: number;
  attempted: boolean;
  hasMismatch: boolean;
}

export interface PairSummary {
  pairIndex: 1 | 2 | 3 | 4;
  label: string;
  leftQ: QuestionNumber;
  rightQ: QuestionNumber;
  leftTotal: number;
  rightTotal: number;
  leftAttempted: boolean;
  rightAttempted: boolean;
  countedQuestion: QuestionNumber | null;
  countedTotal: number;
  bothAttempted: boolean;
}

export type BookletStatus = 'pending' | 'scanning' | 'ready' | 'error';
export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface ScannedBooklet {
  id: string;
  fileName: string;
  fileSize: number;
  previewUrl: string;
  status: BookletStatus;
  errorMessage?: string;
  usn: string;
  rawUsn: string;
  studentNameOnBooklet: string;
  questions: QuestionMarks[];
  pairSummaries: PairSummary[];
  grandTotal: number;
  handwrittenGrandTotal: number | null;
  confidence: ConfidenceLevel;
  warnings: string[];
  matchedRowIndex: number | null;
  matchedStudentName: string | null;
  isEdited: boolean;
}

export interface ExcelColumnInfo {
  colIndex: number;
  colLetter: string;
  headerText: string;
  parentHeaderText: string;
  combinedLabel: string;
  sampleValues: string[];
}

export interface ExcelColumnMapping {
  usnCol: number | null;
  nameCol: number | null;
  subparts: Record<string, number | null>;
  questionTotals: Record<string, number | null>;
  pairTotals: Record<string, number | null>;
  grandTotalCol: number | null;
}

export interface ExcelStudentRow {
  rowIndex: number;
  usn: string;
  normalizedUsn: string;
  name: string;
  existingMarksCount: number;
}

export interface ExcelWorkbookSummary {
  fileName: string;
  sheetNames: string[];
  selectedSheet: string;
  headerRowIndex: number;
  parentHeaderRowIndex: number | null;
  dataStartRowIndex: number;
  columns: ExcelColumnInfo[];
  mapping: ExcelColumnMapping;
  students: ExcelStudentRow[];
  formulaColumns: number[];
}

export interface ExportBookletPayload {
  usn: string;
  matchedRowIndex: number | null;
  questions: QuestionMarks[];
  pairSummaries: PairSummary[];
  grandTotal: number;
}

export interface ExportOptions {
  preserveFormulas: boolean;
  includeUnmatchedSheet: boolean;
  blankForUnattempted: boolean;
}

export function normalizeUsn(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
}

export function createEmptyQuestions(): QuestionMarks[] {
  return QUESTION_NUMBERS.map((qNum) => ({
    questionNumber: qNum,
    subparts: { a: null, b: null, c: null, d: null },
    handwrittenTotal: null,
    calculatedTotal: 0,
    attempted: false,
    hasMismatch: false,
  }));
}

export function roundMark(value: number): number {
  return Math.round(value * 100) / 100;
}

export function recalculateQuestionsAndPairs(
  rawQuestions: Array<{
    questionNumber: number;
    subparts: Partial<SubpartMarks>;
    handwrittenTotal?: number | null;
  }>,
  handwrittenGrandTotal: number | null = null
): {
  questions: QuestionMarks[];
  pairSummaries: PairSummary[];
  grandTotal: number;
  computedWarnings: string[];
} {
  const byNumber = new Map<number, (typeof rawQuestions)[number]>();
  for (const item of rawQuestions) {
    byNumber.set(item.questionNumber, item);
  }

  const computedWarnings: string[] = [];

  const questions: QuestionMarks[] = QUESTION_NUMBERS.map((qNum) => {
    const found = byNumber.get(qNum);
    const a = normalizeMarkValue(found?.subparts?.a);
    const b = normalizeMarkValue(found?.subparts?.b);
    const c = normalizeMarkValue(found?.subparts?.c);
    const d = normalizeMarkValue(found?.subparts?.d);
    const handwrittenTotal = normalizeMarkValue(found?.handwrittenTotal);

    const values = [a, b, c, d].filter((v): v is number => v !== null);
    const attempted = values.length > 0;
    const calculatedTotal = roundMark(values.reduce((acc, v) => acc + v, 0));
    const hasMismatch =
      handwrittenTotal !== null &&
      ((attempted && Math.abs(handwrittenTotal - calculatedTotal) > 0.01) ||
        (!attempted && handwrittenTotal > 0));

    if (hasMismatch) {
      if (!attempted && handwrittenTotal !== null && handwrittenTotal > 0) {
        computedWarnings.push(
          `Q${qNum}: Examiner wrote total ${handwrittenTotal}, but no subpart marks were detected.`
        );
      } else if (handwrittenTotal !== null) {
        computedWarnings.push(
          `Q${qNum}: Subpart sum (${calculatedTotal}) differs from handwritten total (${handwrittenTotal}).`
        );
      }
    }

    return {
      questionNumber: qNum,
      subparts: { a, b, c, d },
      handwrittenTotal,
      calculatedTotal,
      attempted,
      hasMismatch,
    };
  });

  const pairs: Array<[1 | 2 | 3 | 4, QuestionNumber, QuestionNumber]> = [
    [1, 1, 2],
    [2, 3, 4],
    [3, 5, 6],
    [4, 7, 8],
  ];

  const pairSummaries: PairSummary[] = pairs.map(([pairIndex, leftQ, rightQ]) => {
    const left = questions[leftQ - 1];
    const right = questions[rightQ - 1];
    const leftTotal = left.calculatedTotal;
    const rightTotal = right.calculatedTotal;
    const bothAttempted = left.attempted && right.attempted;

    let countedQuestion: QuestionNumber | null = null;
    if (left.attempted || right.attempted) {
      if (right.attempted && !left.attempted) {
        countedQuestion = rightQ;
      } else if (left.attempted && !right.attempted) {
        countedQuestion = leftQ;
      } else {
        countedQuestion = leftTotal >= rightTotal ? leftQ : rightQ;
      }
    }

    const countedTotal = roundMark(Math.max(leftTotal, rightTotal));

    return {
      pairIndex,
      label: `Q${leftQ} / Q${rightQ}`,
      leftQ,
      rightQ,
      leftTotal,
      rightTotal,
      leftAttempted: left.attempted,
      rightAttempted: right.attempted,
      countedQuestion,
      countedTotal,
      bothAttempted,
    };
  });

  const grandTotal = roundMark(
    pairSummaries.reduce((sum, pair) => sum + pair.countedTotal, 0)
  );

  if (
    handwrittenGrandTotal !== null &&
    Math.abs(handwrittenGrandTotal - grandTotal) > 0.01
  ) {
    computedWarnings.push(
      `Grand Total: Internal choice total (${grandTotal}) differs from handwritten booklet total (${handwrittenGrandTotal}).`
    );
  }

  return {
    questions,
    pairSummaries,
    grandTotal,
    computedWarnings,
  };
}

export function normalizeMarkValue(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') {
    if (!Number.isFinite(val) || val < 0) return null;
    return roundMark(val);
  }
  if (typeof val === 'string') {
    const cleaned = val.trim();
    if (
      cleaned === '' ||
      cleaned === '-' ||
      cleaned === '--' ||
      cleaned.toUpperCase() === 'NA' ||
      cleaned.toUpperCase() === 'AB' ||
      cleaned.toUpperCase() === 'X'
    ) {
      return null;
    }
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed) || parsed < 0) return null;
    return roundMark(parsed);
  }
  return null;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

function ocrCanonicalize(usn: string): string {
  return normalizeUsn(usn)
    .replace(/O/g, '0')
    .replace(/I/g, '1')
    .replace(/L/g, '1')
    .replace(/S/g, '5')
    .replace(/B/g, '8')
    .replace(/Z/g, '2');
}

export function findUsnSuggestions(
  rawUsn: string,
  students: ExcelStudentRow[],
  limit = 4
): ExcelStudentRow[] {
  const norm = normalizeUsn(rawUsn);
  if (!norm || students.length === 0) return [];

  const canonical = ocrCanonicalize(norm);

  const scored = students
    .map((student) => {
      const target = student.normalizedUsn;
      if (!target) return { student, score: 999 };
      if (target === norm) return { student, score: 0 };
      if (ocrCanonicalize(target) === canonical) return { student, score: 0.5 };
      const dist = levenshtein(norm, target);
      const tailMatch =
        norm.length >= 3 &&
        target.length >= 3 &&
        norm.slice(-3) === target.slice(-3)
          ? -0.5
          : 0;
      return { student, score: dist + tailMatch };
    })
    .filter((item) => item.score <= 3)
    .sort((a, b) => a.score - b.score);

  return scored.slice(0, limit).map((item) => item.student);
}

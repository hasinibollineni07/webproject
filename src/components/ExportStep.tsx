import React, { useMemo } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
} from 'lucide-react';
import {
  QUESTION_NUMBERS,
  type ExcelWorkbookSummary,
  type ExportOptions,
  type ScannedBooklet,
} from '../types/markscan';

interface ExportStepProps {
  workbook: ExcelWorkbookSummary | null;
  booklets: ScannedBooklet[];
  options: ExportOptions;
  isExporting: boolean;
  exportError: string | null;
  exportSuccess: boolean;
  onChangeOptions: (opts: ExportOptions) => void;
  onExportExcel: () => void;
  onGoToWorkbook: () => void;
  onGoToReview: () => void;
}

export const ExportStep: React.FC<ExportStepProps> = ({
  workbook,
  booklets,
  options,
  isExporting,
  exportError,
  exportSuccess,
  onChangeOptions,
  onExportExcel,
  onGoToWorkbook,
  onGoToReview,
}) => {
  const readyBooklets = useMemo(
    () => booklets.filter((b) => b.status === 'ready'),
    [booklets]
  );

  const matchedBooklets = useMemo(
    () => readyBooklets.filter((b) => b.matchedRowIndex !== null),
    [readyBooklets]
  );

  const unmatchedBooklets = useMemo(
    () => readyBooklets.filter((b) => b.matchedRowIndex === null),
    [readyBooklets]
  );

  const matchedRowSet = useMemo(
    () => new Set(matchedBooklets.map((b) => b.matchedRowIndex)),
    [matchedBooklets]
  );

  const unscannedRosterCount = useMemo(() => {
    if (!workbook) return 0;
    return workbook.students.filter((s) => !matchedRowSet.has(s.rowIndex)).length;
  }, [workbook, matchedRowSet]);

  if (!workbook) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
        <FileSpreadsheet className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
        <h1 className="mt-4 font-display text-xl font-bold text-slate-900">
          Upload an Excel Workbook First
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
          You need to upload your target .xlsx mark sheet in Step 01 so MarkScan knows which student rows and mark columns to fill.
        </p>
        <button
          type="button"
          onClick={onGoToWorkbook}
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 cursor-pointer"
        >
          Go to Workbook Setup
        </button>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            04. Export Completed Excel Workbook
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review the exact mark values mapped to <span className="font-medium text-slate-900">{workbook.fileName}</span> and download your completed .xlsx file.
          </p>
        </div>

        <button
          type="button"
          onClick={onExportExcel}
          disabled={isExporting || (matchedBooklets.length === 0 && unmatchedBooklets.length === 0)}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
        >
          {isExporting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="h-4 w-4" aria-hidden="true" />
          )}
          {isExporting ? 'Generating Workbook...' : 'Download Completed Excel (.xlsx)'}
        </button>
      </div>

      {exportError && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>{exportError}</span>
        </div>
      )}

      {exportSuccess && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>
            Updated Excel workbook downloaded successfully with {matchedBooklets.length} matched student row{matchedBooklets.length === 1 ? '' : 's'}.
          </span>
        </div>
      )}

      {/* Summary Stats Grid (single-elevation hairline panel) */}
      <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Matched to Excel</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {matchedBooklets.length}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            Student rows ready to fill
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Unmatched Scans</div>
          <div className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums">
            {unmatchedBooklets.length}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            {unmatchedBooklets.length > 0 ? (
              <button
                type="button"
                onClick={onGoToReview}
                className="text-blue-600 hover:underline cursor-pointer"
              >
                Review unmatched USNs
              </button>
            ) : (
              'All scanned booklets matched'
            )}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Unscanned Roster Rows</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {unscannedRosterCount}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            Left untouched in workbook
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Target Worksheet</div>
          <div className="mt-1 truncate font-display text-lg font-bold text-slate-900">
            {workbook.selectedSheet}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {Object.values(workbook.mapping.subparts).filter(Boolean).length} subparts ·{' '}
            {Object.values(workbook.mapping.questionTotals).filter(Boolean).length} totals mapped
          </div>
        </div>
      </div>

      {/* Export Options */}
      <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
        <h2 className="text-sm font-semibold text-slate-900">Workbook Write Options</h2>
        <div className="mt-3 space-y-2.5 text-sm text-slate-700">
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={options.preserveFormulas}
              onChange={(e) =>
                onChangeOptions({ ...options, preserveFormulas: e.target.checked })
              }
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              Preserve existing Excel formulas for total columns (updates cached values alongside formulas)
            </span>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={options.blankForUnattempted}
              onChange={(e) =>
                onChangeOptions({ ...options, blankForUnattempted: e.target.checked })
              }
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              Leave unattempted subpart cells blank (uncheck to write 0 into unattempted cells)
            </span>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={options.includeUnmatchedSheet}
              onChange={(e) =>
                onChangeOptions({ ...options, includeUnmatchedSheet: e.target.checked })
              }
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              Include an additional "Unmatched Scans" worksheet if any booklets do not match a roster USN
            </span>
          </label>
        </div>
      </div>

      {/* Output Preview Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Preview of Updated Student Rows ({matchedBooklets.length})
          </h2>
          <span className="text-xs text-slate-500">
            Internal choice: higher of (Q1/Q2), (Q3/Q4), (Q5/Q6), (Q7/Q8)
          </span>
        </div>

        {matchedBooklets.length === 0 ? (
          <div className="px-5 py-12 text-center text-sm text-slate-500">
            No matched booklets ready to write yet. Scan booklets and verify USNs in Review.
          </div>
        ) : (
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3.5 py-2.5 font-medium">Row</th>
                  <th className="px-3.5 py-2.5 font-medium">USN</th>
                  <th className="px-3.5 py-2.5 font-medium">Student Name</th>
                  {QUESTION_NUMBERS.map((q) => (
                    <th key={q} className="px-2 py-2.5 text-right font-medium">
                      Q{q}
                    </th>
                  ))}
                  <th className="px-2.5 py-2.5 text-right font-medium">Q1/2</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Q3/4</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Q5/6</th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Q7/8</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold text-slate-900">
                    Grand Total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {matchedBooklets.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70">
                    <td className="px-3.5 py-2 font-mono text-slate-500 tabular-nums">
                      #{b.matchedRowIndex}
                    </td>
                    <td className="px-3.5 py-2 font-mono font-semibold text-slate-900">
                      {b.usn}
                    </td>
                    <td className="px-3.5 py-2 text-slate-700 max-w-[180px] truncate">
                      {b.matchedStudentName || '—'}
                    </td>
                    {b.questions.map((q) => {
                      const pairIdx = Math.ceil(q.questionNumber / 2) - 1;
                      const won = b.pairSummaries[pairIdx]?.countedQuestion === q.questionNumber;
                      return (
                        <td
                          key={q.questionNumber}
                          className={`px-2 py-2 text-right font-mono tabular-nums ${
                            won
                              ? 'font-semibold text-slate-900'
                              : q.attempted
                              ? 'text-slate-400 line-through'
                              : 'text-slate-300'
                          }`}
                        >
                          {q.attempted ? q.calculatedTotal : '—'}
                        </td>
                      );
                    })}
                    {b.pairSummaries.map((pair) => (
                      <td
                        key={pair.pairIndex}
                        className="px-2.5 py-2 text-right font-mono font-medium text-blue-700 tabular-nums"
                      >
                        {pair.countedTotal}
                      </td>
                    ))}
                    <td className="px-3.5 py-2 text-right font-mono text-sm font-bold text-slate-900 tabular-nums">
                      {b.grandTotal}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Loader2,
  Search,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import {
  QUESTION_NUMBERS,
  SUBPART_KEYS,
  type ExcelColumnMapping,
  type ExcelWorkbookSummary,
} from '../types/markscan';
import {
  createTemplateWorkbookClient,
  triggerXlsxDownload,
} from '../utils/clientExcelService';

interface WorkbookStepProps {
  workbook: ExcelWorkbookSummary | null;
  isLoading: boolean;
  error: string | null;
  onUploadWorkbook: (file: File) => void;
  onReinspectWorkbook: (sheetName: string, headerRowIndex?: number) => void;
  onUpdateMapping: (mapping: ExcelColumnMapping) => void;
  onContinue: () => void;
  externalFileInputRef?: React.RefObject<HTMLInputElement | null>;
}

export const WorkbookStep: React.FC<WorkbookStepProps> = ({
  workbook,
  isLoading,
  error,
  onUploadWorkbook,
  onReinspectWorkbook,
  onUpdateMapping,
  onContinue,
  externalFileInputRef,
}) => {
  const internalRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = externalFileInputRef ?? internalRef;
  const [isDragging, setIsDragging] = useState(false);
  const [showMapping, setShowMapping] = useState(false);
  const [rosterSearch, setRosterSearch] = useState('');

  const handleFileChange = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onUploadWorkbook(files[0]);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    handleFileChange(e.dataTransfer.files);
  };

  const mappingStats = useMemo(() => {
    if (!workbook) return { subparts: 0, qTotals: 0, pairTotals: 0 };
    const subparts = Object.values(workbook.mapping.subparts).filter(Boolean).length;
    const qTotals = Object.values(workbook.mapping.questionTotals).filter(Boolean).length;
    const pairTotals = Object.values(workbook.mapping.pairTotals).filter(Boolean).length;
    return { subparts, qTotals, pairTotals };
  }, [workbook]);

  const filteredStudents = useMemo(() => {
    if (!workbook) return [];
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return workbook.students;
    return workbook.students.filter(
      (s) =>
        s.usn.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q)
    );
  }, [workbook, rosterSearch]);

  const updateCoreCol = (
    field: 'usnCol' | 'nameCol' | 'grandTotalCol',
    value: string
  ) => {
    if (!workbook) return;
    const parsed = value ? Number(value) : null;
    onUpdateMapping({
      ...workbook.mapping,
      [field]: parsed,
    });
  };

  const updateSubpartCol = (key: string, value: string) => {
    if (!workbook) return;
    const parsed = value ? Number(value) : null;
    onUpdateMapping({
      ...workbook.mapping,
      subparts: { ...workbook.mapping.subparts, [key]: parsed },
    });
  };

  const updateQuestionTotalCol = (key: string, value: string) => {
    if (!workbook) return;
    const parsed = value ? Number(value) : null;
    onUpdateMapping({
      ...workbook.mapping,
      questionTotals: { ...workbook.mapping.questionTotals, [key]: parsed },
    });
  };

  const updatePairTotalCol = (key: string, value: string) => {
    if (!workbook) return;
    const parsed = value ? Number(value) : null;
    onUpdateMapping({
      ...workbook.mapping,
      pairTotals: { ...workbook.mapping.pairTotals, [key]: parsed },
    });
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            01. Excel Mark Sheet Setup
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload your existing student mark sheet (.xlsx). MarkScan automatically detects USN, Q1–Q8 subparts, question totals, and choice totals while preserving your workbook layout.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={async () => {
              try {
                const bytes = await createTemplateWorkbookClient();
                triggerXlsxDownload(bytes, 'MarkScan_Template.xlsx');
              } catch (err) {
                console.error('Template download failed:', err);
              }
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-4 w-4 text-slate-500" aria-hidden="true" />
            Blank Template (.xlsx)
          </button>
          {workbook && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="h-4 w-4 text-slate-500" aria-hidden="true" />
              Replace File
            </button>
          )}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="sr-only"
        onChange={(e) => {
          handleFileChange(e.target.files);
          e.target.value = '';
        }}
      />

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {!workbook ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-16 text-center transition-colors ${
            isDragging
              ? 'border-blue-500 bg-blue-50/60'
              : 'border-slate-300 bg-white hover:border-slate-400'
          }`}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
            {isLoading ? (
              <Loader2 className="h-6 w-6 animate-spin text-blue-600" aria-hidden="true" />
            ) : (
              <FileSpreadsheet className="h-6 w-6" aria-hidden="true" />
            )}
          </div>
          <h2 className="mt-4 font-display text-base font-semibold text-slate-900">
            {isLoading ? 'Inspecting Excel workbook...' : 'Drop your Excel mark sheet here'}
          </h2>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            Supports multi-sheet .xlsx workbooks, merged Q1–Q8 headers, and existing Excel formulas. No limit on student rows.
          </p>
          <button
            type="button"
            disabled={isLoading}
            onClick={() => fileInputRef.current?.click()}
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Choose .xlsx File
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white">
          {/* Workbook Header & Configuration Strip */}
          <div className="flex flex-col gap-4 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <FileSpreadsheet className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                <h2 className="truncate font-display text-base font-semibold text-slate-900">
                  {workbook.fileName}
                </h2>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 tabular-nums">
                <span>{workbook.students.length} students detected</span>
                <span aria-hidden="true">·</span>
                <span>{mappingStats.subparts} subpart columns mapped</span>
                <span aria-hidden="true">·</span>
                <span>{mappingStats.qTotals} question totals mapped</span>
                {mappingStats.pairTotals > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{mappingStats.pairTotals} choice pair columns</span>
                  </>
                )}
                {workbook.mapping.grandTotalCol && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Grand Total mapped</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {workbook.sheetNames.length > 1 && (
                <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <span>Sheet</span>
                  <select
                    value={workbook.selectedSheet}
                    onChange={(e) => onReinspectWorkbook(e.target.value)}
                    disabled={isLoading}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  >
                    {workbook.sheetNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                <span>Header Row</span>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={workbook.headerRowIndex}
                  onChange={(e) => {
                    const row = Number(e.target.value);
                    if (row >= 1) {
                      onReinspectWorkbook(workbook.selectedSheet, row);
                    }
                  }}
                  className="w-16 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none"
                />
              </label>

              <button
                type="button"
                onClick={() => setShowMapping((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <SlidersHorizontal className="h-4 w-4 text-slate-500" aria-hidden="true" />
                Column Mapping
                {showMapping ? (
                  <ChevronUp className="h-4 w-4 text-slate-400" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={onContinue}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Upload Booklet Photos
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {!workbook.mapping.usnCol && (
            <div className="flex items-center gap-2.5 border-b border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>
                Could not auto-detect the USN column. Open Column Mapping below to select which column holds student USNs, or adjust Header Row.
              </span>
            </div>
          )}

          {/* Expandable Column Mapping Editor */}
          {showMapping && (
            <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-5 space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-600">
                    USN / Register No Column
                  </span>
                  <select
                    value={workbook.mapping.usnCol ?? ''}
                    onChange={(e) => updateCoreCol('usnCol', e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">Not mapped</option>
                    {workbook.columns.map((col) => (
                      <option key={col.colIndex} value={col.colIndex}>
                        {col.colLetter} — {col.combinedLabel}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-600">
                    Student Name Column
                  </span>
                  <select
                    value={workbook.mapping.nameCol ?? ''}
                    onChange={(e) => updateCoreCol('nameCol', e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">Not mapped</option>
                    {workbook.columns.map((col) => (
                      <option key={col.colIndex} value={col.colIndex}>
                        {col.colLetter} — {col.combinedLabel}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-600">
                    Grand Total Column
                  </span>
                  <select
                    value={workbook.mapping.grandTotalCol ?? ''}
                    onChange={(e) => updateCoreCol('grandTotalCol', e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">Not mapped</option>
                    {workbook.columns.map((col) => (
                      <option key={col.colIndex} value={col.colIndex}>
                        {col.colLetter} — {col.combinedLabel}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">Question</th>
                      <th className="px-3 py-2.5 font-medium">Subpart a</th>
                      <th className="px-3 py-2.5 font-medium">Subpart b</th>
                      <th className="px-3 py-2.5 font-medium">Subpart c</th>
                      <th className="px-3 py-2.5 font-medium">Subpart d</th>
                      <th className="px-3 py-2.5 font-medium">Q Total</th>
                      <th className="px-3 py-2.5 font-medium">Choice Pair Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {QUESTION_NUMBERS.map((qNum) => {
                      const pairIdx = Math.ceil(qNum / 2);
                      const isFirstInPair = qNum % 2 === 1;
                      return (
                        <tr key={qNum} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                            Q{qNum}
                          </td>
                          {SUBPART_KEYS.map((sub) => {
                            const key = `${qNum}${sub}`;
                            return (
                              <td key={key} className="px-2 py-1.5">
                                <select
                                  aria-label={`Column for ${key}`}
                                  value={workbook.mapping.subparts[key] ?? ''}
                                  onChange={(e) => updateSubpartCol(key, e.target.value)}
                                  className="w-full min-w-[92px] rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                                >
                                  <option value="">—</option>
                                  {workbook.columns.map((col) => (
                                    <option key={col.colIndex} value={col.colIndex}>
                                      {col.colLetter}: {col.combinedLabel}
                                    </option>
                                  ))}
                                </select>
                              </td>
                            );
                          })}
                          <td className="px-2 py-1.5">
                            <select
                              aria-label={`Column for Q${qNum} Total`}
                              value={workbook.mapping.questionTotals[`Q${qNum}`] ?? ''}
                              onChange={(e) =>
                                updateQuestionTotalCol(`Q${qNum}`, e.target.value)
                              }
                              className="w-full min-w-[100px] rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                            >
                              <option value="">—</option>
                              {workbook.columns.map((col) => (
                                <option key={col.colIndex} value={col.colIndex}>
                                  {col.colLetter}: {col.combinedLabel}
                                </option>
                              ))}
                            </select>
                          </td>
                          {isFirstInPair ? (
                            <td rowSpan={2} className="px-2 py-1.5 align-middle border-l border-slate-100">
                              <div className="mb-1 text-[11px] font-medium text-slate-500">
                                Best of Q{qNum}/Q{qNum + 1}
                              </div>
                              <select
                                aria-label={`Column for Pair ${pairIdx} Total`}
                                value={workbook.mapping.pairTotals[`P${pairIdx}`] ?? ''}
                                onChange={(e) =>
                                  updatePairTotalCol(`P${pairIdx}`, e.target.value)
                                }
                                className="w-full min-w-[108px] rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                              >
                                <option value="">—</option>
                                {workbook.columns.map((col) => (
                                  <option key={col.colIndex} value={col.colIndex}>
                                    {col.colLetter}: {col.combinedLabel}
                                  </option>
                                ))}
                              </select>
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Student Roster Table */}
          <div className="px-5 py-4">
            <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Detected Student Roster
              </h3>
              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  placeholder="Search USN or name..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            {workbook.students.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                No student rows found below header row {workbook.headerRowIndex}. Try adjusting the Header Row number or USN column mapping.
              </p>
            ) : (
              <div className="max-h-[380px] overflow-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 w-20">Row</th>
                      <th className="px-4 py-2.5">USN</th>
                      <th className="px-4 py-2.5">Student Name</th>
                      <th className="px-4 py-2.5 text-right">Pre-filled Cells</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStudents.map((student) => (
                      <tr key={student.rowIndex} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2 font-mono text-xs text-slate-500 tabular-nums">
                          #{student.rowIndex}
                        </td>
                        <td className="px-4 py-2 font-mono font-medium text-slate-900">
                          {student.usn || '—'}
                        </td>
                        <td className="px-4 py-2 text-slate-700">
                          {student.name || '—'}
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-xs text-slate-500 tabular-nums">
                          {student.existingMarksCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

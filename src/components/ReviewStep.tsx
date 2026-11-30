import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  RotateCw,
  Search,
  Sparkles,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  findUsnSuggestions,
  normalizeUsn,
  SUBPART_KEYS,
  type ExcelStudentRow,
  type QuestionNumber,
  type ScannedBooklet,
  type SubpartKey,
} from '../types/markscan';

type ReviewFilter = 'all' | 'matched' | 'unmatched' | 'needs_review' | 'errors';

interface ReviewStepProps {
  booklets: ScannedBooklet[];
  selectedBookletId: string | null;
  students: ExcelStudentRow[];
  hasWorkbook: boolean;
  onSelectBooklet: (id: string) => void;
  onUpdateUsn: (id: string, newUsn: string, explicitRowIndex?: number | null) => void;
  onUpdateSubpart: (
    id: string,
    questionNumber: QuestionNumber,
    subpart: SubpartKey,
    value: number | null
  ) => void;
  onApplyHandwrittenTotal: (id: string, questionNumber: QuestionNumber) => void;
  onRescanBooklet: (id: string) => void;
  onGoToBooklets: () => void;
  onGoToExport: () => void;
}

export const ReviewStep: React.FC<ReviewStepProps> = ({
  booklets,
  selectedBookletId,
  students,
  hasWorkbook,
  onSelectBooklet,
  onUpdateUsn,
  onUpdateSubpart,
  onApplyHandwrittenTotal,
  onRescanBooklet,
  onGoToBooklets,
  onGoToExport,
}) => {
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [search, setSearch] = useState('');
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  const duplicateUsnSet = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of booklets) {
      if (b.status === 'ready' && b.usn) {
        const norm = normalizeUsn(b.usn);
        counts.set(norm, (counts.get(norm) ?? 0) + 1);
      }
    }
    const dups = new Set<string>();
    for (const [usn, count] of counts.entries()) {
      if (count > 1) dups.add(usn);
    }
    return dups;
  }, [booklets]);

  const counts = useMemo(() => {
    let matched = 0;
    let unmatched = 0;
    let needsReview = 0;
    let errors = 0;

    for (const b of booklets) {
      if (b.status === 'error') {
        errors++;
        continue;
      }
      if (b.status !== 'ready') continue;
      if (b.matchedRowIndex !== null) matched++;
      else unmatched++;

      const isDup = Boolean(b.usn && duplicateUsnSet.has(normalizeUsn(b.usn)));
      if (
        b.warnings.length > 0 ||
        !b.usn ||
        b.confidence === 'low' ||
        isDup
      ) {
        needsReview++;
      }
    }

    return {
      all: booklets.length,
      matched,
      unmatched,
      needsReview,
      errors,
    };
  }, [booklets, duplicateUsnSet]);

  const filteredBooklets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return booklets.filter((b) => {
      const isDup = Boolean(b.usn && duplicateUsnSet.has(normalizeUsn(b.usn)));
      const hasReviewFlag =
        b.status === 'ready' &&
        (b.warnings.length > 0 || !b.usn || b.confidence === 'low' || isDup);

      if (filter === 'matched' && (b.status !== 'ready' || b.matchedRowIndex === null)) {
        return false;
      }
      if (filter === 'unmatched' && (b.status !== 'ready' || b.matchedRowIndex !== null)) {
        return false;
      }
      if (filter === 'needs_review' && !hasReviewFlag) {
        return false;
      }
      if (filter === 'errors' && b.status !== 'error') {
        return false;
      }

      if (!q) return true;
      return (
        b.usn.toLowerCase().includes(q) ||
        b.fileName.toLowerCase().includes(q) ||
        (b.matchedStudentName ?? '').toLowerCase().includes(q)
      );
    });
  }, [booklets, filter, search, duplicateUsnSet]);

  const activeBooklet = useMemo(() => {
    if (filteredBooklets.length === 0) return null;
    const found = filteredBooklets.find((b) => b.id === selectedBookletId);
    return found ?? filteredBooklets[0];
  }, [filteredBooklets, selectedBookletId]);

  const activeIndex = activeBooklet
    ? filteredBooklets.findIndex((b) => b.id === activeBooklet.id)
    : -1;

  const suggestions = useMemo(() => {
    if (!activeBooklet || !hasWorkbook || activeBooklet.matchedRowIndex !== null) {
      return [];
    }
    return findUsnSuggestions(activeBooklet.usn || activeBooklet.rawUsn, students, 4);
  }, [activeBooklet, hasWorkbook, students]);

  if (booklets.length === 0) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
        <h1 className="font-display text-xl font-bold text-slate-900">
          No Booklet Photos Scanned Yet
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
          Upload your exam booklet photos in Step 02 and run OCR extraction to inspect marks, verify internal choice totals, and match students.
        </p>
        <button
          type="button"
          onClick={onGoToBooklets}
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 cursor-pointer"
        >
          Go to Booklet Photos
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </section>
    );
  }

  const activeIsDuplicate = Boolean(
    activeBooklet?.usn && duplicateUsnSet.has(normalizeUsn(activeBooklet.usn))
  );

  return (
    <section className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            03. Review Extracted Marks & Internal Choices
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Inspect each photo side-by-side with its Q1–Q8 table. Totals automatically count the higher score in each internal choice pair (Q1/Q2, Q3/Q4, Q5/Q6, Q7/Q8).
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToExport}
          disabled={counts.matched === 0 && counts.all === 0}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Proceed to Export
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'matched', label: `Matched (${counts.matched})` },
              { id: 'unmatched', label: `Unmatched (${counts.unmatched})` },
              { id: 'needs_review', label: `Needs Review (${counts.needsReview})` },
              { id: 'errors', label: `Errors (${counts.errors})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by USN, name, or photo..."
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Master-Detail Split Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left: Scanned Booklets List Table */}
        <div className="rounded-xl border border-slate-200 bg-white lg:col-span-5">
          <div className="max-h-[760px] overflow-auto">
            {filteredBooklets.length === 0 ? (
              <div className="px-4 py-12 text-center text-sm text-slate-500">
                No booklets match the current filter.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5 font-medium">Student / File</th>
                    <th className="px-2 py-2.5 text-right font-medium">Pairs (1–4)</th>
                    <th className="px-3 py-2.5 text-right font-medium">Total</th>
                    <th className="px-3.5 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredBooklets.map((b) => {
                    const isSelected = activeBooklet?.id === b.id;
                    const isDup = Boolean(
                      b.usn && duplicateUsnSet.has(normalizeUsn(b.usn))
                    );
                    const hasWarn =
                      b.warnings.length > 0 || !b.usn || b.confidence === 'low' || isDup;

                    return (
                      <tr
                        key={b.id}
                        onClick={() => {
                          onSelectBooklet(b.id);
                          setZoom(1);
                          setRotation(0);
                        }}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-blue-50/80' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="px-3.5 py-2.5">
                          <div className="font-mono text-xs font-semibold text-slate-900">
                            {b.usn || '(No USN)'}
                          </div>
                          <div className="mt-0.5 max-w-[160px] truncate text-[11px] text-slate-500">
                            {b.matchedStudentName || b.fileName}
                          </div>
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                          {b.status === 'ready'
                            ? b.pairSummaries.map((p) => p.countedTotal).join(' / ')
                            : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums">
                          {b.status === 'ready' ? b.grandTotal : '—'}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          {b.status === 'error' && (
                            <span className="inline-flex items-center gap-1 font-medium text-red-600">
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              Error
                            </span>
                          )}
                          {b.status === 'pending' && (
                            <span className="text-slate-500">Pending</span>
                          )}
                          {b.status === 'scanning' && (
                            <span className="text-blue-600 font-medium">Scanning</span>
                          )}
                          {b.status === 'ready' && isDup && (
                            <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                              Duplicate
                            </span>
                          )}
                          {b.status === 'ready' && !isDup && b.matchedRowIndex === null && (
                            <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                              {hasWorkbook ? 'Unmatched' : 'No Excel'}
                            </span>
                          )}
                          {b.status === 'ready' &&
                            !isDup &&
                            b.matchedRowIndex !== null &&
                            hasWarn && (
                              <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                Review
                              </span>
                            )}
                          {b.status === 'ready' &&
                            !isDup &&
                            b.matchedRowIndex !== null &&
                            !hasWarn && (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Matched
                              </span>
                            )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Right: Side-by-Side Photo & Marks Inspector */}
        <div className="rounded-xl border border-slate-200 bg-white lg:col-span-7">
          {!activeBooklet ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Select a booklet from the table to inspect and edit its extracted marks.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {/* Inspector Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <span className="truncate">{activeBooklet.fileName}</span>
                    <span className="text-xs font-normal text-slate-400 tabular-nums">
                      ({activeIndex + 1} of {filteredBooklets.length})
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    OCR Confidence: {activeBooklet.confidence}
                    {activeBooklet.isEdited ? ' · Manually edited' : ''}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={activeIndex <= 0}
                    onClick={() => {
                      if (activeIndex > 0) {
                        onSelectBooklet(filteredBooklets[activeIndex - 1].id);
                        setZoom(1);
                        setRotation(0);
                      }
                    }}
                    aria-label="Previous booklet"
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={activeIndex >= filteredBooklets.length - 1}
                    onClick={() => {
                      if (activeIndex < filteredBooklets.length - 1) {
                        onSelectBooklet(filteredBooklets[activeIndex + 1].id);
                        setZoom(1);
                        setRotation(0);
                      }
                    }}
                    aria-label="Next booklet"
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRescanBooklet(activeBooklet.id)}
                    disabled={activeBooklet.status === 'scanning'}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${
                        activeBooklet.status === 'scanning' ? 'animate-spin' : ''
                      }`}
                      aria-hidden="true"
                    />
                    Re-scan
                  </button>
                </div>
              </div>

              {/* Photo Viewer */}
              <div className="bg-slate-950/95 p-3">
                <div className="mb-2 flex items-center justify-between text-xs text-slate-300">
                  <span>Booklet Photo Verification</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                      aria-label="Zoom out"
                      className="rounded bg-slate-800 p-1.5 text-slate-200 hover:bg-slate-700 cursor-pointer"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-11 text-center font-mono text-[11px] tabular-nums">
                      {Math.round(zoom * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                      aria-label="Zoom in"
                      className="rounded bg-slate-800 p-1.5 text-slate-200 hover:bg-slate-700 cursor-pointer"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRotation((r) => (r + 90) % 360)}
                      aria-label="Rotate 90 degrees"
                      className="ml-1 inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1.5 text-[11px] text-slate-200 hover:bg-slate-700 cursor-pointer"
                    >
                      <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Rotate
                    </button>
                  </div>
                </div>
                <div className="max-h-[300px] overflow-auto rounded-lg bg-slate-900 flex items-center justify-center p-2">
                  <img
                    src={activeBooklet.previewUrl}
                    alt={`Booklet photo ${activeBooklet.fileName}`}
                    referrerPolicy="no-referrer"
                    style={{
                      transform: `scale(${zoom}) rotate(${rotation}deg)`,
                      transformOrigin: 'center center',
                    }}
                    className="max-h-[270px] object-contain transition-transform duration-150"
                  />
                </div>
              </div>

              {/* USN & Roster Matching */}
              <div className="px-5 py-4 space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="block text-xs font-medium text-slate-600">
                      Extracted USN (Editable)
                    </span>
                    <input
                      type="text"
                      value={activeBooklet.usn}
                      onChange={(e) =>
                        onUpdateUsn(activeBooklet.id, e.target.value.toUpperCase())
                      }
                      placeholder="Enter USN..."
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm font-semibold uppercase text-slate-900 focus:border-blue-500 focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="block text-xs font-medium text-slate-600">
                      Matched Excel Roster Row
                    </span>
                    {hasWorkbook ? (
                      <select
                        value={activeBooklet.matchedRowIndex ?? ''}
                        onChange={(e) => {
                          const rowIdx = e.target.value ? Number(e.target.value) : null;
                          const student = students.find((s) => s.rowIndex === rowIdx);
                          if (student) {
                            onUpdateUsn(
                              activeBooklet.id,
                              student.usn,
                              student.rowIndex
                            );
                          } else {
                            onUpdateUsn(activeBooklet.id, activeBooklet.usn, null);
                          }
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      >
                        <option value="">Unmatched (Select student manually)</option>
                        {students.map((s) => (
                          <option key={s.rowIndex} value={s.rowIndex}>
                            {s.usn} — {s.name || `Row ${s.rowIndex}`}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500">
                        Upload an Excel workbook to match USNs
                      </div>
                    )}
                  </label>
                </div>

                {/* Smart Fuzzy Suggestions */}
                {suggestions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <span className="font-medium text-slate-700">Closest matches in Excel:</span>
                    {suggestions.map((s) => (
                      <button
                        key={s.rowIndex}
                        type="button"
                        onClick={() =>
                          onUpdateUsn(activeBooklet.id, s.usn, s.rowIndex)
                        }
                        className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 font-mono text-xs font-medium text-blue-700 hover:bg-blue-100 cursor-pointer"
                      >
                        {s.usn} {s.name ? `· ${s.name}` : ''}
                      </button>
                    ))}
                  </div>
                )}

                {/* Warnings / Duplicate alerts */}
                {(activeBooklet.warnings.length > 0 || activeIsDuplicate || activeBooklet.status === 'error') && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 space-y-1">
                    {activeBooklet.status === 'error' && (
                      <div className="font-medium text-red-700">
                        Scan Error: {activeBooklet.errorMessage}
                      </div>
                    )}
                    {activeIsDuplicate && (
                      <div className="font-medium">
                        Duplicate USN detected: Multiple booklet photos share USN {activeBooklet.usn}.
                      </div>
                    )}
                    {activeBooklet.warnings.map((warn, idx) => (
                      <div key={idx}>{warn}</div>
                    ))}
                  </div>
                )}
              </div>

              {/* Question-wise Editable Marks Table */}
              {activeBooklet.status === 'ready' && (
                <div className="px-5 py-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Question-Wise Marks (Q1–Q8) & Internal Choice
                    </h3>
                    <div className="text-sm text-slate-600 tabular-nums">
                      Grand Total:{' '}
                      <span className="font-mono text-base font-bold text-slate-900">
                        {activeBooklet.grandTotal}
                      </span>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 font-medium">Q#</th>
                          {SUBPART_KEYS.map((sub) => (
                            <th key={sub} className="px-2 py-2 text-center font-medium">
                              {sub}
                            </th>
                          ))}
                          <th className="px-2.5 py-2 text-right font-medium">Calc Total</th>
                          <th className="px-2.5 py-2 text-right font-medium">Booklet Total</th>
                          <th className="px-3 py-2 font-medium">Internal Choice</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeBooklet.questions.map((q) => {
                          const pairIdx = Math.ceil(q.questionNumber / 2) - 1;
                          const pair = activeBooklet.pairSummaries[pairIdx];
                          const isCounted = pair?.countedQuestion === q.questionNumber;
                          const isDiscardedAttempt =
                            pair?.bothAttempted && !isCounted;

                          return (
                            <tr
                              key={q.questionNumber}
                              className={
                                q.hasMismatch
                                  ? 'bg-amber-50/60'
                                  : isCounted
                                  ? 'bg-white'
                                  : 'bg-slate-50/40'
                              }
                            >
                              <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                                Q{q.questionNumber}
                              </td>
                              {SUBPART_KEYS.map((sub) => {
                                const val = q.subparts[sub];
                                return (
                                  <td key={sub} className="px-1.5 py-1.5 text-center">
                                    <input
                                      type="number"
                                      step="0.5"
                                      min="0"
                                      aria-label={`Q${q.questionNumber}${sub}`}
                                      value={val === null ? '' : val}
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        if (raw === '') {
                                          onUpdateSubpart(
                                            activeBooklet.id,
                                            q.questionNumber,
                                            sub,
                                            null
                                          );
                                        } else {
                                          const num = Number(raw);
                                          if (Number.isFinite(num) && num >= 0) {
                                            onUpdateSubpart(
                                              activeBooklet.id,
                                              q.questionNumber,
                                              sub,
                                              num
                                            );
                                          }
                                        }
                                      }}
                                      placeholder="—"
                                      className="w-14 rounded border border-slate-200 bg-white px-1.5 py-1 text-center font-mono text-xs text-slate-900 tabular-nums placeholder:text-slate-300 focus:border-blue-500 focus:outline-none"
                                    />
                                  </td>
                                );
                              })}
                              <td className="px-2.5 py-2 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                                {q.attempted ? q.calculatedTotal : '—'}
                              </td>
                              <td className="px-2.5 py-2 text-right font-mono text-xs tabular-nums">
                                {q.handwrittenTotal !== null ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <span
                                      className={
                                        q.hasMismatch
                                          ? 'font-semibold text-amber-700'
                                          : 'text-slate-500'
                                      }
                                    >
                                      {q.handwrittenTotal}
                                    </span>
                                    {q.hasMismatch && !q.attempted && (
                                      <button
                                        type="button"
                                        title="Copy booklet total into subpart a"
                                        onClick={() =>
                                          onApplyHandwrittenTotal(
                                            activeBooklet.id,
                                            q.questionNumber
                                          )
                                        }
                                        className="rounded border border-amber-300 bg-white px-1.5 py-0.5 text-[10px] font-sans font-medium text-amber-800 hover:bg-amber-100 cursor-pointer"
                                      >
                                        <Sparkles className="inline h-2.5 w-2.5 mr-0.5" />
                                        Apply
                                      </button>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap text-xs">
                                {isCounted ? (
                                  <span className="font-medium text-emerald-700 tabular-nums">
                                    Counted ({pair.label}: {pair.countedTotal})
                                  </span>
                                ) : isDiscardedAttempt ? (
                                  <span className="text-slate-500">
                                    Not counted (lower in {pair.label})
                                  </span>
                                ) : (
                                  <span className="text-slate-400">Not attempted</span>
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
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

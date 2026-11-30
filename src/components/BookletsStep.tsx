import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FolderOpen,
  ImagePlus,
  Loader2,
  RotateCcw,
  ScanLine,
  Square,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { ScannedBooklet } from '../types/markscan';

interface BookletsStepProps {
  booklets: ScannedBooklet[];
  isScanning: boolean;
  scanProgress: { completed: number; total: number };
  onAddPhotos: (files: FileList | File[]) => void;
  onRemovePhoto: (id: string) => void;
  onClearAll: () => void;
  onProcessPending: () => void;
  onRetryFailed: () => void;
  onCancelScan: () => void;
  onInspectBooklet: (id: string) => void;
  onGoToReview: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const BookletsStep: React.FC<BookletsStepProps> = ({
  booklets,
  isScanning,
  scanProgress,
  onAddPhotos,
  onRemovePhoto,
  onClearAll,
  onProcessPending,
  onRetryFailed,
  onCancelScan,
  onInspectBooklet,
  onGoToReview,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const pendingCount = booklets.filter((b) => b.status === 'pending').length;
  const readyCount = booklets.filter((b) => b.status === 'ready').length;
  const errorCount = booklets.filter((b) => b.status === 'error').length;

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddPhotos(e.dataTransfer.files);
    }
  };

  const progressPct =
    scanProgress.total > 0
      ? Math.round((scanProgress.completed / scanProgress.total) * 100)
      : 0;

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            02. Exam Booklet Photos
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Add any number of handwritten exam booklet cover photos. MarkScan queues them in parallel batches and extracts USNs plus Q1–Q8 subpart marks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ImagePlus className="h-4 w-4 text-slate-500" aria-hidden="true" />
            Add Photos
          </button>

          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderOpen className="h-4 w-4 text-slate-500" aria-hidden="true" />
            Select Folder
          </button>

          {isScanning ? (
            <button
              type="button"
              onClick={onCancelScan}
              className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              Stop Scanning
            </button>
          ) : (
            <button
              type="button"
              disabled={pendingCount === 0}
              onClick={onProcessPending}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <ScanLine className="h-4 w-4" aria-hidden="true" />
              {pendingCount > 0
                ? `Process ${pendingCount} Photo${pendingCount === 1 ? '' : 's'}`
                : 'All Photos Processed'}
            </button>
          )}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        className="sr-only"
        onChange={(e) => {
          if (e.target.files) onAddPhotos(e.target.files);
          e.target.value = '';
        }}
      />

      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        className="sr-only"
        onChange={(e) => {
          if (e.target.files) onAddPhotos(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
          isDragging
            ? 'border-blue-500 bg-blue-50/60'
            : 'border-slate-300 bg-white hover:border-slate-400'
        }`}
      >
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
          <ImagePlus className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 className="mt-3 font-display text-base font-semibold text-slate-900">
          Drop booklet photos or a folder here
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Supports JPG, PNG, WEBP, and HEIC photos of handwritten marks tables. Queue 10, 50, or 200+ booklets at once.
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 cursor-pointer"
          >
            Browse Photos
          </button>
          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
          >
            Browse Folder
          </button>
        </div>
      </div>

      {/* Queue Status & Batch Progress */}
      {booklets.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-600 tabular-nums">
              <span className="font-medium text-slate-900">
                {booklets.length} photo{booklets.length === 1 ? '' : 's'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{readyCount} scanned</span>
              <span aria-hidden="true">·</span>
              <span>{pendingCount} pending</span>
              {errorCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-red-600">{errorCount} failed</span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {errorCount > 0 && !isScanning && (
                <button
                  type="button"
                  onClick={onRetryFailed}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry Failed ({errorCount})
                </button>
              )}

              {readyCount > 0 && (
                <button
                  type="button"
                  onClick={onGoToReview}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Review Extracted Marks
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                disabled={isScanning}
                onClick={onClearAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-red-600 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear Queue
              </button>
            </div>
          </div>

          {isScanning && (
            <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-3">
              <div className="mb-1.5 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                <span className="font-medium text-slate-800">
                  Scanning handwritten tables... ({scanProgress.completed} of {scanProgress.total})
                </span>
                <span className="font-mono">{progressPct}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full bg-blue-600 transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Photo Thumbnail Grid */}
          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
            {booklets.map((item) => {
              const hasIssues =
                item.status === 'ready' &&
                (item.warnings.length > 0 || !item.usn || item.confidence === 'low');

              return (
                <div
                  key={item.id}
                  className="group flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white transition-colors hover:border-slate-300"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                    <img
                      src={item.previewUrl}
                      alt={`Exam booklet ${item.fileName}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      disabled={item.status === 'scanning'}
                      onClick={() => onRemovePhoto(item.id)}
                      aria-label={`Remove ${item.fileName}`}
                      className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-md bg-slate-900/75 text-white opacity-90 transition-opacity hover:bg-slate-900 disabled:opacity-40 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-3">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-medium text-slate-900">
                          {item.fileName}
                        </p>
                        <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                          {formatBytes(item.fileSize)}
                        </span>
                      </div>

                      <div className="mt-2 flex items-center gap-1.5 text-xs">
                        {item.status === 'pending' && (
                          <span className="text-slate-500">Queued for OCR</span>
                        )}
                        {item.status === 'scanning' && (
                          <span className="inline-flex items-center gap-1.5 font-medium text-blue-600">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            Extracting marks...
                          </span>
                        )}
                        {item.status === 'error' && (
                          <span className="inline-flex items-start gap-1.5 text-red-600">
                            <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="line-clamp-2">{item.errorMessage || 'Scan failed'}</span>
                          </span>
                        )}
                        {item.status === 'ready' && !hasIssues && (
                          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="font-mono">{item.usn}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{item.grandTotal} pts</span>
                          </span>
                        )}
                        {item.status === 'ready' && hasIssues && (
                          <span className="inline-flex items-center gap-1.5 font-medium text-amber-700">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>{item.usn ? `${item.usn} · Check` : 'Missing USN'}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {item.status === 'ready' && (
                      <button
                        type="button"
                        onClick={() => onInspectBooklet(item.id)}
                        className="mt-3 w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 cursor-pointer"
                      >
                        Inspect & Edit
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};

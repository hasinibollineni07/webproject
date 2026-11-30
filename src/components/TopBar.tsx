import React from 'react';
import { Download, Loader2, ScanLine, Upload } from 'lucide-react';

export type WorkspaceStep = 'workbook' | 'booklets' | 'review' | 'export';

interface TopBarProps {
  activeStep: WorkspaceStep;
  onSelectStep: (step: WorkspaceStep) => void;
  hasWorkbook: boolean;
  readyBookletsCount: number;
  pendingBookletsCount: number;
  isScanning: boolean;
  isExporting: boolean;
  onTriggerProcess: () => void;
  onTriggerExport: () => void;
  onTriggerUploadWorkbook: () => void;
}

const NAV_ITEMS: Array<{ id: WorkspaceStep; label: string }> = [
  { id: 'workbook', label: 'Workbook' },
  { id: 'booklets', label: 'Booklets' },
  { id: 'review', label: 'Review' },
  { id: 'export', label: 'Export' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeStep,
  onSelectStep,
  hasWorkbook,
  readyBookletsCount,
  pendingBookletsCount,
  isScanning,
  isExporting,
  onTriggerProcess,
  onTriggerExport,
  onTriggerUploadWorkbook,
}) => {
  const renderPrimaryAction = () => {
    if (!hasWorkbook) {
      return (
        <button
          type="button"
          onClick={onTriggerUploadWorkbook}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          Upload Excel
        </button>
      );
    }

    if (pendingBookletsCount > 0 || isScanning) {
      return (
        <button
          type="button"
          onClick={onTriggerProcess}
          disabled={isScanning}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isScanning ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <ScanLine className="h-4 w-4" aria-hidden="true" />
          )}
          {isScanning ? 'Scanning...' : `Process ${pendingBookletsCount} Photos`}
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={onTriggerExport}
        disabled={readyBookletsCount === 0 || isExporting}
        className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
      >
        {isExporting ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Download className="h-4 w-4" aria-hidden="true" />
        )}
        {isExporting ? 'Exporting...' : 'Download Excel'}
      </button>
    );
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => onSelectStep('workbook')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 rounded"
        >
          MarkScan
        </button>

        <nav
          aria-label="Workflow sections"
          className="hidden md:flex items-center gap-7"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeStep === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectStep(item.id)}
                className={`relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  isActive
                    ? 'text-blue-600'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          {renderPrimaryAction()}
        </div>
      </div>
    </header>
  );
};

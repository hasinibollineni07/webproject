import React from 'react';
import { Check } from 'lucide-react';
import type { WorkspaceStep } from './TopBar';

interface WorkflowStepperProps {
  activeStep: WorkspaceStep;
  onSelectStep: (step: WorkspaceStep) => void;
  hasWorkbook: boolean;
  totalPhotos: number;
  readyCount: number;
  matchedCount: number;
}

export const WorkflowStepper: React.FC<WorkflowStepperProps> = ({
  activeStep,
  onSelectStep,
  hasWorkbook,
  totalPhotos,
  readyCount,
  matchedCount,
}) => {
  const steps: Array<{
    id: WorkspaceStep;
    number: string;
    title: string;
    meta: string;
    done: boolean;
  }> = [
    {
      id: 'workbook',
      number: '01',
      title: 'Upload Excel',
      meta: hasWorkbook ? 'Workbook loaded' : 'Select .xlsx sheet',
      done: hasWorkbook,
    },
    {
      id: 'booklets',
      number: '02',
      title: 'Upload Booklet Photos',
      meta:
        totalPhotos > 0
          ? `${totalPhotos} photo${totalPhotos === 1 ? '' : 's'} added`
          : 'Any number of photos',
      done: totalPhotos > 0 && readyCount === totalPhotos,
    },
    {
      id: 'review',
      number: '03',
      title: 'Process & Review',
      meta:
        readyCount > 0
          ? `${matchedCount} of ${readyCount} matched`
          : 'OCR & choice totals',
      done: readyCount > 0 && matchedCount > 0,
    },
    {
      id: 'export',
      number: '04',
      title: 'Download Excel',
      meta:
        matchedCount > 0
          ? `${matchedCount} row${matchedCount === 1 ? '' : 's'} ready`
          : 'Export completed sheet',
      done: false,
    },
  ];

  return (
    <div className="border-b border-slate-200 bg-white">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <ol className="grid grid-cols-2 divide-y divide-slate-200 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          {steps.map((step) => {
            const isActive = activeStep === step.id;
            return (
              <li key={step.id}>
                <button
                  type="button"
                  onClick={() => onSelectStep(step.id)}
                  className={`flex w-full items-center gap-3 px-3 py-3.5 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-600 ${
                    isActive
                      ? 'bg-slate-50/90'
                      : 'hover:bg-slate-50/60'
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md font-mono text-xs font-semibold tabular-nums ${
                      step.done
                        ? 'bg-emerald-600 text-white'
                        : isActive
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {step.done ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      step.number
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block truncate text-sm font-medium ${
                        isActive ? 'text-slate-900' : 'text-slate-700'
                      }`}
                    >
                      {step.title}
                    </span>
                    <span className="block truncate text-xs text-slate-500 tabular-nums">
                      {step.meta}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
};

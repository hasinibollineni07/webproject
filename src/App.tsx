import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookletsStep } from './components/BookletsStep';
import { ExportStep } from './components/ExportStep';
import { ReviewStep } from './components/ReviewStep';
import { TopBar, type WorkspaceStep } from './components/TopBar';
import { WorkbookStep } from './components/WorkbookStep';
import { WorkflowStepper } from './components/WorkflowStepper';
import {
  createEmptyQuestions,
  normalizeUsn,
  recalculateQuestionsAndPairs,
  type ExcelColumnMapping,
  type ExcelStudentRow,
  type ExcelWorkbookSummary,
  type ExportOptions,
  type QuestionNumber,
  type ScannedBooklet,
  type SubpartKey,
} from './types/markscan';
import {
  exportUpdatedWorkbookClient,
  inspectWorkbookClient,
  triggerXlsxDownload,
} from './utils/clientExcelService';
import { prepareBookletImage } from './utils/imagePrep';

const SCAN_CONCURRENCY = 2;

function matchStudentByUsn(
  usn: string,
  students: ExcelStudentRow[]
): ExcelStudentRow | null {
  const norm = normalizeUsn(usn);
  if (!norm || students.length === 0) return null;
  return students.find((s) => s.normalizedUsn === norm) ?? null;
}

export default function App() {
  const [activeStep, setActiveStep] = useState<WorkspaceStep>('workbook');

  // Step 1: Excel workbook state
  const [workbookFile, setWorkbookFile] = useState<File | null>(null);
  const [workbook, setWorkbook] = useState<ExcelWorkbookSummary | null>(null);
  const [isInspectingWorkbook, setIsInspectingWorkbook] = useState(false);
  const [workbookError, setWorkbookError] = useState<string | null>(null);
  const workbookInputRef = useRef<HTMLInputElement | null>(null);

  // Step 2 & 3: Booklet photos & OCR results state
  const [booklets, setBooklets] = useState<ScannedBooklet[]>([]);
  const fileMapRef = useRef<Map<string, File>>(new Map());
  const abortControllerRef = useRef<AbortController | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState({ completed: 0, total: 0 });
  const [selectedBookletId, setSelectedBookletId] = useState<string | null>(null);

  // Step 4: Export state
  const [exportOptions, setExportOptions] = useState<ExportOptions>({
    preserveFormulas: true,
    includeUnmatchedSheet: true,
    blankForUnattempted: true,
  });
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState(false);

  // Clean up object URLs on unmount
  useEffect(() => {
    const urlsToRevoke = () => booklets.map((b) => b.previewUrl);
    return () => {
      for (const url of urlsToRevoke()) {
        URL.revokeObjectURL(url);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-match booklets whenever workbook students update
  const rematchBookletsWithRoster = useCallback(
    (students: ExcelStudentRow[]) => {
      setBooklets((prev) =>
        prev.map((b) => {
          if (b.status !== 'ready') return b;
          const match = matchStudentByUsn(b.usn, students);
          return {
            ...b,
            matchedRowIndex: match ? match.rowIndex : null,
            matchedStudentName: match ? match.name : null,
          };
        })
      );
    },
    []
  );

  const inspectExcelFile = useCallback(
    async (
      file: File,
      sheetName?: string,
      headerRowIndex?: number,
      usnColOverride?: number | null,
      nameColOverride?: number | null
    ) => {
      setIsInspectingWorkbook(true);
      setWorkbookError(null);
      setExportSuccess(false);

      try {
        const buffer = await file.arrayBuffer();
        const summary = await inspectWorkbookClient(
          buffer,
          file.name,
          sheetName,
          headerRowIndex,
          usnColOverride,
          nameColOverride
        );
        setWorkbookFile(file);
        setWorkbook(summary);
        rematchBookletsWithRoster(summary.students);
      } catch (err) {
        setWorkbookError(
          err instanceof Error ? err.message : 'Unable to parse Excel file.'
        );
      } finally {
        setIsInspectingWorkbook(false);
      }
    },
    [rematchBookletsWithRoster]
  );

  const handleUploadWorkbook = useCallback(
    (file: File) => {
      inspectExcelFile(file);
    },
    [inspectExcelFile]
  );

  const handleReinspectWorkbook = useCallback(
    (sheetName: string, headerRowIndex?: number) => {
      if (!workbookFile) return;
      inspectExcelFile(workbookFile, sheetName, headerRowIndex);
    },
    [workbookFile, inspectExcelFile]
  );

  const handleUpdateMapping = useCallback(
    (newMapping: ExcelColumnMapping) => {
      if (!workbook) return;
      const usnChanged = newMapping.usnCol !== workbook.mapping.usnCol;
      const nameChanged = newMapping.nameCol !== workbook.mapping.nameCol;

      setWorkbook((prev) => (prev ? { ...prev, mapping: newMapping } : prev));
      setExportSuccess(false);

      if ((usnChanged || nameChanged) && workbookFile) {
        inspectExcelFile(
          workbookFile,
          workbook.selectedSheet,
          workbook.headerRowIndex,
          newMapping.usnCol,
          newMapping.nameCol
        ).then(() => {
          // Keep user's custom subpart/total mappings if they had edited any
          setWorkbook((prev) =>
            prev
              ? {
                  ...prev,
                  mapping: {
                    ...newMapping,
                    usnCol: newMapping.usnCol,
                    nameCol: newMapping.nameCol,
                  },
                }
              : prev
          );
        });
      }
    },
    [workbook, workbookFile, inspectExcelFile]
  );

  const handleAddPhotos = useCallback((files: FileList | File[]) => {
    const validFiles = Array.from(files).filter((file) => {
      const type = file.type.toLowerCase();
      const ext = file.name.toLowerCase();
      return (
        type.startsWith('image/') ||
        ext.endsWith('.jpg') ||
        ext.endsWith('.jpeg') ||
        ext.endsWith('.png') ||
        ext.endsWith('.webp') ||
        ext.endsWith('.heic') ||
        ext.endsWith('.heif')
      );
    });

    if (validFiles.length === 0) return;

    const newBooklets: ScannedBooklet[] = validFiles.map((file) => {
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

      fileMapRef.current.set(id, file);
      const previewUrl = URL.createObjectURL(file);

      return {
        id,
        fileName: file.name,
        fileSize: file.size,
        previewUrl,
        status: 'pending',
        usn: '',
        rawUsn: '',
        studentNameOnBooklet: '',
        questions: createEmptyQuestions(),
        pairSummaries: [
          {
            pairIndex: 1,
            label: 'Q1 / Q2',
            leftQ: 1,
            rightQ: 2,
            leftTotal: 0,
            rightTotal: 0,
            leftAttempted: false,
            rightAttempted: false,
            countedQuestion: null,
            countedTotal: 0,
            bothAttempted: false,
          },
          {
            pairIndex: 2,
            label: 'Q3 / Q4',
            leftQ: 3,
            rightQ: 4,
            leftTotal: 0,
            rightTotal: 0,
            leftAttempted: false,
            rightAttempted: false,
            countedQuestion: null,
            countedTotal: 0,
            bothAttempted: false,
          },
          {
            pairIndex: 3,
            label: 'Q5 / Q6',
            leftQ: 5,
            rightQ: 6,
            leftTotal: 0,
            rightTotal: 0,
            leftAttempted: false,
            rightAttempted: false,
            countedQuestion: null,
            countedTotal: 0,
            bothAttempted: false,
          },
          {
            pairIndex: 4,
            label: 'Q7 / Q8',
            leftQ: 7,
            rightQ: 8,
            leftTotal: 0,
            rightTotal: 0,
            leftAttempted: false,
            rightAttempted: false,
            countedQuestion: null,
            countedTotal: 0,
            bothAttempted: false,
          },
        ],
        grandTotal: 0,
        handwrittenGrandTotal: null,
        confidence: 'medium',
        warnings: [],
        matchedRowIndex: null,
        matchedStudentName: null,
        isEdited: false,
      };
    });

    setBooklets((prev) => [...prev, ...newBooklets]);
    setExportSuccess(false);
  }, []);

  const handleRemovePhoto = useCallback(
    (id: string) => {
      setBooklets((prev) => {
        const target = prev.find((b) => b.id === id);
        if (target) {
          URL.revokeObjectURL(target.previewUrl);
        }
        fileMapRef.current.delete(id);
        return prev.filter((b) => b.id !== id);
      });
      if (selectedBookletId === id) {
        setSelectedBookletId(null);
      }
      setExportSuccess(false);
    },
    [selectedBookletId]
  );

  const handleClearAllPhotos = useCallback(() => {
    setBooklets((prev) => {
      for (const item of prev) {
        URL.revokeObjectURL(item.previewUrl);
      }
      return [];
    });
    fileMapRef.current.clear();
    setSelectedBookletId(null);
    setExportSuccess(false);
  }, []);

  const scanIds = useCallback(
    async (targetIds: string[]) => {
      if (targetIds.length === 0 || isScanning) return;

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsScanning(true);
      setScanProgress({ completed: 0, total: targetIds.length });
      setExportSuccess(false);

      const describeNonJsonResponse = (res: Response, rawText: string) => {
        const contentType = res.headers.get('content-type') || 'unknown';
        const titleMatch = rawText.match(/<title[^>]*>([^<]+)<\/title>/i);
        const snippet = titleMatch
          ? titleMatch[1].trim()
          : rawText.replace(/\s+/g, ' ').trim().slice(0, 120);
        if (
          res.redirected ||
          /sign in|accounts\.google|action required to load your app|security cookie|grant permission/i.test(
            rawText
          )
        ) {
          return 'Browser blocked the preview security cookie needed for OCR. Open the app in a new tab (or allow cookies for this preview), then retry.';
        }
        return `Unexpected response from server (HTTP ${res.status}, ${contentType}${
          snippet ? `: "${snippet}"` : ''
        }).`;
      };

      // Pre-flight check to wake backend / verify API routing before sending images
      let preflightError: string | null = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        if (controller.signal.aborted) break;
        try {
          const healthRes = await fetch('/api/health', {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            signal: controller.signal,
          });
          const healthText = await healthRes.text();
          let healthJson: { ok?: boolean } | null = null;
          try {
            healthJson = JSON.parse(healthText);
          } catch {
            preflightError = describeNonJsonResponse(healthRes, healthText);
            if (attempt === 0) {
              await new Promise((resolve) => setTimeout(resolve, 1200));
              continue;
            }
            break;
          }
          if (healthRes.ok && healthJson?.ok) {
            preflightError = null;
            break;
          }
          preflightError = `Scan server health check failed (HTTP ${healthRes.status}).`;
        } catch (err) {
          if (controller.signal.aborted) break;
          preflightError =
            err instanceof Error ? err.message : 'Unable to reach scan server.';
          if (attempt === 0) {
            await new Promise((resolve) => setTimeout(resolve, 1200));
          }
        }
      }

      if (preflightError && !controller.signal.aborted) {
        setBooklets((prev) =>
          prev.map((b) =>
            targetIds.includes(b.id)
              ? {
                  ...b,
                  status: 'error',
                  errorMessage: `Scan server unreachable (${preflightError}). Please refresh the page and retry.`,
                }
              : b
          )
        );
        setScanProgress({ completed: targetIds.length, total: targetIds.length });
        setIsScanning(false);
        abortControllerRef.current = null;
        return;
      }

      const studentsSnapshot = workbook?.students ?? [];
      let cursor = 0;
      let completedCount = 0;

      const worker = async () => {
        while (cursor < targetIds.length) {
          if (controller.signal.aborted) break;
          const idx = cursor++;
          const id = targetIds[idx];
          const file = fileMapRef.current.get(id);
          if (!file) {
            completedCount++;
            setScanProgress({ completed: completedCount, total: targetIds.length });
            continue;
          }

          setBooklets((prev) =>
            prev.map((b) =>
              b.id === id
                ? { ...b, status: 'scanning', errorMessage: undefined }
                : b
            )
          );

          try {
            const preparedFile = await prepareBookletImage(file);

            const sendScanRequest = async () => {
              const formData = new FormData();
              formData.append('image', preparedFile);
              return fetch('/api/ocr/scan', {
                method: 'POST',
                body: formData,
                credentials: 'same-origin',
                signal: controller.signal,
              });
            };

            let res: Response | null = null;
            let rawText = '';
            let data: Record<string, any> | null = null;
            let lastErr: Error | null = null;

            for (let attempt = 0; attempt < 3; attempt++) {
              if (controller.signal.aborted) break;
              try {
                res = await sendScanRequest();
                rawText = await res.text();
                try {
                  data = rawText ? JSON.parse(rawText) : {};
                  lastErr = null;
                  break;
                } catch {
                  const isTransientGateway =
                    res.status === 502 ||
                    res.status === 503 ||
                    res.status === 504 ||
                    /text\/html/i.test(res.headers.get('content-type') || '');
                  lastErr = new Error(
                    res.status === 413
                      ? 'Booklet photo is too large for the server. Try a smaller image.'
                      : describeNonJsonResponse(res, rawText)
                  );
                  if (!isTransientGateway || attempt === 2) {
                    throw lastErr;
                  }
                }
              } catch (err) {
                if (controller.signal.aborted) throw err;
                lastErr = err instanceof Error ? err : new Error('OCR scan failed.');
                const isRetryable =
                  err instanceof TypeError ||
                  /failed to fetch|load failed|networkerror|unexpected response/i.test(
                    lastErr.message
                  );
                if (!isRetryable || attempt === 2) {
                  throw lastErr;
                }
              }
              await new Promise((resolve) =>
                setTimeout(resolve, 1000 * (attempt + 1))
              );
            }

            if (lastErr) throw lastErr;
            if (!res || !data) {
              throw new Error('No response received from scan server.');
            }

            if (!res.ok) {
              throw new Error(data.error || `OCR scan failed (${res.status}).`);
            }

            const matched = matchStudentByUsn(data.usn, studentsSnapshot);

            setBooklets((prev) =>
              prev.map((b) =>
                b.id === id
                  ? {
                      ...b,
                      status: 'ready',
                      errorMessage: undefined,
                      usn: data.usn,
                      rawUsn: data.rawUsn,
                      studentNameOnBooklet: data.studentNameOnBooklet,
                      questions: data.questions,
                      pairSummaries: data.pairSummaries,
                      grandTotal: data.grandTotal,
                      handwrittenGrandTotal: data.handwrittenGrandTotal,
                      confidence: data.confidence,
                      warnings: data.warnings,
                      matchedRowIndex: matched ? matched.rowIndex : null,
                      matchedStudentName: matched ? matched.name : null,
                      isEdited: false,
                    }
                  : b
              )
            );
          } catch (err) {
            if (controller.signal.aborted) {
              setBooklets((prev) =>
                prev.map((b) =>
                  b.id === id ? { ...b, status: 'pending' } : b
                )
              );
              break;
            }
            const rawMessage =
              err instanceof Error ? err.message : 'OCR scan failed.';
            const isNetworkDrop =
              err instanceof TypeError ||
              /failed to fetch|load failed|networkerror/i.test(rawMessage);
            const message = isNetworkDrop
              ? 'Could not reach the scan server (network error or request timed out). Please refresh and retry.'
              : rawMessage;
            setBooklets((prev) =>
              prev.map((b) =>
                b.id === id
                  ? { ...b, status: 'error', errorMessage: message }
                  : b
              )
            );
          } finally {
            completedCount++;
            setScanProgress({
              completed: Math.min(completedCount, targetIds.length),
              total: targetIds.length,
            });
          }
        }
      };

      const workerCount = Math.min(SCAN_CONCURRENCY, targetIds.length);
      await Promise.all(Array.from({ length: workerCount }, () => worker()));

      setIsScanning(false);
      abortControllerRef.current = null;
    },
    [isScanning, workbook]
  );

  const handleProcessPending = useCallback(async () => {
    const pendingIds = booklets
      .filter((b) => b.status === 'pending')
      .map((b) => b.id);
    if (pendingIds.length === 0) return;
    await scanIds(pendingIds);
    setActiveStep('review');
  }, [booklets, scanIds]);

  const handleRetryFailed = useCallback(async () => {
    const failedIds = booklets
      .filter((b) => b.status === 'error')
      .map((b) => b.id);
    if (failedIds.length === 0) return;
    await scanIds(failedIds);
  }, [booklets, scanIds]);

  const handleRescanBooklet = useCallback(
    async (id: string) => {
      await scanIds([id]);
    },
    [scanIds]
  );

  const handleCancelScan = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const handleUpdateUsn = useCallback(
    (id: string, newUsn: string, explicitRowIndex?: number | null) => {
      const students = workbook?.students ?? [];
      const cleanUsn = normalizeUsn(newUsn);

      setBooklets((prev) =>
        prev.map((b) => {
          if (b.id !== id) return b;
          let matchedRowIndex: number | null = null;
          let matchedStudentName: string | null = null;

          if (explicitRowIndex !== undefined) {
            if (explicitRowIndex !== null) {
              const found = students.find((s) => s.rowIndex === explicitRowIndex);
              matchedRowIndex = found ? found.rowIndex : null;
              matchedStudentName = found ? found.name : null;
            }
          } else {
            const match = matchStudentByUsn(cleanUsn, students);
            matchedRowIndex = match ? match.rowIndex : null;
            matchedStudentName = match ? match.name : null;
          }

          return {
            ...b,
            usn: cleanUsn,
            matchedRowIndex,
            matchedStudentName,
            isEdited: true,
          };
        })
      );
      setExportSuccess(false);
    },
    [workbook]
  );

  const handleUpdateSubpart = useCallback(
    (
      id: string,
      questionNumber: QuestionNumber,
      subpart: SubpartKey,
      value: number | null
    ) => {
      setBooklets((prev) =>
        prev.map((b) => {
          if (b.id !== id) return b;
          const updatedRaw = b.questions.map((q) =>
            q.questionNumber === questionNumber
              ? {
                  ...q,
                  subparts: { ...q.subparts, [subpart]: value },
                }
              : q
          );

          const { questions, pairSummaries, grandTotal, computedWarnings } =
            recalculateQuestionsAndPairs(updatedRaw, b.handwrittenGrandTotal);

          return {
            ...b,
            questions,
            pairSummaries,
            grandTotal,
            warnings: computedWarnings,
            isEdited: true,
          };
        })
      );
      setExportSuccess(false);
    },
    []
  );

  const handleApplyHandwrittenTotal = useCallback(
    (id: string, questionNumber: QuestionNumber) => {
      setBooklets((prev) =>
        prev.map((b) => {
          if (b.id !== id) return b;
          const targetQ = b.questions.find(
            (q) => q.questionNumber === questionNumber
          );
          if (!targetQ || targetQ.handwrittenTotal === null) return b;

          const updatedRaw = b.questions.map((q) =>
            q.questionNumber === questionNumber
              ? {
                  ...q,
                  subparts: {
                    a: targetQ.handwrittenTotal,
                    b: null,
                    c: null,
                    d: null,
                  },
                }
              : q
          );

          const { questions, pairSummaries, grandTotal, computedWarnings } =
            recalculateQuestionsAndPairs(updatedRaw, b.handwrittenGrandTotal);

          return {
            ...b,
            questions,
            pairSummaries,
            grandTotal,
            warnings: computedWarnings,
            isEdited: true,
          };
        })
      );
      setExportSuccess(false);
    },
    []
  );

  const handleExportExcel = useCallback(async () => {
    if (!workbook || !workbookFile) return;

    setIsExporting(true);
    setExportError(null);
    setExportSuccess(false);

    try {
      const readyBooklets = booklets.filter((b) => b.status === 'ready');
      const originalBuffer = await workbookFile.arrayBuffer();
      const outBytes = await exportUpdatedWorkbookClient(
        originalBuffer,
        workbook.selectedSheet,
        workbook.mapping,
        readyBooklets.map((b) => ({
          usn: b.usn,
          matchedRowIndex: b.matchedRowIndex,
          questions: b.questions,
          pairSummaries: b.pairSummaries,
          grandTotal: b.grandTotal,
        })),
        exportOptions
      );

      const baseName = workbook.fileName.replace(/\.xlsx$/i, '');
      triggerXlsxDownload(outBytes, `${baseName}_Updated.xlsx`);

      setExportSuccess(true);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Unable to generate Excel export.'
      );
    } finally {
      setIsExporting(false);
    }
  }, [workbook, workbookFile, booklets, exportOptions]);

  const stats = useMemo(() => {
    const ready = booklets.filter((b) => b.status === 'ready');
    const pending = booklets.filter((b) => b.status === 'pending');
    const matched = ready.filter((b) => b.matchedRowIndex !== null);
    return {
      readyCount: ready.length,
      pendingCount: pending.length,
      matchedCount: matched.length,
    };
  }, [booklets]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <TopBar
        activeStep={activeStep}
        onSelectStep={setActiveStep}
        hasWorkbook={Boolean(workbook)}
        readyBookletsCount={stats.readyCount}
        pendingBookletsCount={stats.pendingCount}
        isScanning={isScanning}
        isExporting={isExporting}
        onTriggerProcess={() => {
          setActiveStep('booklets');
          handleProcessPending();
        }}
        onTriggerExport={() => {
          setActiveStep('export');
          handleExportExcel();
        }}
        onTriggerUploadWorkbook={() => {
          setActiveStep('workbook');
          workbookInputRef.current?.click();
        }}
      />

      <WorkflowStepper
        activeStep={activeStep}
        onSelectStep={setActiveStep}
        hasWorkbook={Boolean(workbook)}
        totalPhotos={booklets.length}
        readyCount={stats.readyCount}
        matchedCount={stats.matchedCount}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {activeStep === 'workbook' && (
          <WorkbookStep
            workbook={workbook}
            isLoading={isInspectingWorkbook}
            error={workbookError}
            onUploadWorkbook={handleUploadWorkbook}
            onReinspectWorkbook={handleReinspectWorkbook}
            onUpdateMapping={handleUpdateMapping}
            onContinue={() => setActiveStep('booklets')}
            externalFileInputRef={workbookInputRef}
          />
        )}

        {activeStep === 'booklets' && (
          <BookletsStep
            booklets={booklets}
            isScanning={isScanning}
            scanProgress={scanProgress}
            onAddPhotos={handleAddPhotos}
            onRemovePhoto={handleRemovePhoto}
            onClearAll={handleClearAllPhotos}
            onProcessPending={handleProcessPending}
            onRetryFailed={handleRetryFailed}
            onCancelScan={handleCancelScan}
            onInspectBooklet={(id) => {
              setSelectedBookletId(id);
              setActiveStep('review');
            }}
            onGoToReview={() => setActiveStep('review')}
          />
        )}

        {activeStep === 'review' && (
          <ReviewStep
            booklets={booklets}
            selectedBookletId={selectedBookletId}
            students={workbook?.students ?? []}
            hasWorkbook={Boolean(workbook)}
            onSelectBooklet={setSelectedBookletId}
            onUpdateUsn={handleUpdateUsn}
            onUpdateSubpart={handleUpdateSubpart}
            onApplyHandwrittenTotal={handleApplyHandwrittenTotal}
            onRescanBooklet={handleRescanBooklet}
            onGoToBooklets={() => setActiveStep('booklets')}
            onGoToExport={() => setActiveStep('export')}
          />
        )}

        {activeStep === 'export' && (
          <ExportStep
            workbook={workbook}
            booklets={booklets}
            options={exportOptions}
            isExporting={isExporting}
            exportError={exportError}
            exportSuccess={exportSuccess}
            onChangeOptions={setExportOptions}
            onExportExcel={handleExportExcel}
            onGoToWorkbook={() => setActiveStep('workbook')}
            onGoToReview={() => setActiveStep('review')}
          />
        )}
      </main>
    </div>
  );
}

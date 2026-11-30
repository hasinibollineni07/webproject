# Detailed Project Initiation Document (PID): MarkScan

**Project Title:** MarkScan — Handwritten Exam Booklet OCR & Excel Mark-Sheet Automation  
**Document Version:** 1.0  
**Date:** November 29, 2026  
**Runtime Platform:** Full-Stack Web Application (Node.js + Express + React + TypeScript + Gemini API + ExcelJS)

---

## 1. Executive Summary
**MarkScan** is an end-to-end academic grading workflow web application engineered to eliminate manual mark transcription from physical university examination booklets into Excel mark sheets. Faculty and exam coordinators upload a target `.xlsx` mark sheet, upload any number of handwritten exam booklet cover photos (individually or by folder), run table-aware multimodal OCR to extract student USNs and `Q1–Q8` subpart marks (`a–d`), review and correct any flagged discrepancies side-by-side against the original photo, and export the completed `.xlsx` workbook with original formatting and formulas preserved.

---

## 2. Background & Business Case

### 2.1 Problem Statement
During semester-end and internal university examinations, evaluators write subpart marks (`1a`, `1b`, `1c`, `1d`, etc.) and question totals on the cover table of physical answer booklets. Data entry staff or faculty must then:
1. Read handwritten USNs and match each booklet to the correct student row in an Excel roster.
2. Transcribe 30–40+ subpart and question-total cells per student.
3. Manually apply internal choice rules (e.g., counting only the higher score between `Q1/Q2`, `Q3/Q4`, `Q5/Q6`, and `Q7/Q8`).
4. Cross-check handwritten booklet totals against calculated sums.

This manual process is time-consuming, fatiguing, and highly susceptible to transcription errors, shifted columns, arithmetic miscalculations, and overlooked choice rules.

### 2.2 Expected Outcomes & Benefits
- **Transcription Speed:** Processes multiple booklet photos concurrently in parallel batches (3 concurrent workers) with no fixed cap on student or photo volume.
- **Calculation Accuracy:** Deterministically computes question sums, internal choice pair winners, and grand totals on every OCR extraction and manual edit.
- **Auditability:** Flags mismatches between handwritten booklet totals and subpart sums, duplicate USNs across photos, and low-confidence readings before export.
- **Workbook Compatibility:** Works directly with real institutional `.xlsx` templates (including multi-sheet files, title rows, merged parent/child headers, and existing Excel formulas).

---

## 3. Project Objectives & Success Criteria

| ID | Objective | Measurable Success Criterion |
| :--- | :--- | :--- |
| **OBJ-01** | Table-aware handwritten OCR | Extracts normalized USN, `Q1–Q8` subparts (`a–d`), handwritten question totals, and handwritten grand total into a strict JSON schema while distinguishing blank/unattempted cells (`null`) from `0`. |
| **OBJ-02** | Internal choice automation | Accurately selects `max(Q1, Q2) + max(Q3, Q4) + max(Q5, Q6) + max(Q7, Q8)` and updates live on any manual edit. |
| **OBJ-03** | Automated & customizable Excel mapping | Auto-detects header rows (including 2-row merged `Q1` → `a, b, c, d, Total` layouts), maps columns, and supports manual dropdown overrides for every field. |
| **OBJ-04** | Human-in-the-loop verification | Side-by-side image viewer (zoom `50%–300%`, `90°` rotation) paired with editable USN, fuzzy roster suggestions, and editable `Q1–Q8` grid. |
| **OBJ-05** | Non-destructive `.xlsx` export | Writes matched marks into original student rows while retaining existing styles, untouched rows, and optional Excel formulas. |

---

## 4. Project Scope

### 4.1 In Scope
- **Excel Inspection & Template Generation:** `.xlsx` parsing, multi-sheet selection, configurable header row index, column auto-mapping, manual mapping UI, and downloadable blank template (`MarkScan_Template.xlsx`).
- **Batch Photo Ingestion:** Multi-file drag-and-drop, file picker, and folder selection (`webkitdirectory`) supporting `JPG`, `PNG`, `WEBP`, `HEIC`, and `HEIF` with no fixed limit on queue size.
- **Server-Side Multimodal OCR:** Gemini `gemini-4-hydrogen` integration via `@google/genai` with `ThinkingLevel.MEDIUM`, `responseMimeType: "application/json"`, and strict `responseSchema`.
- **USN Normalization & Fuzzy Matching:** Strips punctuation/whitespace, uppercases USNs, matches against Excel roster rows, and ranks close roster matches using Levenshtein distance + OCR character disambiguation (`O↔0`, `I/L↔1`, `S↔5`, `B↔8`, `Z↔2`).
- **Review & Error Correction:** Filter tabs (`All`, `Matched`, `Unmatched`, `Needs Review`, `Errors`), live search, duplicate USN detection, quick-apply handwritten totals, and per-booklet re-scan.
- **Excel Export:** Generates `<WorkbookName>_Updated.xlsx` with configurable options (`preserveFormulas`, `blankForUnattempted`, `includeUnmatchedSheet`).

### 4.2 Out of Scope / Exclusions
- Persistent server-side database storage, user authentication, or multi-user collaborative editing.
- OCR grading of handwritten answers inside booklet inner pages (MarkScan targets the structured front-cover marks grid and USN).
- Direct API integration with external university ERP/SIS systems outside `.xlsx` import/export.

---

## 5. Stakeholders & Roles

| Role | Responsibilities |
| :--- | :--- |
| **Faculty / Examiner** | Uploads class `.xlsx` mark sheet, uploads scanned/photographed booklets, reviews flagged discrepancies, and exports final marks. |
| **Exam Coordinator / Admin** | Prepares institutional `.xlsx` mark-sheet templates and verifies final consolidated `.xlsx` exports. |
| **System / Application** | Performs stateless Excel parsing, Gemini OCR extraction, deterministic internal-choice math, USN matching, and `.xlsx` export generation. |

---

## 6. Functional Requirements

### 6.1 Step 01 — Workbook Setup & Column Mapping (`WorkbookStep.tsx`, `server/excelService.ts`)
- **FR-01:** Users can upload any `.xlsx` file up to `25 MB` or download a formatted blank template (`GET /api/excel/template`) containing 60 formula-enabled rows (`Sl. No.`, `USN`, `Student Name`, `1a–8d`, `Q1 Total–Q8 Total`, `Q1/Q2–Q7/Q8`, `Grand Total`).
- **FR-02:** System scores the first 30 rows to locate the header row automatically and checks the row directly above for grouped parent headers (e.g., merged `Q1` spanning `a, b, c, d, Total`).
- **FR-03:** System auto-maps `usnCol`, `nameCol`, `subparts` (`1a`–`8d`), `questionTotals` (`Q1`–`Q8`), `pairTotals` (`P1`–`P4`), and `grandTotalCol`, with fallback USN detection by regex pattern matching on sample cell values.
- **FR-04:** Users can switch worksheets, override `headerRowIndex`, and manually remap any column; changing `usnCol` or `nameCol` re-inspects the student roster and re-matches all scanned booklets.

### 6.2 Step 02 — Booklet Photo Queue & Batch Processing (`BookletsStep.tsx`, `App.tsx`)
- **FR-05:** Users can add an unlimited number of booklet photos via drag-and-drop, multi-file browse, or folder selection (`webkitdirectory`).
- **FR-06:** Photos are queued client-side (`pending`, `scanning`, `ready`, `error`) and processed through a 3-worker concurrent queue calling `POST /api/ocr/scan`.
- **FR-07:** Users can monitor real-time scan progress (`X of Y`), cancel an active batch (`AbortController`), remove individual photos, clear the queue, or retry only failed photos.

### 6.3 Step 03 — Review, Verification & Error Correction (`ReviewStep.tsx`, `src/types/markscan.ts`)
- **FR-08:** System calculates per-question totals (`calculatedTotal = sum(a, b, c, d)` rounded to 2 decimal places, supporting half-marks like `0.5`) and internal choice winners:
  - Pair 1: `max(Q1, Q2)`
  - Pair 2: `max(Q3, Q4)`
  - Pair 3: `max(Q5, Q6)`
  - Pair 4: `max(Q7, Q8)`
  - `Grand Total = Pair1 + Pair2 + Pair3 + Pair4`
- **FR-09:** System detects and displays warnings when:
  - `handwrittenTotal` differs from `calculatedTotal` by `> 0.01`.
  - A handwritten question total is present while all subparts are blank.
  - `handwrittenGrandTotal` differs from the internal-choice `Grand Total`.
  - Two or more scanned booklets share the same normalized USN (`Duplicate USN`).
  - USN is missing or OCR confidence is `low`.
- **FR-10:** Reviewers can inspect each photo with zoom (`50%–300%`) and `90°` rotation, edit the USN, select a student manually from the Excel roster dropdown, click a fuzzy USN suggestion, edit any `1a–8d` cell live, or click `Apply` to copy a handwritten question total into subpart `a` when subparts were blank.

### 6.4 Step 04 — Excel Export (`ExportStep.tsx`, `server/excelService.ts`)
- **FR-11:** Displays pre-export counts: Matched to Excel, Unmatched Scans, Unscanned Roster Rows, and Target Worksheet summary, plus a live preview table of all matched rows.
- **FR-12:** Supports three export options:
  - `preserveFormulas` (default `true`): Keeps existing Excel formulas on total cells and updates their cached `.result` values.
  - `blankForUnattempted` (default `true`): Leaves unattempted subparts/questions blank (`null`) instead of writing `0`.
  - `includeUnmatchedSheet` (default `true`): Appends/replaces an `Unmatched Scans` worksheet containing any booklets not matched to the primary roster.

---

## 7. Non-Functional Requirements

| Category | Requirement |
| :--- | :--- |
| **Performance & Scalability** | Client-side 3-worker concurrent queue prevents browser/server timeouts on large batches (50–200+ photos). Object URLs are revoked on item removal/unmount to avoid memory leaks. |
| **Usability & Accessibility** | Responsive layout from mobile to 1440px desktop; tabular numerals (`JetBrains Mono` / `tabular-nums`) for vertical mark alignment; WCAG AA contrast; explicit text + icon status indicators (never color-only). |
| **Reliability** | Transient Gemini API errors (`429`, `503`, `UNAVAILABLE`, `DEADLINE_EXCEEDED`) automatically retry up to 3 attempts with exponential backoff (`800ms`, `1600ms`). |
| **Portability** | Works under both `tsx server.ts` (development) and `node server.ts` (production) using standard Node 22 TypeScript-compatible syntax. |

---

## 8. System Architecture & Data Flow

### 8.1 High-Level Architecture
```text
┌─────────────────────────────────────────────────────────────────────────┐
│                        Browser Client (React 19 SPA)                    │
│  TopBar · WorkflowStepper · WorkbookStep · BookletsStep · ReviewStep    │
│  ExportStep · 3-Worker OCR Queue · Live Internal-Choice Calculator      │
└───────────────┬──────────────────────┬───────────────────────┬──────────┘
                │ POST /api/excel/     │ POST /api/ocr/scan    │ POST /api/excel/
                │ inspect (FormData)   │ (FormData: image)     │ export (FormData)
                ▼                      ▼                       ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                     Express Server (server.ts :3000)                    │
│  Multer Memory Storage · MIME/Size Validation · Error JSON Middleware   │
├──────────────────────────────────────┬──────────────────────────────────┤
│     Excel Service (exceljs)          │    OCR Service (@google/genai)   │
│  - detectHeaderRow & merged headers  │  - Model: gemini-4-hydrogen      │
│  - autoMapColumns & roster parse     │  - ThinkingLevel.MEDIUM          │
│  - preserveFormulas & xlsx export    │  - Strict JSON responseSchema    │
│  - createTemplateWorkbook            │  - Exponential backoff retries   │
└──────────────────────────────────────┴──────────────────────────────────┘
```

### 8.2 Key Data Structures (`src/types/markscan.ts`)
- **`QuestionMarks`**: `{ questionNumber: 1..8, subparts: { a, b, c, d }, handwrittenTotal, calculatedTotal, attempted, hasMismatch }`
- **`PairSummary`**: `{ pairIndex: 1..4, label, leftQ, rightQ, leftTotal, rightTotal, leftAttempted, rightAttempted, countedQuestion, countedTotal, bothAttempted }`
- **`ScannedBooklet`**: `{ id, fileName, fileSize, previewUrl, status, usn, rawUsn, questions, pairSummaries, grandTotal, handwrittenGrandTotal, confidence, warnings, matchedRowIndex, matchedStudentName, isEdited }`
- **`ExcelWorkbookSummary`**: `{ fileName, sheetNames, selectedSheet, headerRowIndex, parentHeaderRowIndex, dataStartRowIndex, columns, mapping, students, formulaColumns }`

---

## 9. API Specification

| Endpoint | Method | Request Payload | Response |
| :--- | :--- | :--- | :--- |
| `/api/health` | `GET` | None | `200 OK` `{ "ok": true }` |
| `/api/excel/template` | `GET` | None | `200 OK` binary `.xlsx` (`MarkScan_Template.xlsx`) |
| `/api/excel/inspect` | `POST` | `multipart/form-data`: `workbook` (`.xlsx`), optional `sheetName`, `headerRowIndex`, `usnCol`, `nameCol` | `200 OK` `ExcelWorkbookSummary` JSON |
| `/api/ocr/scan` | `POST` | `multipart/form-data`: `image` (`jpg`/`png`/`webp`/`heic`/`heif`, max `20 MB`) | `200 OK` `ExtractedBookletResult` JSON |
| `/api/excel/export` | `POST` | `multipart/form-data`: `workbook` (`.xlsx`) + `payload` JSON (`selectedSheet`, `mapping`, `booklets`, `options`) | `200 OK` binary `.xlsx` (`<Original>_Updated.xlsx`) |

---

## 10. Security, Privacy & Compliance Controls
- **Server-Side API Key Isolation:** `GEMINI_API_KEY` is read exclusively from `process.env.GEMINI_API_KEY` inside `server/geminiOcr.ts` and is never exposed to browser code or UI inputs.
- **Upload Validation:** Multer restricts Excel uploads to `.xlsx` (`25 MB` max) and booklet photos to verified image MIME types (`20 MB` max).
- **Stateless Memory Processing:** Files are processed in memory (`multer.memoryStorage()`) with no persistent server disk writes of student marks or photos.
- **Filename Sanitization:** Export `Content-Disposition` filenames strip path components and unsafe characters via `sanitizeDownloadFilename`.
- **Safe Error Propagation:** API errors return structured JSON (`{ error: string }`) without exposing stack traces.

---

## 11. Risk Register & Mitigation Plan

| Risk | Impact | Likelihood | Mitigation Strategy |
| :--- | :--- | :--- | :--- |
| **Ambiguous handwriting (`0/O`, `1/I`, `5/S`, crossed-out digits)** | Misread USN or wrong mark | Medium | Structured OCR prompt instructs model to flag overwritten/faint marks; Levenshtein + OCR-character fuzzy matcher suggests closest roster USNs; side-by-side zoom/rotate inspector allows instant correction. |
| **Non-standard Excel mark sheet layouts** | Columns not auto-detected | Medium | Header scanner supports 1-row and 2-row merged headers plus sample-value USN detection; UI provides `Header Row` override and full column mapping dropdowns. |
| **Arithmetic discrepancy on booklet cover** | Examiner's handwritten Q total ≠ sum of subparts | Medium | `recalculateQuestionsAndPairs` flags every mismatch (`hasMismatch`) with explicit warning text and quick `Apply` / edit controls. |
| **Large batch upload (50–200+ photos)** | Rate limits or browser slowdown | Medium | Bounded 3-worker concurrent queue, exponential backoff on `429`/`503`, individual retry for failed items, and object URL cleanup. |
| **Existing Excel formulas overwritten** | Broken workbook totals | Low | `preserveFormulas` option preserves existing cell formulas while updating cached `.result` values. |

---

## 12. Work Breakdown & Delivery Phases
1. **Phase 1 — Foundation & Shared Domain Logic:** Shared TypeScript contracts, USN normalization, fuzzy roster matching, and deterministic `Q1–Q8` + internal-choice math (`src/types/markscan.ts`).
2. **Phase 2 — Backend Services:** Express API server (`server.ts`), ExcelJS inspection/mapping/template/export engine (`server/excelService.ts`), and Gemini table-aware OCR service (`server/geminiOcr.ts`).
3. **Phase 3 — Frontend 4-Step Workspace:** `TopBar`, `WorkflowStepper`, `WorkbookStep`, `BookletsStep`, `ReviewStep` (side-by-side photo + grid editor), and `ExportStep`.
4. **Phase 4 — Verification & QA:** TypeScript type-checking (`tsc --noEmit`), production Vite bundle build (`vite build`), Node 22 native TS execution check, and live HTTP smoke testing of health, template, and inspection endpoints.

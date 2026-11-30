import ExcelJS from 'exceljs';
import {
  normalizeUsn,
  QUESTION_NUMBERS,
  SUBPART_KEYS,
  type ExcelColumnInfo,
  type ExcelColumnMapping,
  type ExcelStudentRow,
  type ExcelWorkbookSummary,
  type ExportBookletPayload,
  type ExportOptions,
} from '../types/markscan';

function createWorkbook(): ExcelJS.Workbook {
  const mod = ExcelJS as unknown as {
    Workbook?: typeof ExcelJS.Workbook;
    default?: { Workbook?: typeof ExcelJS.Workbook };
  };
  const WorkbookCtor = mod.Workbook ?? mod.default?.Workbook;
  if (!WorkbookCtor) {
    throw new Error('ExcelJS Workbook engine failed to initialize.');
  }
  return new WorkbookCtor();
}

function colIndexToLetter(colIndex: number): string {
  let n = colIndex;
  let letter = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

function getCellText(cell: ExcelJS.Cell): string {
  const val = cell.value;
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val).trim();
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === 'object') {
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText
        .map((part) => (typeof part.text === 'string' ? part.text : ''))
        .join('')
        .trim();
    }
    if ('result' in val) {
      return val.result !== null && val.result !== undefined
        ? String(val.result).trim()
        : '';
    }
    if ('text' in val && typeof val.text === 'string') {
      return val.text.trim();
    }
  }
  return '';
}

function cellHasFormula(cell: ExcelJS.Cell): boolean {
  const val = cell.value;
  if (typeof val === 'object' && val !== null) {
    return 'formula' in val || 'sharedFormula' in val;
  }
  return false;
}

function scoreHeaderRow(worksheet: ExcelJS.Worksheet, rowIndex: number): number {
  const row = worksheet.getRow(rowIndex);
  let score = 0;
  let nonEmpty = 0;

  row.eachCell({ includeEmpty: false }, (cell) => {
    const text = getCellText(cell);
    if (!text) return;
    nonEmpty++;

    if (/\b(usn|seat\s*no|reg(\.|ister)?\s*no|roll\s*no|student\s*id)\b/i.test(text)) {
      score += 12;
    }
    if (/\b(student\s*name|candidate\s*name|name)\b/i.test(text)) {
      score += 6;
    }
    if (/^q?\s*[1-8]\s*[-._(\s]*[a-d]\)?$/i.test(text)) {
      score += 4;
    }
    if (/^q?\s*[1-8]\s*(tot(?:al)?)?$/i.test(text)) {
      score += 3;
    }
    if (/^(a|b|c|d)$/i.test(text)) {
      score += 2;
    }
    if (/\b(grand\s*total|total)\b/i.test(text)) {
      score += 4;
    }
    if (/\b(sl\.?\s*no|s\.?\s*no|sr\.?\s*no)\b/i.test(text)) {
      score += 3;
    }
  });

  if (nonEmpty < 2) return 0;
  return score;
}

function detectHeaderRow(worksheet: ExcelJS.Worksheet): number {
  const maxScan = Math.min(30, worksheet.rowCount || 1);
  let bestRow = 1;
  let bestScore = -1;

  for (let r = 1; r <= maxScan; r++) {
    const score = scoreHeaderRow(worksheet, r);
    if (score > bestScore) {
      bestScore = score;
      bestRow = r;
    }
  }

  return bestRow;
}

function autoMapColumns(columns: ExcelColumnInfo[]): ExcelColumnMapping {
  const mapping: ExcelColumnMapping = {
    usnCol: null,
    nameCol: null,
    subparts: {},
    questionTotals: {},
    pairTotals: {},
    grandTotalCol: null,
  };

  for (const q of QUESTION_NUMBERS) {
    for (const sub of SUBPART_KEYS) {
      mapping.subparts[`${q}${sub}`] = null;
    }
    mapping.questionTotals[`Q${q}`] = null;
  }
  for (const p of [1, 2, 3, 4]) {
    mapping.pairTotals[`P${p}`] = null;
  }

  const usedCols = new Set<number>();

  // 1. USN column
  for (const col of columns) {
    const label = col.combinedLabel;
    if (
      /\b(usn|university\s*seat|seat\s*no|reg(\.|ister)?\s*no|roll\s*no|student\s*id|enrol+ment)\b/i.test(
        label
      )
    ) {
      mapping.usnCol = col.colIndex;
      usedCols.add(col.colIndex);
      break;
    }
  }

  // Fallback USN detection from sample values if header wasn't standard
  if (mapping.usnCol === null) {
    for (const col of columns) {
      const looksLikeUsn =
        col.sampleValues.length > 0 &&
        col.sampleValues.filter((v) =>
          /^[0-9][A-Z]{2}[0-9]{2}[A-Z]{2,3}[0-9]{2,4}$/i.test(v.replace(/\s+/g, ''))
        ).length >= Math.ceil(col.sampleValues.length / 2);
      if (looksLikeUsn) {
        mapping.usnCol = col.colIndex;
        usedCols.add(col.colIndex);
        break;
      }
    }
  }

  // 2. Student Name column
  for (const col of columns) {
    if (usedCols.has(col.colIndex)) continue;
    const label = col.combinedLabel;
    if (
      /\b(student\s*name|candidate\s*name|name\s*of\s*(?:the\s*)?student|name)\b/i.test(
        label
      ) &&
      !/\b(father|mother|parent|course|subject|college|file)\b/i.test(label)
    ) {
      mapping.nameCol = col.colIndex;
      usedCols.add(col.colIndex);
      break;
    }
  }

  // 3. Subparts (1a .. 8d)
  for (const col of columns) {
    if (usedCols.has(col.colIndex)) continue;
    const h = col.headerText.trim();
    const p = col.parentHeaderText.trim();

    let matchedQ: number | null = null;
    let matchedSub: string | null = null;

    const directMatch = h.match(
      /^(?:q(?:uestion)?\s*)?([1-8])\s*[-._(\s]*([a-d])\)?$/i
    );
    if (directMatch) {
      matchedQ = Number(directMatch[1]);
      matchedSub = directMatch[2].toLowerCase();
    } else if (p) {
      const parentMatch = p.match(/^(?:q(?:uestion)?\s*[-._:\s]*)?([1-8])$/i);
      const childMatch = h.match(/^(?:sub(?:part)?\s*)?\(?([a-d])\)?$/i);
      if (parentMatch && childMatch) {
        matchedQ = Number(parentMatch[1]);
        matchedSub = childMatch[1].toLowerCase();
      }
    }

    if (matchedQ && matchedSub) {
      const key = `${matchedQ}${matchedSub}`;
      if (mapping.subparts[key] === null) {
        mapping.subparts[key] = col.colIndex;
        usedCols.add(col.colIndex);
      }
    }
  }

  // 4. Question Totals (Q1 Total .. Q8 Total)
  for (const col of columns) {
    if (usedCols.has(col.colIndex)) continue;
    const h = col.headerText.trim();
    const p = col.parentHeaderText.trim();

    let matchedQ: number | null = null;

    const directQTotal = h.match(
      /^(?:q(?:uestion)?\s*)?([1-8])\s*(?:[-._\s]*(?:tot(?:al)?|marks?|score))?$/i
    );
    const reverseQTotal = h.match(/^(?:tot(?:al)?|sum)\s*[-._\s]*q?([1-8])$/i);
    const tShort = h.match(/^t([1-8])$/i);

    if (directQTotal && !/^[1-8]$/.test(h)) {
      matchedQ = Number(directQTotal[1]);
    } else if (/^q([1-8])$/i.test(h)) {
      matchedQ = Number(h.slice(1));
    } else if (reverseQTotal) {
      matchedQ = Number(reverseQTotal[1]);
    } else if (tShort) {
      matchedQ = Number(tShort[1]);
    } else if (p) {
      const parentMatch = p.match(/^(?:q(?:uestion)?\s*[-._:\s]*)?([1-8])$/i);
      const childTotal = /^(?:tot(?:al)?|sum|marks?)$/i.test(h);
      if (parentMatch && childTotal) {
        matchedQ = Number(parentMatch[1]);
      }
    }

    if (matchedQ) {
      const key = `Q${matchedQ}`;
      if (mapping.questionTotals[key] === null) {
        mapping.questionTotals[key] = col.colIndex;
        usedCols.add(col.colIndex);
      }
    }
  }

  // 5. Pair / Module Totals (Q1/Q2, Q3/Q4, Q5/Q6, Q7/Q8)
  const pairRegexes: Array<[string, RegExp]> = [
    ['P1', /q?1\s*[/&|,-]+\s*q?2|mod(?:ule)?\s*1\b|pair\s*1\b|best\s*(?:of\s*)?1\s*(?:&|and|,)?\s*2/i],
    ['P2', /q?3\s*[/&|,-]+\s*q?4|mod(?:ule)?\s*2\b|pair\s*2\b|best\s*(?:of\s*)?3\s*(?:&|and|,)?\s*4/i],
    ['P3', /q?5\s*[/&|,-]+\s*q?6|mod(?:ule)?\s*3\b|pair\s*3\b|best\s*(?:of\s*)?5\s*(?:&|and|,)?\s*6/i],
    ['P4', /q?7\s*[/&|,-]+\s*q?8|mod(?:ule)?\s*4\b|pair\s*4\b|best\s*(?:of\s*)?7\s*(?:&|and|,)?\s*8/i],
  ];

  for (const col of columns) {
    if (usedCols.has(col.colIndex)) continue;
    const label = col.combinedLabel;
    for (const [key, regex] of pairRegexes) {
      if (mapping.pairTotals[key] === null && regex.test(label)) {
        mapping.pairTotals[key] = col.colIndex;
        usedCols.add(col.colIndex);
        break;
      }
    }
  }

  // 6. Grand Total column
  for (const col of columns) {
    if (usedCols.has(col.colIndex)) continue;
    const h = col.headerText.trim();
    const label = col.combinedLabel.trim();
    if (
      /\b(grand\s*total|final\s*total|total\s*marks|marks\s*obtained|net\s*total|overall\s*total)\b/i.test(
        label
      ) ||
      /^total(?:\s*\(\d+\))?$/i.test(h)
    ) {
      mapping.grandTotalCol = col.colIndex;
      usedCols.add(col.colIndex);
      break;
    }
  }

  return mapping;
}

export async function inspectWorkbookClient(
  buffer: ArrayBuffer,
  fileName: string,
  requestedSheet?: string,
  requestedHeaderRow?: number,
  usnColOverride?: number | null,
  nameColOverride?: number | null
): Promise<ExcelWorkbookSummary> {
  const workbook = createWorkbook();
  await workbook.xlsx.load(buffer);

  const sheetNames = workbook.worksheets.map((ws) => ws.name);
  if (sheetNames.length === 0) {
    throw new Error('The uploaded Excel workbook contains no worksheets.');
  }

  const selectedSheet =
    requestedSheet && sheetNames.includes(requestedSheet)
      ? requestedSheet
      : sheetNames[0];
  const worksheet = workbook.getWorksheet(selectedSheet)!;

  const headerRowIndex =
    requestedHeaderRow &&
    requestedHeaderRow >= 1 &&
    requestedHeaderRow <= worksheet.rowCount
      ? requestedHeaderRow
      : detectHeaderRow(worksheet);

  let parentHeaderRowIndex: number | null = null;
  if (headerRowIndex > 1) {
    const candidateParent = worksheet.getRow(headerRowIndex - 1);
    let hasQuestionGroup = false;
    candidateParent.eachCell({ includeEmpty: false }, (cell) => {
      const txt = getCellText(cell);
      if (/^(?:q(?:uestion)?\s*[-._:\s]*)?[1-8]$|^part\s*[a-z0-9]+$/i.test(txt)) {
        hasQuestionGroup = true;
      }
    });
    if (hasQuestionGroup) {
      parentHeaderRowIndex = headerRowIndex - 1;
    }
  }

  const dataStartRowIndex = headerRowIndex + 1;
  const maxCol = Math.max(worksheet.columnCount || 0, 1);

  const columns: ExcelColumnInfo[] = [];
  const headerRow = worksheet.getRow(headerRowIndex);
  const parentRow = parentHeaderRowIndex
    ? worksheet.getRow(parentHeaderRowIndex)
    : null;

  for (let c = 1; c <= maxCol; c++) {
    const headerText = getCellText(headerRow.getCell(c));
    const parentHeaderText = parentRow ? getCellText(parentRow.getCell(c)) : '';
    const combinedLabel =
      parentHeaderText &&
      headerText &&
      parentHeaderText.toLowerCase() !== headerText.toLowerCase()
        ? `${parentHeaderText} ${headerText}`
        : headerText || parentHeaderText || `Column ${colIndexToLetter(c)}`;

    const sampleValues: string[] = [];
    for (
      let r = dataStartRowIndex;
      r <= Math.min(worksheet.rowCount, dataStartRowIndex + 5);
      r++
    ) {
      const txt = getCellText(worksheet.getRow(r).getCell(c));
      if (txt) sampleValues.push(txt);
    }

    if (headerText || parentHeaderText || sampleValues.length > 0) {
      columns.push({
        colIndex: c,
        colLetter: colIndexToLetter(c),
        headerText,
        parentHeaderText,
        combinedLabel,
        sampleValues,
      });
    }
  }

  const mapping = autoMapColumns(columns);
  if (usnColOverride !== undefined) {
    mapping.usnCol = usnColOverride;
  }
  if (nameColOverride !== undefined) {
    mapping.nameCol = nameColOverride;
  }

  const formulaColSet = new Set<number>();
  const students: ExcelStudentRow[] = [];

  for (let r = dataStartRowIndex; r <= worksheet.rowCount; r++) {
    const row = worksheet.getRow(r);

    for (const col of columns) {
      if (cellHasFormula(row.getCell(col.colIndex))) {
        formulaColSet.add(col.colIndex);
      }
    }

    const usn = mapping.usnCol ? getCellText(row.getCell(mapping.usnCol)) : '';
    const name = mapping.nameCol ? getCellText(row.getCell(mapping.nameCol)) : '';
    const normalizedUsn = normalizeUsn(usn);

    if (!normalizedUsn && !name) continue;
    if (/^(total|average|mean|max|min|summary|signature)/i.test(usn || name)) {
      continue;
    }

    let existingMarksCount = 0;
    for (const colIdx of Object.values(mapping.subparts)) {
      if (colIdx) {
        const val = getCellText(row.getCell(colIdx));
        if (val !== '') existingMarksCount++;
      }
    }

    students.push({
      rowIndex: r,
      usn,
      normalizedUsn,
      name,
      existingMarksCount,
    });
  }

  return {
    fileName,
    sheetNames,
    selectedSheet,
    headerRowIndex,
    parentHeaderRowIndex,
    dataStartRowIndex,
    columns,
    mapping,
    students,
    formulaColumns: Array.from(formulaColSet).sort((a, b) => a - b),
  };
}

function writeCellNumber(
  row: ExcelJS.Row,
  colIndex: number | null | undefined,
  value: number | null,
  preserveFormulas: boolean,
  isComputedTotal: boolean
) {
  if (!colIndex) return;
  const cell = row.getCell(colIndex);
  const existing = cell.value;

  if (
    preserveFormulas &&
    isComputedTotal &&
    typeof existing === 'object' &&
    existing !== null
  ) {
    if ('formula' in existing && typeof existing.formula === 'string') {
      cell.value = {
        formula: existing.formula,
        result: value ?? undefined,
      };
      return;
    }
    if ('sharedFormula' in existing && typeof existing.sharedFormula === 'string') {
      cell.value = {
        sharedFormula: existing.sharedFormula,
        result: value ?? undefined,
      };
      return;
    }
  }

  cell.value = value;
}

export async function exportUpdatedWorkbookClient(
  originalBuffer: ArrayBuffer,
  selectedSheet: string,
  mapping: ExcelColumnMapping,
  booklets: ExportBookletPayload[],
  options: ExportOptions
): Promise<Uint8Array> {
  const workbook = createWorkbook();
  await workbook.xlsx.load(originalBuffer);

  const worksheet =
    workbook.getWorksheet(selectedSheet) ?? workbook.worksheets[0];
  if (!worksheet) {
    throw new Error('Target worksheet not found in workbook.');
  }

  const unmatched: ExportBookletPayload[] = [];

  for (const booklet of booklets) {
    if (booklet.matchedRowIndex === null) {
      unmatched.push(booklet);
      continue;
    }

    const row = worksheet.getRow(booklet.matchedRowIndex);

    for (const q of booklet.questions) {
      for (const sub of SUBPART_KEYS) {
        const colIdx = mapping.subparts[`${q.questionNumber}${sub}`];
        if (!colIdx) continue;
        const rawMark = q.subparts[sub];
        const valueToWrite =
          rawMark !== null ? rawMark : options.blankForUnattempted ? null : 0;
        writeCellNumber(row, colIdx, valueToWrite, options.preserveFormulas, false);
      }

      const qTotalCol = mapping.questionTotals[`Q${q.questionNumber}`];
      if (qTotalCol) {
        const qVal = q.attempted
          ? q.calculatedTotal
          : options.blankForUnattempted
          ? null
          : 0;
        writeCellNumber(row, qTotalCol, qVal, options.preserveFormulas, true);
      }
    }

    for (const pair of booklet.pairSummaries) {
      const pairCol = mapping.pairTotals[`P${pair.pairIndex}`];
      if (pairCol) {
        const pairAttempted = pair.leftAttempted || pair.rightAttempted;
        const pVal = pairAttempted
          ? pair.countedTotal
          : options.blankForUnattempted
          ? null
          : 0;
        writeCellNumber(row, pairCol, pVal, options.preserveFormulas, true);
      }
    }

    if (mapping.grandTotalCol) {
      writeCellNumber(
        row,
        mapping.grandTotalCol,
        booklet.grandTotal,
        options.preserveFormulas,
        true
      );
    }

    row.commit();
  }

  if (options.includeUnmatchedSheet && unmatched.length > 0) {
    const existingUnmatched = workbook.getWorksheet('Unmatched Scans');
    if (existingUnmatched) {
      workbook.removeWorksheet(existingUnmatched.id);
    }

    const sheet = workbook.addWorksheet('Unmatched Scans');
    const headers: string[] = ['USN'];
    for (const q of QUESTION_NUMBERS) {
      for (const sub of SUBPART_KEYS) {
        headers.push(`${q}${sub}`);
      }
      headers.push(`Q${q} Total`);
    }
    headers.push('Q1/Q2', 'Q3/Q4', 'Q5/Q6', 'Q7/Q8', 'Grand Total');

    const headerRow = sheet.addRow(headers);
    headerRow.font = { bold: true };

    for (const item of unmatched) {
      const rowValues: Array<string | number | null> = [
        item.usn || '(Unreadable USN)',
      ];
      for (const q of item.questions) {
        for (const sub of SUBPART_KEYS) {
          rowValues.push(
            q.subparts[sub] !== null
              ? q.subparts[sub]
              : options.blankForUnattempted
              ? null
              : 0
          );
        }
        rowValues.push(
          q.attempted
            ? q.calculatedTotal
            : options.blankForUnattempted
            ? null
            : 0
        );
      }
      for (const pair of item.pairSummaries) {
        rowValues.push(pair.countedTotal);
      }
      rowValues.push(item.grandTotal);
      sheet.addRow(rowValues);
    }

    sheet.columns.forEach((col, idx) => {
      col.width = idx === 0 ? 18 : 9;
    });
  }

  const out = await workbook.xlsx.writeBuffer();
  return new Uint8Array(out);
}

export async function createTemplateWorkbookClient(): Promise<Uint8Array> {
  const workbook = createWorkbook();
  const sheet = workbook.addWorksheet('Marks');

  sheet.mergeCells('A1:G1');
  sheet.getCell('A1').value = 'MarkScan Exam Mark Sheet Template';
  sheet.getCell('A1').font = { bold: true, size: 13 };

  const headers: string[] = ['Sl. No.', 'USN', 'Student Name'];
  for (const q of QUESTION_NUMBERS) {
    for (const sub of SUBPART_KEYS) {
      headers.push(`${q}${sub}`);
    }
    headers.push(`Q${q} Total`);
  }
  headers.push('Q1/Q2', 'Q3/Q4', 'Q5/Q6', 'Q7/Q8', 'Grand Total');

  const headerRow = sheet.getRow(3);
  headers.forEach((label, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = label;
    cell.font = { bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF1F5F9' },
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
    cell.alignment = {
      horizontal: idx === 1 || idx === 2 ? 'left' : 'center',
      vertical: 'middle',
    };
  });
  headerRow.height = 24;

  for (let i = 1; i <= 60; i++) {
    const r = 3 + i;
    const row = sheet.getRow(r);
    row.getCell(1).value = i;
    row.getCell(1).alignment = { horizontal: 'center' };

    const qTotalLetters: string[] = [];
    let colCursor = 4;
    for (const _q of QUESTION_NUMBERS) {
      const startL = colIndexToLetter(colCursor);
      const endL = colIndexToLetter(colCursor + 3);
      const totCol = colCursor + 4;
      const totL = colIndexToLetter(totCol);
      qTotalLetters.push(totL);
      row.getCell(totCol).value = { formula: `SUM(${startL}${r}:${endL}${r})` };
      colCursor += 5;
    }

    const p1L = colIndexToLetter(colCursor);
    row.getCell(colCursor).value = {
      formula: `MAX(${qTotalLetters[0]}${r},${qTotalLetters[1]}${r})`,
    };
    const p2L = colIndexToLetter(colCursor + 1);
    row.getCell(colCursor + 1).value = {
      formula: `MAX(${qTotalLetters[2]}${r},${qTotalLetters[3]}${r})`,
    };
    const p3L = colIndexToLetter(colCursor + 2);
    row.getCell(colCursor + 2).value = {
      formula: `MAX(${qTotalLetters[4]}${r},${qTotalLetters[5]}${r})`,
    };
    const p4L = colIndexToLetter(colCursor + 3);
    row.getCell(colCursor + 3).value = {
      formula: `MAX(${qTotalLetters[6]}${r},${qTotalLetters[7]}${r})`,
    };
    row.getCell(colCursor + 4).value = {
      formula: `SUM(${p1L}${r}:${p4L}${r})`,
    };
    row.getCell(colCursor + 4).font = { bold: true };
  }

  sheet.columns.forEach((col, idx) => {
    if (idx === 0) col.width = 8;
    else if (idx === 1) col.width = 16;
    else if (idx === 2) col.width = 24;
    else if (idx >= 3 && idx < 43 && (idx - 3) % 5 === 4) col.width = 10;
    else if (idx >= 43) col.width = 11;
    else col.width = 6;
  });

  sheet.views = [{ state: 'frozen', xSplit: 3, ySplit: 3 }];

  const out = await workbook.xlsx.writeBuffer();
  return new Uint8Array(out);
}

export function triggerXlsxDownload(bytes: Uint8Array, fileName: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}

import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  normalizeMarkValue,
  normalizeUsn,
  recalculateQuestionsAndPairs,
  type ConfidenceLevel,
  type QuestionMarks,
  type PairSummary,
} from '../src/types/markscan.ts';

let cachedAi: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    throw new OcrApiError(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.',
      503
    );
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

export class OcrApiError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 500) {
    super(message);
    this.name = 'OcrApiError';
    this.statusCode = statusCode;
  }
}

interface RawOcrQuestion {
  questionNumber: number;
  a: number | null;
  b: number | null;
  c: number | null;
  d: number | null;
  handwrittenTotal: number | null;
}

interface RawOcrResponse {
  rawUsn: string;
  studentNameOnBooklet: string;
  questions: RawOcrQuestion[];
  handwrittenGrandTotal: number | null;
  confidence: ConfidenceLevel;
  warnings: string[];
}

export interface ExtractedBookletResult {
  usn: string;
  rawUsn: string;
  studentNameOnBooklet: string;
  questions: QuestionMarks[];
  pairSummaries: PairSummary[];
  grandTotal: number;
  handwrittenGrandTotal: number | null;
  confidence: ConfidenceLevel;
  warnings: string[];
}

const OCR_SYSTEM_INSTRUCTION = `You are a high-precision academic exam booklet table-OCR engine.
Your job is to inspect a photo of a handwritten university exam answer booklet cover/marks sheet (which may be rotated, skewed, or photographed from an angle) and accurately extract:
1. The student's USN / University Seat Number / Register No / Roll No (printed or handwritten in boxes or on a line). Read every alphanumeric character carefully (distinguish 0 vs O, 1 vs I, 5 vs S, 8 vs B, 2 vs Z based on standard university USN patterns like 1RV21CS045 or 4SF22AI012).
2. Student name if written on the booklet (empty string if not present).
3. The question-wise marks table for Q1 through Q8 and subparts a, b, c, d, plus the handwritten question total column if present.

Critical rules for table-aware extraction:
- Always return entries for all 8 questions (questionNumber 1 through 8).
- For each subpart (a, b, c, d):
  - If a numeric mark is written (including decimals like 4.5 or 7.5, or an explicit "0" / "00"), return that exact number.
  - If a cell is blank, has a dash "-", slash "/", "X", "NA", "AB", or was crossed out with no replacement, return null (do NOT invent 0 for unattempted/blank cells).
  - If a handwritten mark was crossed out and rewritten nearby, extract the final intended mark and add a short warning note in warnings.
- Read row and column alignments carefully: verify you do not shift marks horizontally across subparts or vertically across Q1-Q8 rows.
- If a handwritten total is written in the Question Total column or Grand Total box, extract it into handwrittenTotal / handwrittenGrandTotal; otherwise return null.
- Set confidence to "high" if USN and all marks are crisp and unambiguous, "medium" if any character/digit is faint or overwritten, and "low" if USN or multiple marks are blurry, cut off, or unreadable.`;

const OCR_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    rawUsn: {
      type: Type.STRING,
      description:
        'Exact USN / Register No / Roll No extracted from the booklet, preserving characters as seen.',
    },
    studentNameOnBooklet: {
      type: Type.STRING,
      description: 'Student name if visible on the booklet, or empty string.',
    },
    questions: {
      type: Type.ARRAY,
      description: 'Marks for questions 1 through 8.',
      items: {
        type: Type.OBJECT,
        properties: {
          questionNumber: {
            type: Type.INTEGER,
            description: 'Question number from 1 to 8.',
          },
          a: {
            type: Type.NUMBER,
            nullable: true,
            description: 'Mark for subpart a, or null if blank/unattempted.',
          },
          b: {
            type: Type.NUMBER,
            nullable: true,
            description: 'Mark for subpart b, or null if blank/unattempted.',
          },
          c: {
            type: Type.NUMBER,
            nullable: true,
            description: 'Mark for subpart c, or null if blank/unattempted.',
          },
          d: {
            type: Type.NUMBER,
            nullable: true,
            description: 'Mark for subpart d, or null if blank/unattempted.',
          },
          handwrittenTotal: {
            type: Type.NUMBER,
            nullable: true,
            description:
              'Handwritten total for this question if shown in a Total column, or null.',
          },
        },
        required: ['questionNumber', 'a', 'b', 'c', 'd', 'handwrittenTotal'],
      },
    },
    handwrittenGrandTotal: {
      type: Type.NUMBER,
      nullable: true,
      description: 'Handwritten grand total on the booklet cover if present, or null.',
    },
    confidence: {
      type: Type.STRING,
      description: 'Overall extraction confidence: high, medium, or low.',
    },
    warnings: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        'Specific OCR notes such as faint digits, crossed-out/rewritten marks, or unreadable USN characters.',
    },
  },
  required: [
    'rawUsn',
    'studentNameOnBooklet',
    'questions',
    'handwrittenGrandTotal',
    'confidence',
    'warnings',
  ],
};

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('DEADLINE_EXCEEDED');

      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      const delayMs = 800 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export async function extractBookletMarks(
  imageBuffer: Buffer,
  mimeType: string
): Promise<ExtractedBookletResult> {
  const ai = getAiClient();
  const base64Data = imageBuffer.toString('base64');

  let responseText: string | undefined;
  try {
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            {
              text: 'Extract the student USN and all handwritten question-wise marks (Q1 to Q8 with subparts a, b, c, d and any handwritten totals) from this exam booklet photo.',
            },
          ],
        },
        config: {
          systemInstruction: OCR_SYSTEM_INSTRUCTION,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: OCR_RESPONSE_SCHEMA,
        },
      })
    );
    responseText = response.text;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (
      message.includes('PERMISSION_DENIED') ||
      message.includes('API_KEY_INVALID') ||
      message.includes('API key not valid')
    ) {
      throw new OcrApiError(
        'Gemini API key is invalid or missing permissions. Please verify GEMINI_API_KEY in Settings > Secrets.',
        403
      );
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      throw new OcrApiError(
        'Gemini API rate limit or quota reached. Please wait a moment and retry failed booklets.',
        429
      );
    }
    throw new OcrApiError(`OCR extraction failed: ${message}`, 502);
  }

  if (!responseText) {
    throw new OcrApiError('OCR model returned an empty response.', 502);
  }

  let parsed: RawOcrResponse;
  try {
    parsed = JSON.parse(responseText) as RawOcrResponse;
  } catch {
    throw new OcrApiError('OCR model returned malformed JSON.', 502);
  }

  const rawUsn = typeof parsed.rawUsn === 'string' ? parsed.rawUsn.trim() : '';
  const usn = normalizeUsn(rawUsn);
  const studentNameOnBooklet =
    typeof parsed.studentNameOnBooklet === 'string'
      ? parsed.studentNameOnBooklet.trim()
      : '';
  const handwrittenGrandTotal = normalizeMarkValue(parsed.handwrittenGrandTotal);

  const rawQuestions = Array.isArray(parsed.questions)
    ? parsed.questions.map((q) => ({
        questionNumber: Number(q.questionNumber),
        subparts: {
          a: normalizeMarkValue(q.a),
          b: normalizeMarkValue(q.b),
          c: normalizeMarkValue(q.c),
          d: normalizeMarkValue(q.d),
        },
        handwrittenTotal: normalizeMarkValue(q.handwrittenTotal),
      }))
    : [];

  const { questions, pairSummaries, grandTotal, computedWarnings } =
    recalculateQuestionsAndPairs(rawQuestions, handwrittenGrandTotal);

  const modelWarnings = Array.isArray(parsed.warnings)
    ? parsed.warnings
        .filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
        .map((w) => w.trim())
    : [];

  if (!usn) {
    modelWarnings.unshift('USN could not be detected clearly from this photo.');
  }

  const allWarnings = Array.from(new Set([...modelWarnings, ...computedWarnings]));

  const confidence: ConfidenceLevel =
    parsed.confidence === 'high' ||
    parsed.confidence === 'medium' ||
    parsed.confidence === 'low'
      ? parsed.confidence
      : usn
      ? 'medium'
      : 'low';

  return {
    usn,
    rawUsn,
    studentNameOnBooklet,
    questions,
    pairSummaries,
    grandTotal,
    handwrittenGrandTotal,
    confidence: !usn ? 'low' : confidence,
    warnings: allWarnings,
  };
}

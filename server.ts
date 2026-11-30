import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import {
  createTemplateWorkbook,
  exportUpdatedWorkbook,
  inspectWorkbook,
} from './server/excelService.ts';
import { extractBookletMarks, OcrApiError } from './server/geminiOcr.ts';
import type {
  ExcelColumnMapping,
  ExportBookletPayload,
  ExportOptions,
} from './src/types/markscan.ts';

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const EXT_TO_IMAGE_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
};

function resolveImageMimeType(file: Express.Multer.File): string | null {
  const mime = (file.mimetype || '').toLowerCase().trim();
  if (ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
    return mime === 'image/jpg' ? 'image/jpeg' : mime;
  }
  const ext = path.extname(file.originalname || '').toLowerCase();
  return EXT_TO_IMAGE_MIME[ext] ?? null;
}

const uploadExcel = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (
      ext === '.xlsx' ||
      file.mimetype ===
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ) {
      cb(null, true);
    } else {
      cb(new Error('Please upload a valid .xlsx Excel workbook.'));
    }
  },
});

const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const resolved = resolveImageMimeType(file);
    if (resolved) {
      cb(null, true);
    } else {
      cb(
        new Error(
          `Unsupported image format (${file.mimetype || path.extname(file.originalname) || 'unknown'}). Supported formats: JPG, PNG, WEBP, HEIC.`
        )
      );
    }
  },
});

function sanitizeDownloadFilename(name: string): string {
  const base = path.basename(name, path.extname(name)).replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${base || 'MarkScan'}_Updated.xlsx`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/excel/template', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const buffer = await createTemplateWorkbook();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="MarkScan_Template.xlsx"'
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/excel/inspect',
    uploadExcel.single('workbook'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'No Excel workbook file uploaded.' });
          return;
        }

        const sheetName =
          typeof req.body?.sheetName === 'string' && req.body.sheetName.trim()
            ? req.body.sheetName.trim()
            : undefined;
        const headerRowRaw = req.body?.headerRowIndex
          ? Number(req.body.headerRowIndex)
          : undefined;
        const headerRowIndex =
          headerRowRaw && Number.isInteger(headerRowRaw) && headerRowRaw > 0
            ? headerRowRaw
            : undefined;

        const usnColRaw = req.body?.usnCol ? Number(req.body.usnCol) : undefined;
        const usnColOverride =
          usnColRaw && Number.isInteger(usnColRaw) && usnColRaw > 0
            ? usnColRaw
            : undefined;

        const nameColRaw = req.body?.nameCol ? Number(req.body.nameCol) : undefined;
        const nameColOverride =
          nameColRaw && Number.isInteger(nameColRaw) && nameColRaw > 0
            ? nameColRaw
            : undefined;

        const summary = await inspectWorkbook(
          req.file.buffer,
          req.file.originalname,
          sheetName,
          headerRowIndex,
          usnColOverride,
          nameColOverride
        );
        res.json(summary);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/excel/export',
    uploadExcel.single('workbook'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'Original Excel workbook file is required.' });
          return;
        }

        if (typeof req.body?.payload !== 'string') {
          res.status(400).json({ error: 'Missing export payload.' });
          return;
        }

        const payload = JSON.parse(req.body.payload) as {
          selectedSheet: string;
          mapping: ExcelColumnMapping;
          booklets: ExportBookletPayload[];
          options: ExportOptions;
        };

        if (!payload || !payload.mapping || !Array.isArray(payload.booklets)) {
          res.status(400).json({ error: 'Invalid export payload structure.' });
          return;
        }

        const options: ExportOptions = {
          preserveFormulas: Boolean(payload.options?.preserveFormulas ?? true),
          includeUnmatchedSheet: Boolean(payload.options?.includeUnmatchedSheet ?? true),
          blankForUnattempted: Boolean(payload.options?.blankForUnattempted ?? true),
        };

        const outBuffer = await exportUpdatedWorkbook(
          req.file.buffer,
          payload.selectedSheet,
          payload.mapping,
          payload.booklets,
          options
        );

        const outName = sanitizeDownloadFilename(req.file.originalname);
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader('Content-Disposition', `attachment; filename="${outName}"`);
        res.send(outBuffer);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/ocr/scan',
    uploadImage.single('image'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'No booklet photo uploaded.' });
          return;
        }

        const mimeType = resolveImageMimeType(req.file) ?? 'image/jpeg';
        const result = await extractBookletMarks(req.file.buffer, mimeType);
        res.json(result);
      } catch (err) {
        console.error('[OCR /api/ocr/scan error]', err);
        if (err instanceof OcrApiError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        next(err);
      }
    }
  );

  // Prevent any unmatched /api/* route from falling through to Vite or static HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // API error handler returning clean JSON
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    console.error(`[API Error ${req.method} ${req.path}]`, err);
    if (err instanceof multer.MulterError) {
      const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      const msg =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'File is too large (max 25 MB).'
          : `Upload error: ${err.message}`;
      res.status(status).json({ error: msg });
      return;
    }
    const message =
      err instanceof Error ? err.message : 'An unexpected server error occurred.';
    res.status(400).json({ error: message });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`MarkScan server listening on http://localhost:${PORT}`);
  });
  server.requestTimeout = 120_000;
  server.headersTimeout = 120_000;
  server.keepAliveTimeout = 65_000;
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

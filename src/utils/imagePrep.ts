const MAX_DIMENSION = 2048;
const MAX_UNCOMPRESSED_BYTES = 1.5 * 1024 * 1024; // 1.5 MB
const JPEG_QUALITY = 0.88;

async function decodeImage(
  file: File
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; close?: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: 'from-image',
      });
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        close: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        close: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode image in browser.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Downscales large phone camera photos and converts bulky PNGs/JPEGs into
 * a crisp <= 2048px JPEG before uploading so OCR scans stay fast and reliable.
 * Falls back to the original File if the browser cannot decode it (e.g. HEIC on non-Safari).
 */
export async function prepareBookletImage(file: File): Promise<File> {
  try {
    const decoded = await decodeImage(file);
    try {
      const { width, height } = decoded;
      if (!width || !height) return file;

      const longestSide = Math.max(width, height);
      const needsResize = longestSide > MAX_DIMENSION;
      const needsCompression = file.size > MAX_UNCOMPRESSED_BYTES;

      if (!needsResize && !needsCompression) {
        return file;
      }

      const scale = needsResize ? MAX_DIMENSION / longestSide : 1;
      const targetWidth = Math.max(1, Math.round(width * scale));
      const targetHeight = Math.max(1, Math.round(height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;

      const ctx = canvas.getContext('2d');
      if (!ctx) return file;

      // White background prevents transparent PNGs from turning black in JPEG
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      decoded.draw(ctx, targetWidth, targetHeight);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY)
      );
      if (!blob) return file;

      // Keep original if re-encoding didn't resize and somehow grew larger
      if (!needsResize && blob.size >= file.size) {
        return file;
      }

      const baseName = file.name.replace(/\.[^.]+$/, '') || 'booklet';
      return new File([blob], `${baseName}.jpg`, {
        type: 'image/jpeg',
        lastModified: file.lastModified,
      });
    } finally {
      decoded.close?.();
    }
  } catch {
    return file;
  }
}

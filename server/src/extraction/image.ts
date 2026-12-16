import { createRequire } from 'node:module';
import path from 'node:path';
import sharp from 'sharp';
import { createWorker, OEM } from 'tesseract.js';
import { ExtractionError, type Extractor } from './types';

/** English only. The data is installed with the app, so nothing is downloaded. */
const LANGUAGE_DATA = path.join(
  path.dirname(createRequire(import.meta.url).resolve('@tesseract.js-data/eng/package.json')),
  '4.0.0_best_int',
);

/** Small text is misread more often, so small images are enlarged to about this size. */
const TARGET_PIXELS = 2400;
const MAX_ENLARGEMENT = 4;
const TIMEOUT_MS = 60_000;

export const imageExtractor: Extractor = {
  async extract(content, { maxImageMegapixels }) {
    const prepared = await prepare(content, maxImageMegapixels);
    const { text, confidence } = await recognise(prepared);
    if (text.trim() === '') {
      throw new ExtractionError('no_text', 'No readable text was found in this image.');
    }
    return {
      segments: [{ text: text.trim(), location: { kind: 'image' } }],
      context: null,
      warning: null,
      ocrConfidence: Math.round(confidence),
    };
  },
};

/** Turns the image upright, makes it grey and enlarges it if it is small. */
async function prepare(content: Buffer, maxMegapixels: number): Promise<Buffer> {
  try {
    // Reads only the header, so the size is known before anything is unpacked.
    const { width, height, format } = await sharp(content, { limitInputPixels: false }).metadata();
    if (format !== 'png' && format !== 'jpeg') throw corrupt();
    if (width * height > maxMegapixels * 1_000_000) {
      throw new ExtractionError(
        'image_too_large',
        `This image has more than ${maxMegapixels} megapixels. Save a smaller version and try again.`,
      );
    }
    const longest = Math.max(width, height);
    const scale = Math.min(MAX_ENLARGEMENT, Math.max(1, TARGET_PIXELS / longest));
    return await sharp(content)
      // Photos store which way is up separately. This applies it.
      .rotate()
      .flatten({ background: 'white' })
      .grayscale()
      .resize({ width: Math.round(longest * scale), height: Math.round(longest * scale), fit: 'inside' })
      .png()
      .toBuffer();
  } catch (error) {
    if (error instanceof ExtractionError) throw error;
    throw corrupt();
  }
}

async function recognise(image: Buffer): Promise<{ text: string; confidence: number }> {
  const worker = await createWorker('eng', OEM.LSTM_ONLY, {
    langPath: LANGUAGE_DATA,
    gzip: true,
    cacheMethod: 'none',
    errorHandler: () => {}, // The same error is also thrown below.
  });
  let timer: NodeJS.Timeout | undefined;
  try {
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new ExtractionError('timeout', 'Reading this image took too long.')),
        TIMEOUT_MS,
      );
    });
    // Without a resolution the library prints a warning for every image.
    await worker.setParameters({ user_defined_dpi: '300' });
    const { data } = await Promise.race([worker.recognize(image), timeout]);
    return { text: data.text, confidence: data.confidence };
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}

function corrupt(): ExtractionError {
  return new ExtractionError('corrupt_file', 'This image is damaged and could not be opened.');
}

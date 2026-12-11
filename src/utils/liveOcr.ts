import { processDocumentCanvas, type CornerPoint, warpPerspectiveQuad } from './docScanner';

export interface OcrExtractionResult {
  text: string;
  engine: 'native-text-detector' | 'tesseract-wasm';
  confidence?: number;
}

declare global {
  interface Window {
    TextDetector?: new () => {
      detect(image: ImageBitmapSource): Promise<Array<{ rawValue: string }>>;
    };
  }
}

let tesseractWorkerPromise: Promise<any> | null = null;

async function getTesseractWorker() {
  if (!tesseractWorkerPromise) {
    tesseractWorkerPromise = (async () => {
      const Tesseract = await import(
        /* @vite-ignore */ 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.esm.min.js'
      );
      const createWorker = Tesseract.createWorker || Tesseract.default?.createWorker;
      const worker = await createWorker('eng');
      return worker;
    })();
  }
  return tesseractWorkerPromise;
}

/**
 * Captures the current video frame (with optional 4-corner crop), enhances contrast
 * for crisp character edges, and extracts text 100% client-side.
 */
export async function extractTextFromVideoFrame(
  video: HTMLVideoElement,
  cropCorners?: [CornerPoint, CornerPoint, CornerPoint, CornerPoint]
): Promise<OcrExtractionResult> {
  if (!video || !video.videoWidth) {
    throw new Error('Wait for the live phone camera feed before grabbing text.');
  }

  let rawCanvas: HTMLCanvasElement;
  if (cropCorners) {
    rawCanvas = warpPerspectiveQuad(video, cropCorners);
  } else {
    rawCanvas = document.createElement('canvas');
    rawCanvas.width = video.videoWidth;
    rawCanvas.height = video.videoHeight;
    rawCanvas.getContext('2d')?.drawImage(video, 0, 0, rawCanvas.width, rawCanvas.height);
  }

  const enhancedCanvas = processDocumentCanvas(rawCanvas, 'crisp-doc');

  // Tier 1: Hardware-accelerated Chrome/Edge TextDetector API (instant, zero download)
  if (typeof window !== 'undefined' && typeof window.TextDetector === 'function') {
    try {
      const detector = new window.TextDetector();
      const blocks = await detector.detect(enhancedCanvas);
      const combined = blocks
        .map((b) => (b.rawValue || '').trim())
        .filter(Boolean)
        .join('\n');

      if (combined) {
        return { text: combined, engine: 'native-text-detector' };
      }
    } catch {
      // Fall through to Tesseract WASM if TextDetector flag is disabled
    }
  }

  // Tier 2: Universal Tesseract.js WASM fallback
  const worker = await getTesseractWorker();
  const { data } = await worker.recognize(enhancedCanvas);
  const cleanedText = (data?.text || '').trim();

  if (!cleanedText) {
    throw new Error('No readable text detected. Move closer or improve lighting and try again.');
  }

  return {
    text: cleanedText,
    engine: 'tesseract-wasm',
    confidence: Math.round(data?.confidence || 0)
  };
}
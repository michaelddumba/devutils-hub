import { createWorker, type Worker } from 'tesseract.js';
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

let tesseractWorkerPromise: Promise<Worker> | null = null;

function resolveLocalAssetPath(subpath: string): string {
  if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.getURL === 'function') {
    return chrome.runtime.getURL(`tesseract/${subpath}`);
  }
  return `/tesseract/${subpath}`;
}

async function getTesseractWorker(): Promise<Worker> {
  if (!tesseractWorkerPromise) {
    tesseractWorkerPromise = createWorker('eng', 1, {
      workerPath: resolveLocalAssetPath('worker.min.js'),
      corePath: resolveLocalAssetPath(''),
      langPath: resolveLocalAssetPath(''),
      workerBlobURL: false
    });
  }
  return tesseractWorkerPromise;
}

/**
 * Captures the current video frame (with optional 4-corner crop), enhances contrast
 * for crisp character edges, and extracts text 100% client-side using local WASM.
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

  // Tier 1: Hardware-accelerated Chrome/Edge TextDetector API (instant)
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
      // Fall through to local Tesseract WASM
    }
  }

  // Tier 2: Local Tesseract.js WASM worker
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

export const OCR_TARGET_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'sw', label: 'Swahili' },
  { code: 'lg', label: 'Luganda' },
  { code: 'ar', label: 'Arabic' },
  { code: 'hi', label: 'Hindi' },
  { code: 'zh-CN', label: 'Chinese' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'ru', label: 'Russian' }
];

/**
 * Translates OCR-extracted text into targetLang using instant cloud translation
 * with automatic fallback to Chrome's built-in on-device Translator API.
 */
export async function translateOcrText(text: string, targetLang: string): Promise<string> {
  const cleaned = text.trim();
  if (!cleaned) return '';

  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
      targetLang
    )}&dt=t&q=${encodeURIComponent(cleaned)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (Array.isArray(data?.[0])) {
      const translated = data[0].map((seg: any) => seg?.[0] || '').join('').trim();
      if (translated) return translated;
    }
  } catch {
    // Fallback to Chrome Built-in On-Device Translator API
    const TranslatorCtor = (window as any).Translator;
    if (TranslatorCtor) {
      try {
        const translator = await TranslatorCtor.create({
          sourceLanguage: 'en',
          targetLanguage: targetLang
        });
        const out = await translator.translate(cleaned);
        if (out) return out;
      } catch {
        // Ignore if unavailable
      }
    }
  }

  throw new Error('Translation failed. Check your connection and try again.');
}
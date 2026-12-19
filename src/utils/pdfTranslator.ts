import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import { createWorker, type Worker } from 'tesseract.js';

export interface SupportedLanguage {
  code: string;
  label: string;
  rtl?: boolean;
}

export const SUPPORTED_LANGUAGES: SupportedLanguage[] = [
  { code: 'auto', label: 'Auto-Detect Source' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Spanish (Español)' },
  { code: 'fr', label: 'French (Français)' },
  { code: 'de', label: 'German (Deutsch)' },
  { code: 'pt', label: 'Portuguese (Português)' },
  { code: 'it', label: 'Italian (Italiano)' },
  { code: 'nl', label: 'Dutch (Nederlands)' },
  { code: 'sw', label: 'Swahili (Kiswahili)' },
  { code: 'lg', label: 'Luganda' },
  { code: 'ar', label: 'Arabic (العربية)', rtl: true },
  { code: 'hi', label: 'Hindi (हिन्दी)' },
  { code: 'zh-CN', label: 'Chinese Simplified (简体中文)' },
  { code: 'ja', label: 'Japanese (日本語)' },
  { code: 'ko', label: 'Korean (한국어)' },
  { code: 'ru', label: 'Russian (Русский)' },
  { code: 'tr', label: 'Turkish (Türkçe)' },
  { code: 'pl', label: 'Polish (Polski)' },
  { code: 'vi', label: 'Vietnamese (Tiếng Việt)' },
  { code: 'id', label: 'Indonesian (Bahasa Indonesia)' }
];

interface GroupedLine {
  text: string;
  pdfX: number;
  pdfY: number;
  boxWidth: number;
  fontSize: number;
  isBold: boolean;
  textColor: { r: number; g: number; b: number };
  bgColor: { r: number; g: number; b: number };
}

let ocrWorkerPromise: Promise<Worker> | null = null;

async function getLocalOcrWorker(): Promise<Worker> {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = createWorker('eng', 1, {
      workerPath: '/tesseract/worker.min.js',
      corePath: '/tesseract/',
      langPath: '/tesseract/',
      workerBlobURL: false
    });
  }
  return ocrWorkerPromise;
}

function sampleBoxColors(
  ctx: CanvasRenderingContext2D | null,
  sx: number,
  sy: number,
  sw: number,
  sh: number
) {
  let textColor = { r: 0.1, g: 0.1, b: 0.1 };
  let bgColor = { r: 1, g: 1, b: 1 };
  if (!ctx) return { textColor, bgColor };

  try {
    const cx = Math.max(0, Math.min(ctx.canvas.width - 2, Math.round(sx)));
    const cy = Math.max(0, Math.min(ctx.canvas.height - 2, Math.round(sy)));
    const cw = Math.max(1, Math.min(ctx.canvas.width - cx, Math.round(sw)));
    const ch = Math.max(1, Math.min(ctx.canvas.height - cy, Math.round(sh)));

    const imgData = ctx.getImageData(cx, cy, cw, ch).data;
    let minLum = 999;
    let maxLum = -1;
    let dR = 25,
      dG = 25,
      dB = 25;
    let lR = 255,
      lG = 255,
      lB = 255;

    for (let k = 0; k < imgData.length; k += 4) {
      const r = imgData[k];
      const g = imgData[k + 1];
      const b = imgData[k + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum < minLum) {
        minLum = lum;
        dR = r;
        dG = g;
        dB = b;
      }
      if (lum > maxLum) {
        maxLum = lum;
        lR = r;
        lG = g;
        lB = b;
      }
    }
    textColor = { r: dR / 255, g: dG / 255, b: dB / 255 };
    bgColor = { r: lR / 255, g: lG / 255, b: lB / 255 };
  } catch {
    // Keep defaults
  }

  return { textColor, bgColor };
}

async function extractScannedPageLines(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D | null,
  renderScale: number,
  pdfPageHeight: number
): Promise<GroupedLine[]> {
  const worker = await getLocalOcrWorker();
  const { data } = await worker.recognize(canvas, {}, { blocks: true });
  const lines: GroupedLine[] = [];

  for (const block of data.blocks || []) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        const text = (line.text || '').trim();
        if (!text || line.confidence < 35) continue;

        const { x0, y0, x1, y1 } = line.bbox;
        const boxWpx = Math.max(8, x1 - x0);
        const boxHpx = Math.max(8, y1 - y0);

        const pdfX = x0 / renderScale;
        const boxWidth = boxWpx / renderScale;
        const fontSize = Math.max(6, (boxHpx / renderScale) * 0.82);
        const pdfY = pdfPageHeight - y1 / renderScale + fontSize * 0.15;

        const { textColor, bgColor } = sampleBoxColors(ctx, x0, y0, boxWpx, boxHpx);

        lines.push({
          text,
          pdfX,
          pdfY,
          boxWidth,
          fontSize,
          isBold: false,
          textColor,
          bgColor
        });
      }
    }
  }

  return lines;
}

function normalizeDetectedLangCode(rawCode: string): string {
  const lower = rawCode.trim().toLowerCase();
  if (lower === 'zh' || lower === 'zh-cn' || lower === 'zh-hans') return 'zh-CN';
  const exact = SUPPORTED_LANGUAGES.find((l) => l.code.toLowerCase() === lower);
  if (exact) return exact.code;
  const base = lower.split('-')[0];
  const baseMatch = SUPPORTED_LANGUAGES.find((l) => l.code.toLowerCase() === base);
  return baseMatch ? baseMatch.code : rawCode;
}

/**
 * Picks the longest real prose sentences from the page (ignoring short codes/headers)
 * and queries Google's language detector + Chrome's built-in LanguageDetector API.
 */
export async function detectDocumentLanguage(sampleLines: string[]): Promise<string | null> {
  const proseSample = [...sampleLines]
    .filter((l) => l.trim().length >= 12 && !/^https?:\/\//i.test(l.trim()))
    .sort((a, b) => b.length - a.length)
    .slice(0, 6)
    .join('. ')
    .slice(0, 600);

  if (!proseSample) return null;

  // 1. Try Chrome Built-in LanguageDetector API first (instant, on-device)
  const LanguageDetectorCtor = (window as any).LanguageDetector;
  if (LanguageDetectorCtor) {
    try {
      const detector = await LanguageDetectorCtor.create();
      const results = await detector.detect(proseSample);
      const top = results?.[0];
      if (top?.detectedLanguage && top.detectedLanguage !== 'und' && top.confidence > 0.4) {
        return normalizeDetectedLangCode(top.detectedLanguage);
      }
    } catch {
      // Fall through to network detector
    }
  }

  // 2. Query Google gtx endpoint with dt=t
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q=${encodeURIComponent(
      proseSample
    )}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const rawDetected = data?.[2] || data?.[8]?.[0]?.[0];
    if (typeof rawDetected === 'string' && rawDetected.length >= 2) {
      return normalizeDetectedLangCode(rawDetected);
    }
  } catch {
    // Ignore network errors
  }

  return null;
}

async function translateSingleLine(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<string> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
    sourceLang
  )}&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (Array.isArray(data?.[0])) {
    const out = data[0].map((seg: any) => seg?.[0] || '').join('').trim();
    if (out) return out;
  }
  return text;
}

async function translateBatchStrings(
  lines: string[],
  sourceLang: string,
  targetLang: string,
  onLanguageDetected?: (langCode: string) => void
): Promise<string[]> {
  if (lines.length === 0) return [];

  let resolvedSource = sourceLang;
  if (sourceLang === 'auto') {
    const detected = await detectDocumentLanguage(lines);
    if (detected) {
      resolvedSource = detected;
      onLanguageDetected?.(detected);
    }
  }

  if (resolvedSource === targetLang) {
    return [...lines];
  }

  const DELIM = '\n@@\n';
  const results: string[] = [];
  const CHUNK_SIZE = 15;

  for (let i = 0; i < lines.length; i += CHUNK_SIZE) {
    const slice = lines.slice(i, i + CHUNK_SIZE);
    const joined = slice.join(DELIM);

    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
        resolvedSource
      )}&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(joined)}`;

      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      // If we still hadn't resolved sourceLang, grab it from the first batch response
      if (resolvedSource === 'auto') {
        const batchDetected = data?.[2] || data?.[8]?.[0]?.[0];
        if (typeof batchDetected === 'string' && batchDetected.length >= 2) {
          resolvedSource = normalizeDetectedLangCode(batchDetected);
          onLanguageDetected?.(resolvedSource);
        }
      }

      const fullTranslated: string = Array.isArray(data?.[0])
        ? data[0].map((seg: any) => seg?.[0] || '').join('')
        : '';

      const splitParts = fullTranslated.split(/\s*@@\s*/);
      if (splitParts.length === slice.length) {
        results.push(...splitParts.map((s, idx) => s.trim() || slice[idx]));
        continue;
      }

      const individual = await Promise.all(
        slice.map((line) => translateSingleLine(line, resolvedSource, targetLang).catch(() => line))
      );
      results.push(...individual);
    } catch {
      const TranslatorCtor = (window as any).Translator;
      if (TranslatorCtor && resolvedSource !== 'auto') {
        try {
          const translator = await TranslatorCtor.create({
            sourceLanguage: resolvedSource,
            targetLanguage: targetLang
          });
          for (const line of slice) {
            const out = await translator.translate(line);
            results.push(out || line);
          }
          continue;
        } catch {
          // Keep originals
        }
      }
      results.push(...slice);
    }
  }

  return results;
}

async function renderUnicodeLinePng(
  text: string,
  fontSizePt: number,
  maxBoxWidthPt: number,
  isBold: boolean,
  color: { r: number; g: number; b: number },
  isRtl: boolean
): Promise<{ pngBytes: Uint8Array; drawWidthPt: number; drawHeightPt: number }> {
  const scale = 3;
  const fontPx = Math.round(fontSizePt * scale);
  const weight = isBold ? '700' : '400';
  const fontFamily =
    'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Arabic", "Noto Sans CJK SC", "Noto Sans Devanagari", sans-serif';

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d')!;
  mCtx.font = `${weight} ${fontPx}px ${fontFamily}`;
  const rawWidthPx = Math.max(8, Math.ceil(mCtx.measureText(text).width));

  const maxWidthPx = Math.max(16, Math.ceil(maxBoxWidthPt * scale));
  const widthScale = rawWidthPx > maxWidthPx ? maxWidthPx / rawWidthPx : 1;
  const effectiveFontPx = Math.max(14, Math.round(fontPx * widthScale));

  mCtx.font = `${weight} ${effectiveFontPx}px ${fontFamily}`;
  const finalWidthPx = Math.min(maxWidthPx, Math.max(8, Math.ceil(mCtx.measureText(text).width) + 6));
  const finalHeightPx = Math.max(16, Math.ceil(fontSizePt * scale * 1.35));

  const canvas = document.createElement('canvas');
  canvas.width = finalWidthPx;
  canvas.height = finalHeightPx;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = `${weight} ${effectiveFontPx}px ${fontFamily}`;
  ctx.fillStyle = `rgb(${Math.round(color.r * 255)}, ${Math.round(color.g * 255)}, ${Math.round(
    color.b * 255
  )})`;
  ctx.textBaseline = 'alphabetic';

  if (isRtl) {
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillText(text, canvas.width - 2, Math.round(fontSizePt * scale * 1.02));
  } else {
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillText(text, 1, Math.round(fontSizePt * scale * 1.02));
  }

  const dataUrl = canvas.toDataURL('image/png');
  const bin = atob(dataUrl.split(',')[1]);
  const pngBytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));

  return {
    pngBytes,
    drawWidthPt: finalWidthPx / scale,
    drawHeightPt: finalHeightPx / scale
  };
}

export async function translatePdfDocument(
  pdfBuffer: ArrayBuffer,
  options: {
    sourceLang: string;
    targetLang: string;
    applyToAllPages: boolean;
    targetPageIndex: number;
    onProgress?: (msg: string) => void;
    onLanguageDetected?: (langCode: string) => void;
  }
): Promise<Uint8Array> {
  const {
    sourceLang,
    targetLang,
    applyToAllPages,
    targetPageIndex,
    onProgress,
    onLanguageDetected
  } = options;

  const loadingTask = pdfjsLib.getDocument({ data: pdfBuffer.slice(0) });
  const pdfJsDoc = await loadingTask.promise;
  const pdfLibDoc = await PDFDocument.load(pdfBuffer.slice(0));

  const regularFont = await pdfLibDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfLibDoc.embedFont(StandardFonts.HelveticaBold);
  const isRtlTarget = Boolean(SUPPORTED_LANGUAGES.find((l) => l.code === targetLang)?.rtl);

  const startPage = applyToAllPages ? 0 : targetPageIndex;
  const endPage = applyToAllPages ? pdfJsDoc.numPages - 1 : targetPageIndex;
  const RENDER_SCALE = 1.5;

  let activeSourceLang = sourceLang;

  for (let pIdx = startPage; pIdx <= endPage; pIdx++) {
    onProgress?.(`Analyzing page ${pIdx + 1} of ${pdfJsDoc.numPages}...`);

    const jsPage = await pdfJsDoc.getPage(pIdx + 1);
    const libPage = pdfLibDoc.getPage(pIdx);
    const viewport = jsPage.getViewport({ scale: RENDER_SCALE });

    const offCanvas = document.createElement('canvas');
    offCanvas.width = viewport.width;
    offCanvas.height = viewport.height;
    const offCtx = offCanvas.getContext('2d');
    if (offCtx) {
      await jsPage.render({ canvasContext: offCtx, viewport, canvas: offCanvas }).promise;
    }

    const textContent = await jsPage.getTextContent();
    const rawSpans: GroupedLine[] = [];

    for (const item of textContent.items as any[]) {
      if (!item.str || !item.str.trim()) continue;

      const pdfX = item.transform[4];
      const pdfY = item.transform[5];
      const fontSize = Math.max(
        5,
        Math.sqrt(item.transform[0] * item.transform[0] + item.transform[1] * item.transform[1])
      );
      const boxWidth = Math.max(10, item.width || fontSize * item.str.length * 0.5);

      const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const { textColor, bgColor } = sampleBoxColors(
        offCtx,
        tx[4],
        tx[5] - fontSize * 1.05,
        boxWidth * (viewport.width / jsPage.view[2]),
        fontSize * 1.25
      );

      const fontStr = (item.fontName || '').toLowerCase();
      const isBold =
        fontStr.includes('bold') || fontStr.includes('black') || fontStr.includes('heavy');

      rawSpans.push({
        text: item.str,
        pdfX,
        pdfY,
        boxWidth,
        fontSize,
        isBold,
        textColor,
        bgColor
      });
    }

    let groupedLines: GroupedLine[] = [];

    if (rawSpans.length === 0) {
      onProgress?.(`Running local OCR on scanned page ${pIdx + 1}...`);
      groupedLines = await extractScannedPageLines(
        offCanvas,
        offCtx,
        RENDER_SCALE,
        libPage.getHeight()
      );
    } else {
      rawSpans.sort((a, b) => {
        if (Math.abs(a.pdfY - b.pdfY) > Math.min(a.fontSize, b.fontSize) * 0.35) {
          return b.pdfY - a.pdfY;
        }
        return a.pdfX - b.pdfX;
      });

      for (const span of rawSpans) {
        const prev = groupedLines[groupedLines.length - 1];
        const sameBaseline = prev && Math.abs(prev.pdfY - span.pdfY) <= prev.fontSize * 0.35;
        const gap = prev ? span.pdfX - (prev.pdfX + prev.boxWidth) : 9999;

        if (prev && sameBaseline && gap >= -span.fontSize * 0.5 && gap <= span.fontSize * 2.2) {
          const needsSpace = gap > span.fontSize * 0.15 && !prev.text.endsWith(' ');
          prev.text = `${prev.text}${needsSpace ? ' ' : ''}${span.text}`;
          prev.boxWidth = Math.max(prev.boxWidth, span.pdfX + span.boxWidth - prev.pdfX);
        } else {
          groupedLines.push({ ...span });
        }
      }
    }

    const translatableIndices: number[] = [];
    const textsToTranslate: string[] = [];

    groupedLines.forEach((line, idx) => {
      const cleaned = line.text.trim();
      if (/[\p{L}]{2,}/u.test(cleaned)) {
        translatableIndices.push(idx);
        textsToTranslate.push(cleaned);
      }
    });

    if (translatableIndices.length === 0) continue;

    onProgress?.(`Translating ${translatableIndices.length} lines on page ${pIdx + 1}...`);
    const translatedStrings = await translateBatchStrings(
      textsToTranslate,
      activeSourceLang,
      targetLang,
      (detectedCode) => {
        activeSourceLang = detectedCode;
        onLanguageDetected?.(detectedCode);
      }
    );

    for (let tIdx = 0; tIdx < translatableIndices.length; tIdx++) {
      const lineIdx = translatableIndices[tIdx];
      const line = groupedLines[lineIdx];
      const translated = (translatedStrings[tIdx] || line.text).trim();

      libPage.drawRectangle({
        x: line.pdfX - 1,
        y: line.pdfY - line.fontSize * 0.22,
        width: line.boxWidth + 2,
        height: line.fontSize * 1.18,
        color: rgb(line.bgColor.r, line.bgColor.g, line.bgColor.b)
      });

      const hasNonWinAnsi = /[^\x20-\x7E\xA0-\xFF]/.test(translated);

      if (hasNonWinAnsi) {
        const { pngBytes, drawWidthPt, drawHeightPt } = await renderUnicodeLinePng(
          translated,
          line.fontSize,
          line.boxWidth,
          line.isBold,
          line.textColor,
          isRtlTarget
        );
        const pngImg = await pdfLibDoc.embedPng(pngBytes);
        const drawX = isRtlTarget
          ? Math.max(line.pdfX, line.pdfX + line.boxWidth - drawWidthPt)
          : line.pdfX;

        libPage.drawImage(pngImg, {
          x: drawX,
          y: line.pdfY - line.fontSize * 0.25,
          width: drawWidthPt,
          height: drawHeightPt
        });
      } else {
        const font = line.isBold ? boldFont : regularFont;
        let fittedSize = line.fontSize;
        try {
          const measuredW = font.widthOfTextAtSize(translated, fittedSize);
          if (measuredW > line.boxWidth && line.boxWidth > 12) {
            fittedSize = Math.max(5.5, fittedSize * (line.boxWidth / measuredW));
          }

          libPage.drawText(translated, {
            x: line.pdfX,
            y: line.pdfY,
            size: fittedSize,
            font,
            color: rgb(line.textColor.r, line.textColor.g, line.textColor.b)
          });
        } catch {
          const { pngBytes, drawWidthPt, drawHeightPt } = await renderUnicodeLinePng(
            translated,
            line.fontSize,
            line.boxWidth,
            line.isBold,
            line.textColor,
            isRtlTarget
          );
          const pngImg = await pdfLibDoc.embedPng(pngBytes);
          libPage.drawImage(pngImg, {
            x: line.pdfX,
            y: line.pdfY - line.fontSize * 0.25,
            width: drawWidthPt,
            height: drawHeightPt
          });
        }
      }
    }
  }

  return await pdfLibDoc.save();
}
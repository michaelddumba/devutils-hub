import React, { useState, useRef, useEffect } from 'react';
import {
  Upload,
  Download,
  PenTool,
  FileText,
  ArrowRightLeft,
  ChevronLeft,
  ChevronRight,
  Move,
  Loader2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  FileCode,
  Layers,
  RotateCcw,
  Check,
  Edit3,
  Languages
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  stampSignatureAtPosition,
  applyCustomWatermark,
  convertImageToPdf,
  convertPdfToDocx,
  convertPdfToSpreadsheet,
  appendPdfsToDocument,
  replaceExistingPdfText,
  type StampPosition,
  type WatermarkOptions,
  type ReplaceTextOptions
} from '@/utils/pdfEngine';
import {
  SUPPORTED_LANGUAGES,
  translatePdfDocument,
  detectDocumentLanguage
} from '@/utils/pdfTranslator';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type Mode = 'preview' | 'edit-text' | 'translate' | 'sign' | 'watermark' | 'merge' | 'convert';

const VALID_MODES: Mode[] = [
  'preview',
  'edit-text',
  'translate',
  'sign',
  'watermark',
  'merge',
  'convert'
];
const MODE_STORAGE_KEY = 'pdfstudio_active_mode';

// Lightweight IndexedDB helper so PDFs survive page refreshes without hitting 5MB localStorage limits
const SESSION_DB_NAME = 'pdfstudio_session_db';
const SESSION_STORE_NAME = 'active_session';

interface PersistedPdfSession {
  fileName: string;
  originalBuffer: ArrayBuffer;
  pdfBuffer: ArrayBuffer;
  currentPage: number;
  changeCount: number;
}

function openSessionDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SESSION_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(SESSION_STORE_NAME)) {
        req.result.createObjectStore(SESSION_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function savePersistedSession(session: PersistedPdfSession): Promise<void> {
  try {
    const db = await openSessionDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SESSION_STORE_NAME, 'readwrite');
      tx.objectStore(SESSION_STORE_NAME).put(session, 'current');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage quota / private mode errors
  }
}

async function loadPersistedSession(): Promise<PersistedPdfSession | null> {
  try {
    const db = await openSessionDb();
    return await new Promise<PersistedPdfSession | null>((resolve, reject) => {
      const tx = db.transaction(SESSION_STORE_NAME, 'readonly');
      const req = tx.objectStore(SESSION_STORE_NAME).get('current');
      req.onsuccess = () => resolve((req.result as PersistedPdfSession) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function clearPersistedSession(): Promise<void> {
  try {
    const db = await openSessionDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SESSION_STORE_NAME, 'readwrite');
      tx.objectStore(SESSION_STORE_NAME).delete('current');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore errors
  }
}

interface DetectedTextItem {
  id: number;
  str: string;
  screenX: number;
  screenY: number;
  screenWidth: number;
  screenHeight: number;
  pdfX: number;
  pdfY: number;
  pdfWidth: number;
  fontSize: number;
  isBold: boolean;
  textColor: { r: number; g: number; b: number };
  bgColor: { r: number; g: number; b: number };
}

const INK_COLORS = [
  { id: 'black', label: 'Black', hex: '#09090b', bg: 'bg-zinc-950' },
  { id: 'blue', label: 'Blue', hex: '#2563eb', bg: 'bg-blue-600' },
  { id: 'red', label: 'Red', hex: '#dc2626', bg: 'bg-red-600' },
  { id: 'green', label: 'Green', hex: '#16a34a', bg: 'bg-green-600' }
];

export default function PdfStudio() {
  const [file, setFile] = useState<File | null>(null);
  const [originalBuffer, setOriginalBuffer] = useState<ArrayBuffer | null>(null);
  const [pdfBuffer, setPdfBuffer] = useState<ArrayBuffer | null>(null);

  const [numPages, setNumPages] = useState<number>(1);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [activeMode, setActiveMode] = useState<Mode>(() => {
    try {
      const saved = localStorage.getItem(MODE_STORAGE_KEY) as Mode | null;
      if (saved && VALID_MODES.includes(saved)) return saved;
    } catch {
      // Ignore storage errors
    }
    return 'preview';
  });
  const [isProcessing, setIsProcessing] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [changeCount, setChangeCount] = useState<number>(0);

  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [mergeFiles, setMergeFiles] = useState<File[]>([]);

  // Canvas Viewport
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const [canvasDimensions, setCanvasDimensions] = useState({ width: 595, height: 842 });

  // --- DETECTED EXISTING PDF TEXT FOR EDITING ---
  const [detectedTexts, setDetectedTexts] = useState<DetectedTextItem[]>([]);
  const [selectedTextItem, setSelectedTextItem] = useState<DetectedTextItem | null>(null);
  const [replacementValue, setReplacementValue] = useState<string>('');

  // --- TRANSLATION STATE ---
  const [sourceLang, setSourceLang] = useState<string>('auto');
  const [detectedSourceLang, setDetectedSourceLang] = useState<string | null>(null);
  const [targetLang, setTargetLang] = useState<string>('es');
  const [translateAllPages, setTranslateAllPages] = useState<boolean>(false);

  // --- SIGNATURE STATE ---
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const [hasSignature, setHasSignature] = useState(false);
  const [signatureData, setSignatureData] = useState<string | null>(null);
  const [sigColor, setSigColor] = useState<string>(INK_COLORS[0].hex);
  const [stampPos, setStampPos] = useState({ x: 50, y: 50, width: 140, height: 60 });
  const [isDraggingStamp, setIsDraggingStamp] = useState(false);

  // --- WATERMARK STATE ---
  const [watermarkText, setWatermarkText] = useState('CONFIDENTIAL');
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.35);
  const [watermarkRotation, setWatermarkRotation] = useState(-30);
  const [watermarkFontSize, setWatermarkFontSize] = useState(42);
  const [watermarkAllPages, setWatermarkAllPages] = useState(true);
  const [watermarkPos, setWatermarkPos] = useState({ x: 120, y: 350 });
  const [isDraggingWatermark, setIsDraggingWatermark] = useState(false);

  const dragStartRef = useRef({ mouseX: 0, mouseY: 0, initialX: 0, initialY: 0 });
  const [convertTarget, setConvertTarget] = useState<'docx' | 'csv' | 'jpg'>('docx');
  const hasImportedAirSyncRef = useRef(false);

  // Persist active tool tab across refreshes
  const selectMode = (nextMode: Mode) => {
    setActiveMode(nextMode);
    setSelectedTextItem(null);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage errors
    }
  };

  // Persist current PDF session into IndexedDB whenever document state updates
  useEffect(() => {
    if (!pdfBuffer || !originalBuffer || !file) return;
    void savePersistedSession({
      fileName: file.name,
      originalBuffer: originalBuffer.slice(0),
      pdfBuffer: pdfBuffer.slice(0),
      currentPage,
      changeCount
    });
  }, [pdfBuffer, originalBuffer, file, currentPage, changeCount]);

  // Auto-detect source language when Translate tab is active
  useEffect(() => {
    if (activeMode !== 'translate' || sourceLang !== 'auto' || detectedTexts.length === 0) return;
    let cancelled = false;
    void detectDocumentLanguage(detectedTexts.map((t) => t.str)).then((code) => {
      if (!cancelled && code) {
        setDetectedSourceLang(code);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeMode, sourceLang, detectedTexts]);

  // 1. Render Current Page & Sample Text Colors
  useEffect(() => {
    if (!pdfBuffer || pdfBuffer.byteLength === 0) return;

    let isCancelled = false;
    let renderTask: any = null;

    const renderPage = async () => {
      try {
        const clonedBuffer = pdfBuffer.slice(0);
        const loadingTask = pdfjsLib.getDocument({ data: clonedBuffer });
        const pdf = await loadingTask.promise;

        if (isCancelled) return;
        setNumPages(pdf.numPages);

        const safePage = Math.min(currentPage, pdf.numPages);
        const page = await pdf.getPage(safePage);
        if (isCancelled) return;

        const viewport = page.getViewport({ scale: 1.2 });
        const canvas = canvasRef.current;
        if (!canvas || isCancelled) return;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = viewport.width;
        canvas.height = viewport.height;
        setCanvasDimensions({ width: viewport.width, height: viewport.height });

        renderTask = page.render({
          canvasContext: ctx,
          viewport,
          canvas: canvas
        });

        await renderTask.promise;

        const textContent = await page.getTextContent();
        if (isCancelled) return;

        const items: DetectedTextItem[] = [];
        textContent.items.forEach((item: any, idx: number) => {
          if (!item.str || !item.str.trim()) return;

          const pdfX = item.transform[4];
          const pdfY = item.transform[5];
          const fontSize = Math.sqrt(
            item.transform[0] * item.transform[0] + item.transform[1] * item.transform[1]
          );
          const pdfWidth = item.width;

          const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
          const screenX = Math.round(tx[4]);
          const screenY = Math.round(tx[5] - fontSize * 1.05);
          const screenWidth = Math.round(item.width * (viewport.width / page.view[2]));
          const screenHeight = Math.round(fontSize * 1.25);

          let textColor = { r: 0.15, g: 0.15, b: 0.15 };
          let bgColor = { r: 1.0, g: 1.0, b: 1.0 };

          try {
            const clampedX = Math.max(0, Math.min(canvas.width - 2, screenX));
            const clampedY = Math.max(0, Math.min(canvas.height - 2, screenY));
            const clampedW = Math.max(1, Math.min(canvas.width - clampedX, screenWidth));
            const clampedH = Math.max(1, Math.min(canvas.height - clampedY, screenHeight));

            const imgData = ctx.getImageData(clampedX, clampedY, clampedW, clampedH);
            const d = imgData.data;

            let minLum = 999;
            let darkR = 40,
              darkG = 40,
              darkB = 40;
            let maxLum = -1;
            let lightR = 255,
              lightG = 255,
              lightB = 255;

            for (let i = 0; i < d.length; i += 4) {
              const r = d[i],
                g = d[i + 1],
                b = d[i + 2];
              const lum = 0.299 * r + 0.587 * g + 0.114 * b;

              if (lum < minLum) {
                minLum = lum;
                darkR = r;
                darkG = g;
                darkB = b;
              }
              if (lum > maxLum) {
                maxLum = lum;
                lightR = r;
                lightG = g;
                lightB = b;
              }
            }

            textColor = { r: darkR / 255, g: darkG / 255, b: darkB / 255 };
            bgColor = { r: lightR / 255, g: lightG / 255, b: lightB / 255 };
          } catch {
            // Fallback gracefully
          }

          const fontStr = (item.fontName || '').toLowerCase();
          const isBold =
            fontStr.includes('bold') || fontStr.includes('black') || fontStr.includes('heavy');

          items.push({
            id: idx,
            str: item.str,
            screenX,
            screenY,
            screenWidth,
            screenHeight,
            pdfX,
            pdfY,
            pdfWidth,
            fontSize,
            isBold,
            textColor,
            bgColor
          });
        });

        setDetectedTexts(items);
      } catch (err: any) {
        if (err?.name === 'RenderingCancelledException') return;
        if (!isCancelled) setError(err?.message || 'Failed to render PDF page.');
      }
    };

    renderPage();

    return () => {
      isCancelled = true;
      if (renderTask) renderTask.cancel();
    };
  }, [pdfBuffer, currentPage]);

  const handleIncomingFile = async (uploadedFile: File) => {
    setError(null);
    setStatus(null);
    setDetectedSourceLang(null);

    if (uploadedFile.type.startsWith('image/')) {
      setIsProcessing(true);
      setStatus('Converting image to PDF container...');
      try {
        const convertedBytes = await convertImageToPdf(uploadedFile);
        const newFile = new File(
          [convertedBytes as unknown as BlobPart],
          `${uploadedFile.name.split('.')[0]}.pdf`,
          { type: 'application/pdf' }
        );
        setFile(newFile);
        setOriginalBuffer(convertedBytes.buffer as ArrayBuffer);
        setPdfBuffer(convertedBytes.buffer as ArrayBuffer);
        setCurrentPage(1);
        setChangeCount(0);
        setStatus('Image converted to PDF session!');
      } catch {
        setError('Failed to convert image to PDF.');
      } finally {
        setIsProcessing(false);
      }
      return;
    }

    if (uploadedFile.type !== 'application/pdf') {
      setError('Please provide a valid PDF or image file (PNG/JPG).');
      return;
    }

    const buffer = await uploadedFile.arrayBuffer();
    setFile(uploadedFile);
    setOriginalBuffer(buffer.slice(0));
    setPdfBuffer(buffer);
    setCurrentPage(1);
    setChangeCount(0);
    setStatus(`Loaded "${uploadedFile.name}"!`);
  };

  // 2. Auto-import scanned PDF from AirSync OR restore persisted IndexedDB session on reload
  useEffect(() => {
    const importBase64Pdf = (base64: string, filename: string) => {
      if (hasImportedAirSyncRef.current) return;
      hasImportedAirSyncRef.current = true;

      const bin = atob(base64);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      const scannedFile = new File([bytes], filename || 'airsync-scan.pdf', {
        type: 'application/pdf'
      });
      void handleIncomingFile(scannedFile);
    };

    // Channel A: Same-origin localStorage (from QrGenerator.tsx)
    try {
      const raw = localStorage.getItem('airsync_pending_pdf');
      if (raw) {
        localStorage.removeItem('airsync_pending_pdf');
        const parsed = JSON.parse(raw) as { base64?: string; filename?: string };
        if (parsed.base64) {
          importBase64Pdf(parsed.base64, parsed.filename || 'airsync-scan.pdf');
          return;
        }
      }
    } catch {
      // Ignore storage errors
    }

    // Channel B: Cross-origin window.name (from Chrome Extension window.open)
    try {
      if (window.name && window.name.includes('AIRSYNC_PDF_IMPORT')) {
        const parsed = JSON.parse(window.name) as {
          type?: string;
          base64?: string;
          filename?: string;
        };
        window.name = '';
        if (parsed.type === 'AIRSYNC_PDF_IMPORT' && parsed.base64) {
          importBase64Pdf(parsed.base64, parsed.filename || 'airsync-scan.pdf');
          return;
        }
      }
    } catch {
      // Ignore parse errors
    }

    // Channel C: Restore previous PDF session on page refresh (F5)
    void loadPersistedSession().then((saved) => {
      if (!saved || hasImportedAirSyncRef.current) return;
      const restoredFile = new File([saved.pdfBuffer], saved.fileName || 'document.pdf', {
        type: 'application/pdf'
      });
      setFile(restoredFile);
      setOriginalBuffer(saved.originalBuffer);
      setPdfBuffer(saved.pdfBuffer);
      setCurrentPage(saved.currentPage || 1);
      setChangeCount(saved.changeCount || 0);
    });

    // Channel D: Cross-origin postMessage fallback
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'AIRSYNC_PDF_IMPORT' && event.data?.base64) {
        importBase64Pdf(event.data.base64, event.data.filename || 'airsync-scan.pdf');
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const handleRevertToOriginal = () => {
    if (!originalBuffer) return;
    setPdfBuffer(originalBuffer.slice(0));
    setChangeCount(0);
    setSignatureData(null);
    setMergeFiles([]);
    setSelectedTextItem(null);
    setDetectedSourceLang(null);
    setStatus('Reverted document to original state.');
  };

  const handleStageMouseMove = (e: React.MouseEvent) => {
    if (isDraggingStamp) {
      const deltaX = e.clientX - dragStartRef.current.mouseX;
      const deltaY = e.clientY - dragStartRef.current.mouseY;
      setStampPos((prev) => ({
        ...prev,
        x: Math.max(
          0,
          Math.min(canvasDimensions.width - prev.width, dragStartRef.current.initialX + deltaX)
        ),
        y: Math.max(
          0,
          Math.min(canvasDimensions.height - prev.height, dragStartRef.current.initialY + deltaY)
        )
      }));
    } else if (isDraggingWatermark) {
      const deltaX = e.clientX - dragStartRef.current.mouseX;
      const deltaY = e.clientY - dragStartRef.current.mouseY;
      setWatermarkPos({
        x: Math.max(
          0,
          Math.min(canvasDimensions.width - 50, dragStartRef.current.initialX + deltaX)
        ),
        y: Math.max(
          0,
          Math.min(canvasDimensions.height - 40, dragStartRef.current.initialY + deltaY)
        )
      });
    }
  };

  const handleStageMouseUp = () => {
    setIsDraggingStamp(false);
    setIsDraggingWatermark(false);
  };

  // --- WHITE SIGNATURE PAD + INK COLORS ---
  const [isDrawingSig, setIsDrawingSig] = useState(false);

  useEffect(() => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = sigColor;
  }, [sigColor, activeMode]);

  const startDrawSig = (e: React.MouseEvent<HTMLCanvasElement>) => {
    setIsDrawingSig(true);
    const canvas = sigCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    ctx.beginPath();
    ctx.moveTo((e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY);
  };

  const drawSig = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawingSig) return;
    const canvas = sigCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    ctx.lineWidth = 5;
    ctx.lineTo((e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY);
    ctx.stroke();
    setHasSignature(true);
  };

  const clearPad = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
    setSignatureData(null);
  };

  const saveSignature = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    setSignatureData(canvas.toDataURL('image/png'));
    setStatus('Signature captured! Drag the green box on the preview to position it.');
  };

  const handleApplySignature = async () => {
    if (!pdfBuffer || !signatureData) return;
    setIsProcessing(true);
    setStatus('Applying signature to document...');
    try {
      const pos: StampPosition = {
        x: stampPos.x,
        y: stampPos.y,
        width: stampPos.width,
        height: stampPos.height,
        canvasWidth: canvasDimensions.width,
        canvasHeight: canvasDimensions.height
      };

      const signedBytes = await stampSignatureAtPosition(
        pdfBuffer,
        signatureData,
        currentPage - 1,
        pos
      );
      setPdfBuffer(signedBytes.buffer as ArrayBuffer);
      setSignatureData(null);
      setChangeCount((prev) => prev + 1);
      setStatus('Signature applied to current document!');
    } catch {
      setError('Failed to apply signature.');
    } finally {
      setIsProcessing(false);
    }
  };

  // ZERO-BLEED TEXT REPLACEMENT
  const handleApplyTextEdit = async () => {
    if (!pdfBuffer || !selectedTextItem) return;
    setIsProcessing(true);
    setStatus('Updating text in document...');
    try {
      const opts: ReplaceTextOptions = {
        pageIndex: currentPage - 1,
        pdfX: selectedTextItem.pdfX,
        pdfY: selectedTextItem.pdfY,
        pdfWidth: selectedTextItem.pdfWidth,
        fontSize: selectedTextItem.fontSize,
        newText: replacementValue,
        isBold: selectedTextItem.isBold,
        textColor: selectedTextItem.textColor,
        bgColor: selectedTextItem.bgColor
      };

      const editedBytes = await replaceExistingPdfText(pdfBuffer, opts);
      setPdfBuffer(editedBytes.buffer as ArrayBuffer);
      setSelectedTextItem(null);
      setChangeCount((prev) => prev + 1);
      setStatus('Text updated cleanly with zero line bleed!');
    } catch {
      setError('Failed to update text.');
    } finally {
      setIsProcessing(false);
    }
  };

  // LAYOUT-PRESERVING PDF TRANSLATION (VECTOR + SCANNED)
  const handleTranslatePdf = async () => {
    if (!pdfBuffer) return;
    setIsProcessing(true);
    setError(null);
    setStatus('Translating PDF text while preserving layout...');
    try {
      const translatedBytes = await translatePdfDocument(pdfBuffer, {
        sourceLang,
        targetLang,
        applyToAllPages: translateAllPages,
        targetPageIndex: currentPage - 1,
        onProgress: (msg) => setStatus(msg),
        onLanguageDetected: (code) => {
          setDetectedSourceLang(code);
          if (SUPPORTED_LANGUAGES.some((l) => l.code === code)) {
            setSourceLang(code);
          }
        }
      });

      setPdfBuffer(translatedBytes.buffer as ArrayBuffer);
      setChangeCount((prev) => prev + 1);
      const targetName =
        SUPPORTED_LANGUAGES.find((l) => l.code === targetLang)?.label || targetLang;
      setStatus(
        translateAllPages
          ? `Translated all ${numPages} pages to ${targetName}!`
          : `Translated page ${currentPage} to ${targetName}!`
      );
    } catch (err: any) {
      setError(err?.message || 'PDF translation failed.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApplyWatermark = async () => {
    if (!pdfBuffer) return;
    setIsProcessing(true);
    setStatus('Burning watermark into document...');
    try {
      const opts: WatermarkOptions = {
        text: watermarkText,
        opacity: watermarkOpacity,
        rotationDegrees: watermarkRotation,
        fontSize: watermarkFontSize,
        x: watermarkPos.x,
        y: watermarkPos.y,
        canvasWidth: canvasDimensions.width,
        canvasHeight: canvasDimensions.height,
        applyToAllPages: watermarkAllPages,
        targetPageIndex: currentPage - 1
      };

      const result = await applyCustomWatermark(pdfBuffer, opts);
      setPdfBuffer(result.buffer as ArrayBuffer);
      setChangeCount((prev) => prev + 1);
      setStatus(
        watermarkAllPages
          ? 'Watermark applied to all pages!'
          : `Watermark applied to page ${currentPage}!`
      );
    } catch {
      setError('Failed to apply watermark.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApplyMerge = async () => {
    if (!pdfBuffer || mergeFiles.length === 0) return;
    setIsProcessing(true);
    setStatus(`Merging ${mergeFiles.length} document(s)...`);
    try {
      const extraBuffers = await Promise.all(mergeFiles.map((f) => f.arrayBuffer()));
      const mergedBytes = await appendPdfsToDocument(pdfBuffer, extraBuffers);
      setPdfBuffer(mergedBytes.buffer as ArrayBuffer);
      setMergeFiles([]);
      setChangeCount((prev) => prev + 1);
      setStatus('Documents merged into session!');
    } catch {
      setError('Failed to merge documents.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleExportFinalPdf = () => {
    if (!pdfBuffer) return;
    downloadData(
      new Uint8Array(pdfBuffer),
      `edited-${file?.name || 'document.pdf'}`,
      'application/pdf'
    );
  };

  const handleExportConversion = async () => {
    if (!pdfBuffer) return;
    setIsProcessing(true);
    setStatus(`Converting current PDF to .${convertTarget.toUpperCase()}...`);
    try {
      if (convertTarget === 'docx') {
        const docxBlob = await convertPdfToDocx(pdfBuffer);
        downloadData(
          docxBlob,
          `${file?.name?.split('.')[0] || 'doc'}.docx`,
          'application/msword'
        );
      } else if (convertTarget === 'csv') {
        const csvString = await convertPdfToSpreadsheet(pdfBuffer);
        downloadData(
          new Blob([csvString], { type: 'text/csv' }),
          `${file?.name?.split('.')[0] || 'data'}.csv`,
          'text/csv'
        );
      } else if (convertTarget === 'jpg') {
        const canvas = canvasRef.current;
        if (!canvas) throw new Error('Canvas not loaded');
        const imgUrl = canvas.toDataURL('image/jpeg', 0.95);
        const link = document.createElement('a');
        link.href = imgUrl;
        link.download = `page-${currentPage}.jpg`;
        link.click();
      }
      setStatus(`Successfully exported as .${convertTarget.toUpperCase()}!`);
    } catch {
      setError('Conversion failed.');
    } finally {
      setIsProcessing(false);
    }
  };

  const downloadData = (data: Uint8Array | Blob, filename: string, mimeType: string) => {
    const blob =
      data instanceof Blob ? data : new Blob([data as unknown as BlobPart], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="flex flex-col bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden shadow-2xl w-full">
      {/* TOP TOOLBAR */}
      <div className="flex flex-wrap items-center justify-between p-3 border-b border-zinc-800 bg-zinc-950/80 gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {[
            { id: 'preview', label: 'Inspect', icon: FileText },
            { id: 'edit-text', label: 'Edit Text', icon: Edit3 },
            { id: 'translate', label: 'Translate', icon: Languages },
            { id: 'sign', label: 'Sign Document', icon: PenTool },
            { id: 'watermark', label: 'Watermark', icon: FileCode },
            { id: 'merge', label: 'Merge / Append', icon: Layers },
            { id: 'convert', label: 'Convert', icon: ArrowRightLeft }
          ].map((mode) => {
            const Icon = mode.icon;
            return (
              <button
                key={mode.id}
                onClick={() => selectMode(mode.id as Mode)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
                  activeMode === mode.id
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/40'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{mode.label}</span>
              </button>
            );
          })}
        </div>

        {pdfBuffer && (
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 px-2 py-1 rounded-lg text-zinc-300">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1}
                className="hover:text-white disabled:opacity-30"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-[11px] px-1">
                {currentPage} / {numPages}
              </span>
              <button
                onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
                disabled={currentPage >= numPages}
                className="hover:text-white disabled:opacity-30"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {changeCount > 0 && (
              <button
                onClick={handleRevertToOriginal}
                className="text-zinc-400 hover:text-zinc-200 flex items-center gap-1 bg-zinc-800 border border-zinc-700/60 px-2.5 py-1.5 rounded-lg transition-colors text-[11px]"
                title="Revert all changes"
              >
                <RotateCcw className="w-3 h-3" /> Revert
              </button>
            )}

            {activeMode === 'translate' && (
              <button
                onClick={handleTranslatePdf}
                disabled={isProcessing}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold rounded-lg transition-all shadow-md"
              >
                {isProcessing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Languages className="w-3.5 h-3.5" />
                )}
                <span>{translateAllPages ? 'Translate All Pages' : 'Translate Page'}</span>
              </button>
            )}

            {activeMode === 'sign' && (
              <button
                onClick={handleApplySignature}
                disabled={isProcessing || !signatureData}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold rounded-lg transition-all shadow-md"
              >
                {isProcessing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>Burn Signature</span>
              </button>
            )}

            {activeMode === 'edit-text' && (
              <button
                onClick={handleApplyTextEdit}
                disabled={isProcessing || !selectedTextItem || !replacementValue}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold rounded-lg transition-all shadow-md"
              >
                {isProcessing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>Save Replacement</span>
              </button>
            )}

            {activeMode === 'watermark' && (
              <button
                onClick={handleApplyWatermark}
                disabled={isProcessing}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold rounded-lg transition-all shadow-md"
              >
                {isProcessing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>Apply Watermark</span>
              </button>
            )}

            {activeMode === 'merge' && (
              <button
                onClick={handleApplyMerge}
                disabled={isProcessing || mergeFiles.length === 0}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold rounded-lg transition-all shadow-md"
              >
                {isProcessing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Layers className="w-3.5 h-3.5" />
                )}
                <span>Append {mergeFiles.length} File(s)</span>
              </button>
            )}

            {activeMode === 'convert' && (
              <button
                onClick={handleExportConversion}
                disabled={isProcessing}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold rounded-lg transition-all shadow-md"
              >
                {isProcessing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>Export .{convertTarget.toUpperCase()}</span>
              </button>
            )}

            <button
              onClick={handleExportFinalPdf}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-emerald-400 border border-emerald-500/40 font-semibold rounded-lg text-xs transition-colors shadow-sm"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Final PDF</span>
            </button>

            <button
              onClick={() => {
                setFile(null);
                setOriginalBuffer(null);
                setPdfBuffer(null);
                setSignatureData(null);
                setMergeFiles([]);
                setSelectedTextItem(null);
                setDetectedSourceLang(null);
                setChangeCount(0);
                setStatus(null);
                setError(null);
                void clearPersistedSession();
              }}
              className="text-red-400 hover:text-red-300 p-1"
              title="Close document"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Main Studio Viewport */}
      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[580px] relative">
        <div
          ref={stageContainerRef}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingFile(true);
          }}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingFile(false);
            if (e.dataTransfer.files?.[0]) handleIncomingFile(e.dataTransfer.files[0]);
          }}
          onMouseMove={handleStageMouseMove}
          onMouseUp={handleStageMouseUp}
          className={`lg:col-span-8 p-4 flex flex-col items-center justify-center bg-zinc-950/40 border-b lg:border-b-0 lg:border-r border-zinc-800 overflow-auto relative select-none ${
            isDraggingFile ? 'border-2 border-emerald-500 bg-emerald-500/10' : ''
          }`}
        >
          {!pdfBuffer ? (
            <label className="flex flex-col items-center justify-center p-12 border-2 border-dashed border-zinc-800 hover:border-emerald-500/60 rounded-xl cursor-pointer w-full max-w-md transition-colors bg-zinc-950/30">
              <Upload className="w-10 h-10 text-zinc-500 mb-3" />
              <span className="text-sm font-semibold text-zinc-200">
                Drag &amp; Drop PDF or Image here
              </span>
              <span className="text-xs text-zinc-500 mt-1">
                Zero network uploads • Clean baseline editing
              </span>
              <input
                type="file"
                accept="application/pdf,image/png,image/jpeg"
                onChange={(e) => e.target.files?.[0] && handleIncomingFile(e.target.files[0])}
                className="hidden"
              />
            </label>
          ) : (
            <div className="relative shadow-2xl rounded border border-zinc-800 bg-white">
              <canvas ref={canvasRef} className="block max-w-full h-auto" />

              {activeMode === 'edit-text' &&
                detectedTexts.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => {
                      setSelectedTextItem(item);
                      setReplacementValue(item.str);
                    }}
                    style={{
                      left: `${item.screenX}px`,
                      top: `${item.screenY}px`,
                      width: `${item.screenWidth}px`,
                      height: `${item.screenHeight}px`
                    }}
                    title={`Click to edit: "${item.str}"`}
                    className={`absolute cursor-pointer border transition-colors ${
                      selectedTextItem?.id === item.id
                        ? 'border-blue-500 bg-blue-500/25 z-20'
                        : 'border-transparent hover:border-blue-400 hover:bg-blue-400/15'
                    }`}
                  />
                ))}

              {activeMode === 'edit-text' && selectedTextItem && (
                <div
                  style={{
                    left: `${selectedTextItem.screenX}px`,
                    top: `${selectedTextItem.screenY - 36}px`
                  }}
                  className="absolute z-30 flex items-center gap-1.5 bg-zinc-900 border border-zinc-700 px-2 py-1 rounded-lg shadow-xl"
                >
                  <input
                    type="text"
                    value={replacementValue}
                    onChange={(e) => setReplacementValue(e.target.value)}
                    autoFocus
                    className="bg-zinc-950 border border-zinc-700 rounded px-2 py-0.5 text-xs text-zinc-100 font-sans focus:outline-none focus:border-blue-500 min-w-[140px]"
                    placeholder="Enter new text..."
                  />
                  <button
                    onClick={handleApplyTextEdit}
                    disabled={isProcessing}
                    className="p-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs flex items-center"
                    title="Apply text change"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setSelectedTextItem(null)}
                    className="p-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-400 rounded text-xs"
                    title="Cancel"
                  >
                    ✕
                  </button>
                </div>
              )}

              {activeMode === 'sign' && signatureData && (
                <div
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    setIsDraggingStamp(true);
                    dragStartRef.current = {
                      mouseX: e.clientX,
                      mouseY: e.clientY,
                      initialX: stampPos.x,
                      initialY: stampPos.y
                    };
                  }}
                  style={{
                    left: `${stampPos.x}px`,
                    top: `${stampPos.y}px`,
                    width: `${stampPos.width}px`,
                    height: `${stampPos.height}px`
                  }}
                  className="absolute cursor-move border-2 border-emerald-500 bg-emerald-500/20 flex flex-col items-center justify-center group"
                >
                  <img
                    src={signatureData}
                    alt="Signature"
                    className="max-w-full max-h-full object-contain pointer-events-none"
                  />
                  <div className="absolute -top-5 left-0 bg-emerald-600 text-white text-[9px] px-1 rounded flex items-center gap-1 font-mono whitespace-nowrap">
                    <Move className="w-2.5 h-2.5" /> Drag signature
                  </div>
                </div>
              )}

              {activeMode === 'watermark' && (
                <div
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    setIsDraggingWatermark(true);
                    dragStartRef.current = {
                      mouseX: e.clientX,
                      mouseY: e.clientY,
                      initialX: watermarkPos.x,
                      initialY: watermarkPos.y
                    };
                  }}
                  style={{
                    left: `${watermarkPos.x}px`,
                    top: `${watermarkPos.y}px`,
                    transform: `rotate(${watermarkRotation}deg)`,
                    transformOrigin: 'top left',
                    opacity: watermarkOpacity
                  }}
                  className="absolute cursor-move border-2 border-dashed border-red-500 bg-red-500/10 px-3 py-1 flex flex-col items-center justify-center group select-none whitespace-nowrap"
                >
                  <span
                    style={{ fontSize: `${watermarkFontSize}px` }}
                    className="text-red-600 font-extrabold font-sans leading-none pointer-events-none"
                  >
                    {watermarkText || 'WATERMARK'}
                  </span>
                  <div className="absolute -top-5 left-0 bg-red-600 text-white text-[9px] px-1 rounded flex items-center gap-1 font-mono whitespace-nowrap">
                    <Move className="w-2.5 h-2.5" /> Drag to position
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Inspector & Mode Controls */}
        <div className="lg:col-span-4 p-5 flex flex-col justify-between bg-zinc-900">
          <div className="space-y-4">
            <div className="border-b border-zinc-800 pb-3 flex justify-between items-center">
              <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                {activeMode === 'preview' && 'Document Inspector'}
                {activeMode === 'edit-text' && 'Edit Original PDF Text'}
                {activeMode === 'translate' && 'Translate PDF (Layout Intact)'}
                {activeMode === 'sign' && 'Sign & Stamp'}
                {activeMode === 'watermark' && 'Watermark Document'}
                {activeMode === 'merge' && 'Merge / Append PDFs'}
                {activeMode === 'convert' && 'Universal Document Converter'}
              </h3>
            </div>

            {activeMode === 'preview' && (
              <div className="text-xs text-zinc-400 space-y-2">
                <p>Choose an action tab above to modify this document in-memory.</p>
                <div className="bg-zinc-950 p-3 rounded-lg border border-zinc-800 space-y-1.5 font-mono text-[11px]">
                  <div>
                    File: <span className="text-zinc-200">{file?.name || 'None loaded'}</span>
                  </div>
                  <div>
                    Total Pages: <span className="text-emerald-400">{numPages}</span>
                  </div>
                  <div>
                    Applied Edits: <span className="text-emerald-400">{changeCount}</span>
                  </div>
                </div>
              </div>
            )}

            {activeMode === 'edit-text' && (
              <div className="space-y-3">
                <div className="text-xs text-zinc-400">
                  💡 <span className="text-zinc-200">Click any text on the document</span> to select
                  and rewrite it in place.
                </div>

                {selectedTextItem ? (
                  <div className="p-3 bg-zinc-950 rounded-lg border border-zinc-800 space-y-2.5">
                    <div className="text-[11px] text-zinc-500 uppercase tracking-wider font-semibold">
                      Selected Text Snippet
                    </div>
                    <div className="text-xs text-zinc-300 font-mono italic">
                      "{selectedTextItem.str}"
                    </div>

                    <div className="pt-2">
                      <label className="text-[11px] text-zinc-400 block mb-1">
                        Replacement Text
                      </label>
                      <input
                        type="text"
                        value={replacementValue}
                        onChange={(e) => setReplacementValue(e.target.value)}
                        className="w-full bg-zinc-900 border border-zinc-700 rounded px-2.5 py-1.5 text-xs text-zinc-100"
                      />
                    </div>

                    <div className="text-[11px] text-zinc-500 space-y-1 pt-1 border-t border-zinc-800/80">
                      <div className="flex items-center gap-1.5">
                        <span>Original Tone:</span>
                        <span
                          className="w-3.5 h-3.5 rounded-full inline-block border border-zinc-700"
                          style={{
                            backgroundColor: `rgb(${Math.round(
                              selectedTextItem.textColor.r * 255
                            )}, ${Math.round(selectedTextItem.textColor.g * 255)}, ${Math.round(
                              selectedTextItem.textColor.b * 255
                            )})`
                          }}
                        />
                        <span className="font-mono text-[10px] text-zinc-400">Auto-Matched</span>
                      </div>
                      <div>
                        Weight:{' '}
                        <span className="text-zinc-300">
                          {selectedTextItem.isBold ? 'Bold' : 'Regular'}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 bg-zinc-950/60 rounded-lg border border-zinc-800 text-center text-xs text-zinc-500 italic">
                    Hover and click any existing text on page {currentPage} to modify it.
                  </div>
                )}
              </div>
            )}

            {/* TAB: TRANSLATE PDF */}
            {activeMode === 'translate' && (
              <div className="space-y-3.5">
                <p className="text-xs text-zinc-400">
                  Translates sentences in place while preserving original positions, colors, and
                  Unicode scripts. Works on both selectable and scanned PDFs.
                </p>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] text-zinc-400">Source Language</label>
                    {detectedSourceLang && (
                      <span className="text-[10px] font-mono text-emerald-400">
                        Detected:{' '}
                        {SUPPORTED_LANGUAGES.find((l) => l.code === detectedSourceLang)?.label ||
                          detectedSourceLang}
                      </span>
                    )}
                  </div>
                  <select
                    value={sourceLang}
                    onChange={(e) => {
                      setSourceLang(e.target.value);
                      if (e.target.value !== 'auto') setDetectedSourceLang(null);
                    }}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  >
                    {SUPPORTED_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.code === 'auto' && detectedSourceLang
                          ? `Auto-Detect (${
                              SUPPORTED_LANGUAGES.find((l) => l.code === detectedSourceLang)
                                ?.label || detectedSourceLang
                            })`
                          : lang.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] text-zinc-400 block mb-1">Target Language</label>
                  <select
                    value={targetLang}
                    onChange={(e) => setTargetLang(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  >
                    {SUPPORTED_LANGUAGES.filter((l) => l.code !== 'auto').map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="translateAllPages"
                    checked={translateAllPages}
                    onChange={(e) => setTranslateAllPages(e.target.checked)}
                    className="accent-emerald-500 rounded"
                  />
                  <label
                    htmlFor="translateAllPages"
                    className="text-xs text-zinc-300 cursor-pointer"
                  >
                    Translate all {numPages} pages (unchecked = page {currentPage} only)
                  </label>
                </div>

                <button
                  type="button"
                  disabled={!pdfBuffer || isProcessing}
                  onClick={handleTranslatePdf}
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-md"
                >
                  {isProcessing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Languages className="w-4 h-4" />
                  )}
                  <span>
                    {isProcessing
                      ? 'Translating...'
                      : translateAllPages
                      ? `Translate All ${numPages} Pages`
                      : `Translate Page ${currentPage}`}
                  </span>
                </button>
              </div>
            )}

            {activeMode === 'sign' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-zinc-400">Draw signature below:</span>
                  <div className="flex items-center gap-1.5">
                    {INK_COLORS.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => setSigColor(c.hex)}
                        className={`w-5 h-5 rounded-full ${c.bg} border-2 transition-transform ${
                          sigColor === c.hex
                            ? 'border-emerald-400 scale-110 shadow'
                            : 'border-transparent'
                        }`}
                        title={`${c.label} Ink`}
                      />
                    ))}
                  </div>
                </div>

                <canvas
                  ref={sigCanvasRef}
                  width={560}
                  height={200}
                  onMouseDown={startDrawSig}
                  onMouseMove={drawSig}
                  onMouseUp={() => setIsDrawingSig(false)}
                  onMouseLeave={() => setIsDrawingSig(false)}
                  style={{
                    width: '100%',
                    height: '100px',
                    cursor: `url('/10601400_41915.svg') 0 32, crosshair`
                  }}
                  className="border border-zinc-400 bg-white rounded-lg shadow-inner"
                />

                <div className="flex gap-2">
                  <button
                    onClick={clearPad}
                    className="flex-1 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded text-xs"
                  >
                    Clear Pad
                  </button>
                  <button
                    onClick={saveSignature}
                    disabled={!hasSignature}
                    className="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white rounded text-xs font-semibold"
                  >
                    Place on Preview
                  </button>
                </div>
              </div>
            )}

            {activeMode === 'watermark' && (
              <div className="space-y-3">
                <div className="text-xs text-zinc-400 mb-1">
                  💡 <span className="text-zinc-200">Drag the watermark box</span> anywhere on the
                  document canvas.
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 block mb-1">Watermark Text</label>
                  <input
                    type="text"
                    value={watermarkText}
                    onChange={(e) => setWatermarkText(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs text-zinc-200 font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 block mb-1">
                    Font Size ({watermarkFontSize}px)
                  </label>
                  <input
                    type="range"
                    min="18"
                    max="96"
                    step="2"
                    value={watermarkFontSize}
                    onChange={(e) => setWatermarkFontSize(parseInt(e.target.value, 10))}
                    className="w-full accent-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 block mb-1">
                    Opacity ({Math.round(watermarkOpacity * 100)}%)
                  </label>
                  <input
                    type="range"
                    min="0.05"
                    max="0.8"
                    step="0.05"
                    value={watermarkOpacity}
                    onChange={(e) => setWatermarkOpacity(parseFloat(e.target.value))}
                    className="w-full accent-emerald-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 block mb-1">
                    Rotation ({watermarkRotation}°)
                  </label>
                  <input
                    type="range"
                    min="-90"
                    max="90"
                    step="5"
                    value={watermarkRotation}
                    onChange={(e) => setWatermarkRotation(parseInt(e.target.value, 10))}
                    className="w-full accent-emerald-500"
                  />
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="allPages"
                    checked={watermarkAllPages}
                    onChange={(e) => setWatermarkAllPages(e.target.checked)}
                    className="accent-emerald-500 rounded"
                  />
                  <label htmlFor="allPages" className="text-xs text-zinc-300 cursor-pointer">
                    Apply to all {numPages} pages
                  </label>
                </div>
              </div>
            )}

            {activeMode === 'merge' && (
              <div className="space-y-3">
                <span className="text-xs text-zinc-400 block">
                  Append extra PDF files to this document:
                </span>
                <label className="border border-dashed border-zinc-700 hover:border-emerald-500/60 rounded-lg p-4 bg-zinc-950 flex flex-col items-center justify-center cursor-pointer transition-colors">
                  <Upload className="w-5 h-5 text-zinc-400 mb-1" />
                  <span className="text-xs text-zinc-300">Choose PDF(s) to append</span>
                  <input
                    type="file"
                    accept="application/pdf"
                    multiple
                    onChange={(e) => {
                      if (e.target.files) {
                        setMergeFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
                      }
                    }}
                    className="hidden"
                  />
                </label>

                {mergeFiles.length > 0 && (
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {mergeFiles.map((f, idx) => (
                      <div
                        key={idx}
                        className="flex justify-between items-center text-xs bg-zinc-950 p-2 rounded border border-zinc-800"
                      >
                        <span className="truncate max-w-[180px] text-zinc-300">{f.name}</span>
                        <button
                          onClick={() => setMergeFiles((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-400 hover:text-red-300"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeMode === 'convert' && (
              <div className="space-y-3">
                <span className="text-xs text-zinc-400 block">
                  Export document as another format:
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'docx', label: 'Word (.docx)', icon: FileText },
                    { id: 'csv', label: 'Excel (.csv)', icon: FileSpreadsheet },
                    { id: 'jpg', label: 'Image (.jpg)', icon: FileCode }
                  ].map((target) => (
                    <button
                      key={target.id}
                      onClick={() => setConvertTarget(target.id as any)}
                      className={`p-3 rounded-xl border flex flex-col items-center gap-1.5 text-xs transition-colors ${
                        convertTarget === target.id
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400 font-semibold'
                          : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700'
                      }`}
                    >
                      <target.icon className="w-4 h-4" />
                      <span>{target.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {status && (
              <div className="px-3 py-2 bg-emerald-950/40 border border-emerald-900/60 rounded-lg text-emerald-400 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{status}</span>
              </div>
            )}
            {error && (
              <div className="px-3 py-2 bg-red-950/40 border border-red-900/60 rounded-lg text-red-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

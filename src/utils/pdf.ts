import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

/**
 * Merges multiple PDF ArrayBuffers into a single PDF
 */
export async function mergePdfFiles(fileBuffers: ArrayBuffer[]): Promise<Uint8Array> {
  const mergedPdf = await PDFDocument.create();

  for (const buffer of fileBuffers) {
    const srcDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
    const copiedPages = await mergedPdf.copyPages(srcDoc, srcDoc.getPageIndices());
    copiedPages.forEach((page) => mergedPdf.addPage(page));
  }

  return await mergedPdf.save({ useObjectStreams: true });
}

/**
 * Splits a PDF by extracting specific page ranges (e.g. "1-3, 5")
 */
export async function splitPdfFile(
  fileBuffer: ArrayBuffer,
  pageRangeStr: string
): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(fileBuffer, { ignoreEncryption: true });
  const totalPages = srcDoc.getPageCount();
  const targetIndices = new Set<number>();

  const parts = pageRangeStr.split(',').map((p) => p.trim());
  for (const part of parts) {
    if (part.includes('-')) {
      const [start, end] = part.split('-').map((n) => parseInt(n, 10));
      if (!isNaN(start) && !isNaN(end)) {
        for (let i = Math.max(1, start); i <= Math.min(totalPages, end); i++) {
          targetIndices.add(i - 1);
        }
      }
    } else {
      const pageNum = parseInt(part, 10);
      if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= totalPages) {
        targetIndices.add(pageNum - 1);
      }
    }
  }

  if (targetIndices.size === 0) {
    throw new Error('No valid pages specified for extraction.');
  }

  const newDoc = await PDFDocument.create();
  const pagesToCopy = Array.from(targetIndices).sort((a, b) => a - b);
  const copiedPages = await newDoc.copyPages(srcDoc, pagesToCopy);
  copiedPages.forEach((page) => newDoc.addPage(page));

  return await newDoc.save({ useObjectStreams: true });
}

/**
 * Signs or stamps an image (from a data URI) onto a specific PDF page
 */
export async function signPdfFile(
  fileBuffer: ArrayBuffer,
  signatureDataUrl: string,
  targetPageNum: number,
  coords: { x: number; y: number; width: number; height: number }
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(fileBuffer, { ignoreEncryption: true });
  const pages = pdfDoc.getPages();
  const pageIndex = Math.max(0, Math.min(pages.length - 1, targetPageNum - 1));
  const targetPage = pages[pageIndex];

  // Convert base64 Data URL to Uint8Array bytes
  const base64Data = signatureDataUrl.split(',')[1];
  const binaryString = atob(base64Data);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }

  const pngImage = await pdfDoc.embedPng(bytes);
  targetPage.drawImage(pngImage, {
    x: coords.x,
    y: coords.y,
    width: coords.width,
    height: coords.height,
  });

  return await pdfDoc.save({ useObjectStreams: true });
}

/**
 * Adds text watermarks or editorial annotations across pages
 */
export async function addWatermark(
  fileBuffer: ArrayBuffer,
  text: string
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(fileBuffer, { ignoreEncryption: true });
  const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pages = pdfDoc.getPages();

  for (const page of pages) {
    const { width, height } = page.getSize();
    page.drawText(text, {
      x: width / 4,
      y: height / 2,
      size: 40,
      font,
      color: rgb(0.8, 0.2, 0.2),
      opacity: 0.35,
    });
  }

  return await pdfDoc.save({ useObjectStreams: true });
}

/**
 * Client-Side PDF Re-compression
 * Strips unused object descriptors and compacts structural cross-reference streams.
 */
export async function optimizePdf(fileBuffer: ArrayBuffer): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(fileBuffer, { ignoreEncryption: true });
  return await pdfDoc.save({
    useObjectStreams: true,
    addDefaultPage: false,
    updateFieldAppearances: false,
  });
}
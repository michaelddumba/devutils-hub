import { PDFDocument, rgb, degrees, StandardFonts } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;
}

export interface StampPosition {
  x: number;
  y: number;
  width: number;
  height: number;
  canvasWidth: number;
  canvasHeight: number;
}

export interface WatermarkOptions {
  text: string;
  opacity: number;
  rotationDegrees: number;
  fontSize: number;
  x: number;
  y: number;
  canvasWidth: number;
  canvasHeight: number;
  applyToAllPages: boolean;
  targetPageIndex: number;
}

function mapToPdfCoords(pos: StampPosition, pdfWidth: number, pdfHeight: number) {
  const scaleX = pdfWidth / pos.canvasWidth;
  const scaleY = pdfHeight / pos.canvasHeight;

  return {
    x: pos.x * scaleX,
    y: (pos.canvasHeight - pos.y - pos.height) * scaleY,
    width: pos.width * scaleX,
    height: pos.height * scaleY,
  };
}

export async function stampSignatureAtPosition(
  pdfBuffer: ArrayBuffer,
  signatureDataUrl: string,
  pageIndex: number,
  pos: StampPosition
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(pdfBuffer.slice(0), { ignoreEncryption: true });
  const page = pdfDoc.getPage(pageIndex);
  const { width: pdfWidth, height: pdfHeight } = page.getSize();

  const coords = mapToPdfCoords(pos, pdfWidth, pdfHeight);

  const base64Data = signatureDataUrl.split(',')[1];
  const binaryString = atob(base64Data);
  const bytes = Uint8Array.from(binaryString, (c) => c.charCodeAt(0));

  const pngImage = await pdfDoc.embedPng(bytes);
  page.drawImage(pngImage, {
    x: coords.x,
    y: coords.y,
    width: coords.width,
    height: coords.height,
  });

  return await pdfDoc.save({ useObjectStreams: true });
}

export async function applyCustomWatermark(
  pdfBuffer: ArrayBuffer,
  opts: WatermarkOptions
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(pdfBuffer.slice(0), { ignoreEncryption: true });
  const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pages = pdfDoc.getPages();

  const pagesToProcess = opts.applyToAllPages ? pages : [pages[opts.targetPageIndex]];

  for (const page of pagesToProcess) {
    const { width: pdfWidth, height: pdfHeight } = page.getSize();
    const scaleX = pdfWidth / opts.canvasWidth;
    const scaleY = pdfHeight / opts.canvasHeight;

    // Map screen top-left coordinates to PDF bottom-left coordinates
    const pdfX = opts.x * scaleX;
    const pdfY = (opts.canvasHeight - opts.y - opts.fontSize) * scaleY;
    const pdfFontSize = opts.fontSize * scaleY;

    // Screen rotation (clockwise) to PDF rotation (counter-clockwise)
    const pdfRotation = -opts.rotationDegrees;

    page.drawText(opts.text, {
      x: pdfX,
      y: pdfY,
      size: pdfFontSize,
      font,
      color: rgb(0.85, 0.15, 0.15),
      opacity: opts.opacity,
      rotate: degrees(pdfRotation),
    });
  }

  return await pdfDoc.save({ useObjectStreams: true });
}

export async function appendPdfsToDocument(
  baseBuffer: ArrayBuffer,
  additionalBuffers: ArrayBuffer[]
): Promise<Uint8Array> {
  const mergedDoc = await PDFDocument.load(baseBuffer.slice(0), { ignoreEncryption: true });

  for (const buffer of additionalBuffers) {
    const srcDoc = await PDFDocument.load(buffer.slice(0), { ignoreEncryption: true });
    const copiedPages = await mergedDoc.copyPages(srcDoc, srcDoc.getPageIndices());
    copiedPages.forEach((page) => mergedDoc.addPage(page));
  }

  return await mergedDoc.save({ useObjectStreams: true });
}

export async function convertImageToPdf(imageFile: File): Promise<Uint8Array> {
  const buffer = await imageFile.arrayBuffer();
  const pdfDoc = await PDFDocument.create();

  let embeddedImage;
  if (imageFile.type === 'image/jpeg' || imageFile.name.endsWith('.jpg') || imageFile.name.endsWith('.jpeg')) {
    embeddedImage = await pdfDoc.embedJpg(buffer);
  } else {
    embeddedImage = await pdfDoc.embedPng(buffer);
  }

  const { width, height } = embeddedImage.scale(1.0);
  const page = pdfDoc.addPage([width, height]);
  page.drawImage(embeddedImage, { x: 0, y: 0, width, height });

  return await pdfDoc.save({ useObjectStreams: true });
}

export async function convertPdfToDocx(pdfBuffer: ArrayBuffer): Promise<Blob> {
  const loadingTask = pdfjsLib.getDocument({ data: pdfBuffer.slice(0) });
  const pdf = await loadingTask.promise;
  let fullHtml = `
    <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head><meta charset='utf-8'><title>Converted Document</title></head>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; padding: 20px;">
  `;

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    fullHtml += `<div style="page-break-after: always; margin-bottom: 30px;"><h4 style="color:#666;">--- Page ${i} ---</h4>`;
    
    let lastY: number | undefined;
    let pageText = '';
    for (const item of textContent.items as any[]) {
      if (lastY !== item.transform[5] && lastY !== undefined) pageText += '<br/>';
      pageText += item.str + ' ';
      lastY = item.transform[5];
    }
    fullHtml += `<p>${pageText}</p></div>`;
  }

  fullHtml += '</body></html>';
  return new Blob([fullHtml], { type: 'application/msword' });
}

export async function convertPdfToSpreadsheet(pdfBuffer: ArrayBuffer): Promise<string> {
  const loadingTask = pdfjsLib.getDocument({ data: pdfBuffer.slice(0) });
  const pdf = await loadingTask.promise;
  const rows: string[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    let currentRow: string[] = [];
    let lastY: number | null = null;

    for (const item of textContent.items as any[]) {
      const currentY = Math.round(item.transform[5]);
      if (lastY !== null && Math.abs(currentY - lastY) > 6) {
        if (currentRow.length > 0) rows.push(currentRow.join(','));
        currentRow = [];
      }
      currentRow.push(`"${item.str.replace(/"/g, '""')}"`);
      lastY = currentY;
    }
    if (currentRow.length > 0) rows.push(currentRow.join(','));
  }

  return rows.join('\n');
}

export interface ReplaceTextOptions {
  pageIndex: number;
  pdfX: number;
  pdfY: number; // Exact native baseline from PDF transform matrix
  pdfWidth: number;
  fontSize: number;
  newText: string;
  isBold?: boolean;
  textColor: { r: number; g: number; b: number };
  bgColor: { r: number; g: number; b: number };
}

/**
 * Erases existing text with a zero-bleed mask and writes replacement text matching baseline and color
 */
export async function replaceExistingPdfText(
  pdfBuffer: ArrayBuffer,
  opts: ReplaceTextOptions
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(pdfBuffer.slice(0), { ignoreEncryption: true });
  
  // Pick font matching original weight
  const font = await pdfDoc.embedFont(
    opts.isBold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica
  );
  
  const page = pdfDoc.getPage(opts.pageIndex);

  // 1. Calculate mask width: cover original width, or expand horizontally only if new text is longer
  const newTextWidth = font.widthOfTextAtSize(opts.newText, opts.fontSize);
  const maskWidth = Math.max(opts.pdfWidth, newTextWidth) + 1;

  // 2. Exact vertical bounding box (tight ascender/descender bounds - ZERO bleed into lines above/below)
  const descent = opts.fontSize * 0.22;
  const ascent = opts.fontSize * 0.82;
  const maskHeight = descent + ascent;
  const maskY = opts.pdfY - descent;

  // 3. Draw background mask matching the document paper tint
  page.drawRectangle({
    x: opts.pdfX - 0.5,
    y: maskY,
    width: maskWidth,
    height: maskHeight,
    color: rgb(opts.bgColor.r, opts.bgColor.g, opts.bgColor.b),
  });

  // 4. Draw replacement text directly at the exact original baseline
  page.drawText(opts.newText, {
    x: opts.pdfX,
    y: opts.pdfY,
    size: opts.fontSize,
    font,
    color: rgb(opts.textColor.r, opts.textColor.g, opts.textColor.b),
  });

  return await pdfDoc.save({ useObjectStreams: true });
}
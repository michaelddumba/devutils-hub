import { PDFDocument, PDFPage, PDFFont, PDFImage, rgb, StandardFonts } from 'pdf-lib';

export interface InvoiceItem {
  id: string;
  description: string;
  quantity: number;
  rate: number;
}

export interface InvoiceData {
  type: 'INVOICE' | 'RECEIPT' | 'QUOTE';
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  currency: string;
  currencySymbol: string;
  fromName: string;
  fromEmail: string;
  fromAddress: string;
  clientName: string;
  clientEmail: string;
  clientAddress: string;
  items: InvoiceItem[];
  taxRatePercent: number;
  discountPercent: number;
  shippingFee: number;
  notes: string;
  paymentDetails: string;
  // Company Logo Options
  logoDataUrl?: string | null;
  logoSize?: number; // max dimension in points (30 to 120)
  // Sizable Headed Paper Options
  letterheadDataUrl?: string | null;
  letterheadWidthPercent?: number; // 20 to 100
  letterheadAlign?: 'left' | 'center' | 'right';
  letterheadTopOffset?: number; // points from top edge
  letterheadTopMargin?: number; // content start clearance from top edge
  hideIssuerOnLetterhead?: boolean;
  repeatLetterheadOnPages?: boolean;
  // Signature Options
  signatureDataUrl?: string | null;
  signatoryName?: string;
}

const PAGE_WIDTH = 595.28; // A4 width in pt
const PAGE_HEIGHT = 841.89; // A4 height in pt
const MARGIN_X = 50;
const BOTTOM_SAFE_MARGIN = 55;

async function embedDataUrlImage(pdfDoc: PDFDocument, dataUrl: string): Promise<PDFImage> {
  const base64Content = dataUrl.split(',')[1];
  const binaryString = atob(base64Content);
  const bytes = Uint8Array.from(binaryString, (c) => c.charCodeAt(0));
  const isPng = dataUrl.startsWith('data:image/png');
  return isPng ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const words = (text || 'Item').split(/\s+/);
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    if (font.widthOfTextAtSize(testLine, fontSize) <= maxWidth) {
      currentLine = testLine;
    } else {
      if (currentLine) lines.push(currentLine);
      currentLine = word;
    }
  }
  if (currentLine) lines.push(currentLine);
  return lines.length > 0 ? lines : ['Item'];
}

function drawLetterhead(page: PDFPage, bgImage: PDFImage, data: InvoiceData) {
  const widthPercent = Math.min(100, Math.max(15, data.letterheadWidthPercent ?? 100));
  const align = data.letterheadAlign ?? 'center';
  const topOffset = Math.max(0, data.letterheadTopOffset ?? 0);

  const dims = bgImage.scale(1);
  const aspectRatio = dims.height / dims.width;

  const targetWidth = PAGE_WIDTH * (widthPercent / 100);
  const targetHeight = targetWidth * aspectRatio;

  let targetX = 0;
  if (align === 'center') {
    targetX = (PAGE_WIDTH - targetWidth) / 2;
  } else if (align === 'right') {
    targetX = PAGE_WIDTH - targetWidth;
  }

  const targetY = PAGE_HEIGHT - topOffset - targetHeight;

  page.drawImage(bgImage, {
    x: targetX,
    y: targetY,
    width: targetWidth,
    height: targetHeight
  });
}

function drawTableHeader(
  page: PDFPage,
  y: number,
  fontBold: PDFFont,
  colorDark: ReturnType<typeof rgb>,
  colorFill: ReturnType<typeof rgb>
): number {
  const tableWidth = PAGE_WIDTH - MARGIN_X * 2;
  const headerHeight = 22;

  page.drawRectangle({
    x: MARGIN_X,
    y: y - 4,
    width: tableWidth,
    height: headerHeight,
    color: colorFill
  });

  page.drawText('DESCRIPTION', { x: MARGIN_X + 10, y: y + 4, size: 8.5, font: fontBold, color: colorDark });
  page.drawText('QTY', { x: MARGIN_X + 270, y: y + 4, size: 8.5, font: fontBold, color: colorDark });
  page.drawText('RATE', { x: MARGIN_X + 340, y: y + 4, size: 8.5, font: fontBold, color: colorDark });
  page.drawText('AMOUNT', { x: MARGIN_X + 430, y: y + 4, size: 8.5, font: fontBold, color: colorDark });

  return y - 16;
}

export async function generateInvoicePdf(data: InvoiceData): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  let page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // Palette
  const colorDark = rgb(0.08, 0.08, 0.1);
  const colorMuted = rgb(0.42, 0.45, 0.5);
  const colorBorder = rgb(0.85, 0.87, 0.9);
  const colorFill = rgb(0.97, 0.98, 0.99);
  const colorAccent = rgb(0.06, 0.65, 0.45);

  // Pre-embed letterhead image once if provided
  let letterheadImage: PDFImage | null = null;
  if (data.letterheadDataUrl) {
    try {
      letterheadImage = await embedDataUrlImage(pdfDoc, data.letterheadDataUrl);
      drawLetterhead(page, letterheadImage, data);
    } catch {
      letterheadImage = null;
    }
  }

  const hasLetterhead = Boolean(letterheadImage);
  const topClearance = hasLetterhead ? (data.letterheadTopMargin ?? 140) : 50;
  let cursorY = PAGE_HEIGHT - topClearance;

  // 1. Embed Company Logo (works standalone or alongside headed paper)
  let drewLogo = false;
  let renderedLogoHeight = 0;
  if (data.logoDataUrl) {
    try {
      const logoImage = await embedDataUrlImage(pdfDoc, data.logoDataUrl);
      const maxDim = Math.min(130, Math.max(28, data.logoSize ?? 56));
      const scale = Math.min(maxDim / logoImage.width, maxDim / logoImage.height, 1.5);
      const logoWidth = logoImage.width * scale;
      const logoHeight = logoImage.height * scale;

      page.drawImage(logoImage, {
        x: MARGIN_X,
        y: cursorY - logoHeight + 16,
        width: logoWidth,
        height: logoHeight
      });
      drewLogo = true;
      renderedLogoHeight = logoHeight;
    } catch {
      drewLogo = false;
    }
  }

  // 2. Document Title & Number
  const typeText = data.type;
  page.drawText(typeText, {
    x: PAGE_WIDTH - MARGIN_X - fontBold.widthOfTextAtSize(typeText, 22),
    y: cursorY,
    size: 22,
    font: fontBold,
    color: colorDark
  });

  const numText = `#${data.invoiceNumber || 'INV-001'}`;
  page.drawText(numText, {
    x: PAGE_WIDTH - MARGIN_X - fontRegular.widthOfTextAtSize(numText, 10),
    y: cursorY - 16,
    size: 10,
    font: fontRegular,
    color: colorMuted
  });

  cursorY -= drewLogo ? Math.max(52, renderedLogoHeight + 14) : 42;

  // 3. From / Bill To / Details Columns
  const hideIssuer = hasLetterhead && Boolean(data.hideIssuerOnLetterhead);
  const clientColX = hideIssuer ? MARGIN_X : 230;

  if (!hideIssuer) {
    page.drawText('ISSUED BY', { x: MARGIN_X, y: cursorY, size: 8.5, font: fontBold, color: colorMuted });
  }
  page.drawText('BILLED TO', { x: clientColX, y: cursorY, size: 8.5, font: fontBold, color: colorMuted });
  page.drawText('DETAILS', { x: 410, y: cursorY, size: 8.5, font: fontBold, color: colorMuted });

  cursorY -= 14;

  let fromY = cursorY;
  if (!hideIssuer) {
    page.drawText(data.fromName || 'Your Business Name', { x: MARGIN_X, y: fromY, size: 10, font: fontBold, color: colorDark });
    fromY -= 13;
    if (data.fromEmail) {
      page.drawText(data.fromEmail, { x: MARGIN_X, y: fromY, size: 8.5, font: fontRegular, color: colorMuted });
      fromY -= 12;
    }
    if (data.fromAddress) {
      data.fromAddress.split('\n').slice(0, 3).forEach((line) => {
        page.drawText(line, { x: MARGIN_X, y: fromY, size: 8.5, font: fontRegular, color: colorMuted });
        fromY -= 12;
      });
    }
  }

  let toY = cursorY;
  page.drawText(data.clientName || 'Client Name', { x: clientColX, y: toY, size: 10, font: fontBold, color: colorDark });
  toY -= 13;
  if (data.clientEmail) {
    page.drawText(data.clientEmail, { x: clientColX, y: toY, size: 8.5, font: fontRegular, color: colorMuted });
    toY -= 12;
  }
  if (data.clientAddress) {
    data.clientAddress.split('\n').slice(0, 3).forEach((line) => {
      page.drawText(line, { x: clientColX, y: toY, size: 8.5, font: fontRegular, color: colorMuted });
      toY -= 12;
    });
  }

  let metaY = cursorY;
  page.drawText(`Issue Date: ${data.issueDate}`, { x: 410, y: metaY, size: 8.5, font: fontRegular, color: colorDark });
  metaY -= 13;
  page.drawText(`Due Date: ${data.dueDate}`, { x: 410, y: metaY, size: 8.5, font: fontRegular, color: colorDark });

  cursorY = Math.min(fromY, toY, metaY) - 22;

  // Helper to spawn continuation pages cleanly
  const startContinuationPage = (subtitle: string) => {
    page = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    if (letterheadImage && (data.repeatLetterheadOnPages ?? true)) {
      drawLetterhead(page, letterheadImage, data);
      cursorY = PAGE_HEIGHT - topClearance;
    } else {
      cursorY = PAGE_HEIGHT - 50;
    }

    const contLabel = `${data.type} #${data.invoiceNumber} — ${subtitle}`;
    page.drawText(contLabel, {
      x: MARGIN_X,
      y: cursorY,
      size: 9,
      font: fontBold,
      color: colorMuted
    });
    cursorY -= 18;
  };

  // 4. Table Header & Paginated Line Items
  const tableWidth = PAGE_WIDTH - MARGIN_X * 2;
  cursorY = drawTableHeader(page, cursorY, fontBold, colorDark, colorFill);

  let subtotal = 0;

  for (const item of data.items) {
    const qty = Number(item.quantity) || 0;
    const rate = Number(item.rate) || 0;
    const lineTotal = qty * rate;
    subtotal += lineTotal;

    const descLines = wrapText(item.description, fontRegular, 9, 245);
    const rowHeight = Math.max(22, descLines.length * 12 + 10);

    if (cursorY - rowHeight < BOTTOM_SAFE_MARGIN) {
      startContinuationPage('Continued');
      cursorY = drawTableHeader(page, cursorY, fontBold, colorDark, colorFill);
    }

    const rateFormatted = `${data.currencySymbol}${rate.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
    const lineFormatted = `${data.currencySymbol}${lineTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

    const firstLineY = cursorY - 14;

    descLines.forEach((line, lineIdx) => {
      page.drawText(line, {
        x: MARGIN_X + 10,
        y: firstLineY - lineIdx * 12,
        size: 9,
        font: fontRegular,
        color: colorDark
      });
    });

    page.drawText(String(qty), { x: MARGIN_X + 270, y: firstLineY, size: 9, font: fontRegular, color: colorDark });
    page.drawText(rateFormatted, { x: MARGIN_X + 340, y: firstLineY, size: 9, font: fontRegular, color: colorDark });
    page.drawText(lineFormatted, { x: MARGIN_X + 430, y: firstLineY, size: 9, font: fontBold, color: colorDark });

    const dividerY = cursorY - rowHeight;
    page.drawLine({
      start: { x: MARGIN_X, y: dividerY },
      end: { x: MARGIN_X + tableWidth, y: dividerY },
      thickness: 0.5,
      color: colorBorder
    });

    cursorY = dividerY;
  }

  // 5. Calculate space required for Closing Block (Totals + Notes + Signature)
  const discountAmount = subtotal * (data.discountPercent / 100);
  const taxableBase = subtotal - discountAmount;
  const taxAmount = taxableBase * (data.taxRatePercent / 100);
  const total = taxableBase + taxAmount + (Number(data.shippingFee) || 0);

  let closingHeightNeeded = 95;
  if (data.discountPercent > 0) closingHeightNeeded += 15;
  if (data.taxRatePercent > 0) closingHeightNeeded += 15;
  if (data.shippingFee > 0) closingHeightNeeded += 15;
  if (data.signatureDataUrl) closingHeightNeeded += 75;
  if (data.paymentDetails || data.notes) closingHeightNeeded = Math.max(closingHeightNeeded, 145);

  if (cursorY - closingHeightNeeded < BOTTOM_SAFE_MARGIN) {
    startContinuationPage('Summary & Payment');
  }

  cursorY -= 20;
  const totalsStartY = cursorY;
  const totalsX = PAGE_WIDTH - 230;

  const drawSummaryLine = (label: string, value: string, isTotal = false) => {
    page.drawText(label, {
      x: totalsX,
      y: cursorY,
      size: isTotal ? 11 : 9,
      font: isTotal ? fontBold : fontRegular,
      color: isTotal ? colorAccent : colorMuted
    });

    const valWidth = (isTotal ? fontBold : fontRegular).widthOfTextAtSize(value, isTotal ? 11.5 : 9);
    page.drawText(value, {
      x: PAGE_WIDTH - MARGIN_X - valWidth,
      y: cursorY,
      size: isTotal ? 11.5 : 9,
      font: isTotal ? fontBold : fontRegular,
      color: isTotal ? colorAccent : colorDark
    });
    cursorY -= isTotal ? 20 : 14;
  };

  drawSummaryLine('Subtotal:', `${data.currencySymbol}${subtotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}`);

  if (data.discountPercent > 0) {
    drawSummaryLine(`Discount (${data.discountPercent}%):`, `-${data.currencySymbol}${discountAmount.toFixed(2)}`);
  }
  if (data.taxRatePercent > 0) {
    drawSummaryLine(`Tax (${data.taxRatePercent}%):`, `${data.currencySymbol}${taxAmount.toFixed(2)}`);
  }
  if (data.shippingFee > 0) {
    drawSummaryLine('Shipping / Fee:', `${data.currencySymbol}${Number(data.shippingFee).toFixed(2)}`);
  }

  page.drawLine({
    start: { x: totalsX, y: cursorY + 5 },
    end: { x: PAGE_WIDTH - MARGIN_X, y: cursorY + 5 },
    thickness: 1,
    color: colorBorder
  });

  cursorY -= 8;
  drawSummaryLine('Total Due:', `${data.currencySymbol}${total.toLocaleString('en-US', { minimumFractionDigits: 2 })}`, true);

  // 6. Signature Block (Bottom-Right below Totals)
  if (data.signatureDataUrl) {
    try {
      const sigImage = await embedDataUrlImage(pdfDoc, data.signatureDataUrl);
      const maxSigW = 130;
      const maxSigH = 48;
      const scale = Math.min(maxSigW / sigImage.width, maxSigH / sigImage.height, 1);
      const sigW = sigImage.width * scale;
      const sigH = sigImage.height * scale;

      const sigBlockY = Math.max(cursorY - 52, BOTTOM_SAFE_MARGIN + 10);
      const sigLineX = PAGE_WIDTH - 190;

      page.drawImage(sigImage, {
        x: sigLineX + (140 - sigW) / 2,
        y: sigBlockY + 14,
        width: sigW,
        height: sigH
      });

      page.drawLine({
        start: { x: sigLineX, y: sigBlockY + 10 },
        end: { x: PAGE_WIDTH - MARGIN_X, y: sigBlockY + 10 },
        thickness: 0.75,
        color: colorMuted
      });

      const label = data.signatoryName?.trim() || 'Authorized Signature';
      const labelW = fontRegular.widthOfTextAtSize(label, 8);
      page.drawText(label, {
        x: sigLineX + (140 - labelW) / 2,
        y: sigBlockY,
        size: 8,
        font: fontRegular,
        color: colorMuted
      });
    } catch {
      // Skip signature if image fails to decode
    }
  }

  // 7. Payment Instructions & Terms (Left column aligned with Totals)
  let leftY = totalsStartY;
  if (data.paymentDetails) {
    page.drawText('PAYMENT INSTRUCTIONS', { x: MARGIN_X, y: leftY, size: 8, font: fontBold, color: colorMuted });
    leftY -= 12;
    data.paymentDetails.split('\n').slice(0, 4).forEach((line) => {
      page.drawText(line.slice(0, 52), { x: MARGIN_X, y: leftY, size: 8, font: fontRegular, color: colorDark });
      leftY -= 11;
    });
  }

  if (data.notes) {
    leftY -= 6;
    page.drawText('TERMS & NOTES', { x: MARGIN_X, y: leftY, size: 8, font: fontBold, color: colorMuted });
    leftY -= 12;
    data.notes.split('\n').slice(0, 3).forEach((line) => {
      page.drawText(line.slice(0, 52), { x: MARGIN_X, y: leftY, size: 8, font: fontRegular, color: colorDark });
      leftY -= 11;
    });
  }

  // 8. Stamp Page Numbers on Multi-Page Documents
  const allPages = pdfDoc.getPages();
  if (allPages.length > 1) {
    allPages.forEach((p, idx) => {
      const pageLabel = `Page ${idx + 1} of ${allPages.length}`;
      const labelWidth = fontRegular.widthOfTextAtSize(pageLabel, 8);
      p.drawText(pageLabel, {
        x: PAGE_WIDTH - MARGIN_X - labelWidth,
        y: 28,
        size: 8,
        font: fontRegular,
        color: colorMuted
      });
    });
  }

  return await pdfDoc.save({ useObjectStreams: true });
}
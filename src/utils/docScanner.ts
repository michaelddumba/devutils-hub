export type ScanFilterMode = 'color' | 'crisp-doc' | 'bw-receipt';

export interface CornerPoint {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

export interface ScannedPage {
  id: string;
  dataUrl: string;
  width: number;
  height: number;
  timestamp: string;
}

/**
 * Enhances a raw video frame or photo into a clean document scan
 * using shadow normalization, contrast stretching, and optional B&W thresholding.
 */
export function processDocumentCanvas(
  sourceCanvas: HTMLCanvasElement,
  filter: ScanFilterMode
): HTMLCanvasElement {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return sourceCanvas;

  ctx.drawImage(sourceCanvas, 0, 0, w, h);
  if (filter === 'color') return out;

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Estimate local paper background brightness using 16x16 grid block maximums
  const grid = 16;
  const cellW = Math.max(1, Math.ceil(w / grid));
  const cellH = Math.max(1, Math.ceil(h / grid));
  const bgLuma = new Float32Array(grid * grid);

  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      let maxVal = 60;
      const startY = gy * cellH;
      const endY = Math.min(h, startY + cellH);
      const startX = gx * cellW;
      const endX = Math.min(w, startX + cellW);

      for (let y = startY; y < endY; y += 2) {
        for (let x = startX; x < endX; x += 2) {
          const idx = (y * w + x) * 4;
          const luma = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
          if (luma > maxVal) maxVal = luma;
        }
      }
      bgLuma[gy * grid + gx] = maxVal;
    }
  }

  // Normalize shadows & boost ink contrast
  for (let y = 0; y < h; y++) {
    const gy = Math.min(grid - 1, Math.floor(y / cellH));
    for (let x = 0; x < w; x++) {
      const gx = Math.min(grid - 1, Math.floor(x / cellW));
      const whiteRef = bgLuma[gy * grid + gx] || 220;
      const scale = 255 / Math.max(80, whiteRef);

      const idx = (y * w + x) * 4;
      let r = Math.min(255, data[idx] * scale);
      let g = Math.min(255, data[idx + 1] * scale);
      let b = Math.min(255, data[idx + 2] * scale);

      // S-curve contrast boost
      r = Math.min(255, Math.max(0, (r - 128) * 1.35 + 138));
      g = Math.min(255, Math.max(0, (g - 128) * 1.35 + 138));
      b = Math.min(255, Math.max(0, (b - 128) * 1.35 + 138));

      if (filter === 'bw-receipt') {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const bw = lum > 175 ? 255 : lum < 110 ? 0 : Math.round(((lum - 110) / 65) * 255);
        data[idx] = bw;
        data[idx + 1] = bw;
        data[idx + 2] = bw;
      } else {
        // Clean white paper background while preserving colored stamps/signatures
        if (r > 215 && g > 215 && b > 215) {
          data[idx] = 255;
          data[idx + 1] = 255;
          data[idx + 2] = 255;
        } else {
          data[idx] = r;
          data[idx + 1] = g;
          data[idx + 2] = b;
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return out;
}

/**
 * Perspective-warps a 4-corner quadrilateral (TL, TR, BR, BL in normalized 0..1 coords)
 * into a flat rectangular canvas using inverse homography.
 */
export function warpPerspectiveQuad(
  source: HTMLVideoElement | HTMLCanvasElement,
  corners: [CornerPoint, CornerPoint, CornerPoint, CornerPoint]
): HTMLCanvasElement {
  const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.height;

  const pts = corners.map((c) => ({ x: c.x * srcW, y: c.y * srcH }));
  const topW = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  const botW = Math.hypot(pts[2].x - pts[3].x, pts[2].y - pts[3].y);
  const leftH = Math.hypot(pts[3].x - pts[0].x, pts[3].y - pts[0].y);
  const rightH = Math.hypot(pts[2].x - pts[1].x, pts[2].y - pts[1].y);

  const dstW = Math.max(100, Math.round(Math.max(topW, botW)));
  const dstH = Math.max(100, Math.round(Math.max(leftH, rightH)));

  const tmp = document.createElement('canvas');
  tmp.width = srcW;
  tmp.height = srcH;
  const tmpCtx = tmp.getContext('2d')!;
  tmpCtx.drawImage(source, 0, 0, srcW, srcH);
  const srcImg = tmpCtx.getImageData(0, 0, srcW, srcH).data;

  const out = document.createElement('canvas');
  out.width = dstW;
  out.height = dstH;
  const outCtx = out.getContext('2d')!;
  const outData = outCtx.createImageData(dstW, dstH);
  const dst = outData.data;

  // Bilinear quad interpolation (fast & zero-dependency)
  const [tl, tr, br, bl] = pts;
  for (let y = 0; y < dstH; y++) {
    const v = y / Math.max(1, dstH - 1);
    const lx = tl.x + (bl.x - tl.x) * v;
    const ly = tl.y + (bl.y - tl.y) * v;
    const rx = tr.x + (br.x - tr.x) * v;
    const ry = tr.y + (br.y - tr.y) * v;

    for (let x = 0; x < dstW; x++) {
      const u = x / Math.max(1, dstW - 1);
      const sx = Math.min(srcW - 1, Math.max(0, Math.round(lx + (rx - lx) * u)));
      const sy = Math.min(srcH - 1, Math.max(0, Math.round(ly + (ry - ly) * u)));

      const sIdx = (sy * srcW + sx) * 4;
      const dIdx = (y * dstW + x) * 4;
      dst[dIdx] = srcImg[sIdx];
      dst[dIdx + 1] = srcImg[sIdx + 1];
      dst[dIdx + 2] = srcImg[sIdx + 2];
      dst[dIdx + 3] = 255;
    }
  }

  outCtx.putImageData(outData, 0, 0);
  return out;
}

/**
 * Bundles one or more scanned JPEG/PNG data URLs into a valid multi-page PDF Blob
 * with zero external dependencies.
 */
export async function buildMultiPagePdf(pages: ScannedPage[]): Promise<Blob> {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let bytePos = 0;

  const pushStr = (str: string) => {
    const bytes = encoder.encode(str);
    chunks.push(bytes);
    bytePos += bytes.length;
  };

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    bytePos += bytes.length;
  };

  const startObj = (objNum: number) => {
    offsets[objNum] = bytePos;
    pushStr(`${objNum} 0 obj\n`);
  };

  pushStr('%PDF-1.4\n');

  // Convert each page dataUrl into baseline JPEG bytes for compact PDF embedding
  const jpegPages: { bytes: Uint8Array; w: number; h: number }[] = [];
  for (const p of pages) {
    const img = new Image();
    img.src = p.dataUrl;
    await img.decode();

    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);

    const jpegDataUrl = c.toDataURL('image/jpeg', 0.9);
    const b64 = jpegDataUrl.split(',')[1];
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    jpegPages.push({ bytes, w: c.width, h: c.height });
  }

  // Object 1: Catalog, Object 2: Pages root
  // Each page uses 3 objects: Page (3 + i*3), Content stream (4 + i*3), Image XObject (5 + i*3)
  startObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  const pageRefs = jpegPages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  startObj(2);
  pushStr(`<< /Type /Pages /Kids [ ${pageRefs} ] /Count ${jpegPages.length} >>\nendobj\n`);

  jpegPages.forEach((jp, i) => {
    const pageObj = 3 + i * 3;
    const contentObj = 4 + i * 3;
    const imgObj = 5 + i * 3;

    // Fit onto standard Letter/A4 proportional page (595pt width)
    const ptW = 595;
    const ptH = Math.round((jp.h / Math.max(1, jp.w)) * ptW);

    startObj(pageObj);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im0 ${imgObj} 0 R >> >> /Contents ${contentObj} 0 R >>\nendobj\n`
    );

    const streamCmd = `q ${ptW} 0 0 ${ptH} 0 0 cm /Im0 Do Q\n`;
    startObj(contentObj);
    pushStr(`<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}endstream\nendobj\n`);

    startObj(imgObj);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${jp.w} /Height ${jp.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jp.bytes.length} >>\nstream\n`
    );
    pushBytes(jp.bytes);
    pushStr('\nendstream\nendobj\n');
  });

  const xrefPos = bytePos;
  const totalObjs = 3 + jpegPages.length * 3;
  pushStr(`xref\n0 ${totalObjs}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < totalObjs; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);
  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

export const AIRSYNC_PDF_STORAGE_KEY = 'airsync_pending_pdf';

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(bin);
}

/**
 * Bundles scanned pages into a PDF and opens /tools/pdf-studio with the PDF
 * pre-loaded 100% client-side (works across both same-origin web and Chrome Extension).
 */
export async function openScannedPdfInStudio(
  pages: ScannedPage[],
  hubOrigin: string
): Promise<void> {
  if (pages.length === 0) return;

  const pdfBlob = await buildMultiPagePdf(pages);
  const buffer = await pdfBlob.arrayBuffer();
  const base64 = bytesToBase64(new Uint8Array(buffer));
  const filename = `airsync-scan-${Date.now()}.pdf`;

  const payload = {
    type: 'AIRSYNC_PDF_IMPORT',
    filename,
    base64,
    pageCount: pages.length,
    createdAt: Date.now()
  };

  // Trailing slash prevents Astro/Cloudflare 308 redirect from dropping the hash or delaying load
  const targetUrl = `${hubOrigin.replace(/\/$/, '')}/tools/pdf-studio/#airsync-import`;

  // 1. Same-origin web app handoff via localStorage
  try {
    if (typeof window !== 'undefined' && window.location.origin === new URL(targetUrl).origin) {
      localStorage.setItem(AIRSYNC_PDF_STORAGE_KEY, JSON.stringify(payload));
      window.location.href = targetUrl;
      return;
    }
  } catch {
    // Fall through to cross-origin handoff
  }

  // 2. Cross-origin Extension -> Web tab handoff (DO NOT pass 'noopener', otherwise event.source is null)
  const studioWin = window.open(targetUrl, '_blank');
  if (!studioWin) return;

  let delivered = false;
  const onAck = (event: MessageEvent) => {
    if (event.data?.type === 'AIRSYNC_PDF_ACK') {
      delivered = true;
      window.removeEventListener('message', onAck);
      clearInterval(retryTimer);
    }
  };
  window.addEventListener('message', onAck);

  let attempts = 0;
  const retryTimer = setInterval(() => {
    attempts++;
    if (delivered || attempts > 30 || studioWin.closed) {
      clearInterval(retryTimer);
      window.removeEventListener('message', onAck);
      return;
    }
    try {
      studioWin.postMessage(payload, new URL(targetUrl).origin);
    } catch {
      // Tab still loading
    }
  }, 350);
}
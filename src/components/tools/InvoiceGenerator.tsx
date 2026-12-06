import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Plus,
  Trash2,
  Download,
  Upload,
  Coins,
  Loader2,
  FileImage,
  PenTool,
  Eraser,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Building2
} from 'lucide-react';
import { generateInvoicePdf, type InvoiceData, type InvoiceItem } from '@/utils/invoicePdf';

const CURRENCIES = [
  { code: 'USD', symbol: '$', name: 'US Dollar ($)' },
  { code: 'EUR', symbol: '€', name: 'Euro (€)' },
  { code: 'GBP', symbol: '£', name: 'British Pound (£)' },
  { code: 'CAD', symbol: 'CA$', name: 'Canadian Dollar ($)' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar ($)' },
  { code: 'UGX', symbol: 'USh', name: 'Ugandan Shilling (USh)' },
  { code: 'KES', symbol: 'KSh', name: 'Kenyan Shilling (KSh)' },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee (₹)' }
];

const INK_COLORS = [
  { id: 'black', label: 'Black', hex: '#09090b', bg: 'bg-zinc-950' },
  { id: 'blue', label: 'Blue', hex: '#2563eb', bg: 'bg-blue-600' },
  { id: 'red', label: 'Red', hex: '#dc2626', bg: 'bg-red-600' },
  { id: 'green', label: 'Green', hex: '#16a34a', bg: 'bg-green-600' }
];

export default function InvoiceGenerator() {
  const [docType, setDocType] = useState<'INVOICE' | 'RECEIPT' | 'QUOTE'>('INVOICE');
  const [currency, setCurrency] = useState(CURRENCIES[0]);
  const [invoiceNumber, setInvoiceNumber] = useState('INV-2026-001');
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  );

  // Party states
  const [fromName, setFromName] = useState('Acme Studio LLC');
  const [fromEmail, setFromEmail] = useState('billing@acmestudio.dev');
  const [fromAddress, setFromAddress] = useState('100 Innovation Way\nKampala, Uganda');

  const [clientName, setClientName] = useState('Global Tech Partners');
  const [clientEmail, setClientEmail] = useState('ap@globaltech.io');
  const [clientAddress, setClientAddress] = useState('452 Market Street\nSan Francisco, CA 94105');

  // Items
  const [items, setItems] = useState<InvoiceItem[]>([
    { id: '1', description: 'Full-Stack Web Application Development', quantity: 40, rate: 75 },
    { id: '2', description: 'Cloudflare Pages Zero-Trust Setup & Optimization', quantity: 1, rate: 500 }
  ]);

  // Adjustments
  const [taxRate, setTaxRate] = useState<number>(0);
  const [discount, setDiscount] = useState<number>(0);
  const [shippingFee, setShippingFee] = useState<number>(0);

  // Extras
  const [notes, setNotes] = useState('Thank you for your business. Payment expected within 14 business days.');
  const [paymentDetails, setPaymentDetails] = useState('Bank: Standard Chartered\nAccount: 01029384756\nSwift/BIC: SCBLUGKX');

  // Company Logo State
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoSize, setLogoSize] = useState<number>(56);

  // Sizable Headed Paper (Letterhead) State
  const [letterheadUrl, setLetterheadUrl] = useState<string | null>(null);
  const [letterheadWidthPercent, setLetterheadWidthPercent] = useState<number>(100);
  const [letterheadAlign, setLetterheadAlign] = useState<'left' | 'center' | 'right'>('center');
  const [letterheadTopOffset, setLetterheadTopOffset] = useState<number>(0);
  const [letterheadTopMargin, setLetterheadTopMargin] = useState<number>(145);
  const [hideIssuerOnLetterhead, setHideIssuerOnLetterhead] = useState<boolean>(true);
  const [repeatLetterheadOnPages, setRepeatLetterheadOnPages] = useState<boolean>(true);

  // Signature State
  const [signatureMode, setSignatureMode] = useState<'none' | 'draw' | 'upload'>('none');
  const [signatureUrl, setSignatureUrl] = useState<string | null>(null);
  const [signatoryName, setSignatoryName] = useState<string>('Authorized Signatory');
  const [sigColor, setSigColor] = useState<string>(INK_COLORS[0].hex);
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);

  const [isExporting, setIsExporting] = useState(false);

  // Configure high-DPI transparent signature canvas
  useEffect(() => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = sigColor;
  }, [sigColor, signatureMode]);

  const startDraw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    setIsDrawing(true);
    const canvas = sigCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    ctx.beginPath();
    ctx.moveTo((clientX - rect.left) * scaleX, (clientY - rect.top) * scaleY);
  };

  const drawStroke = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = sigCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    ctx.lineWidth = 4.5;
    ctx.lineTo((clientX - rect.left) * scaleX, (clientY - rect.top) * scaleY);
    ctx.stroke();
  };

  const endDraw = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    const canvas = sigCanvasRef.current;
    if (canvas) {
      setSignatureUrl(canvas.toDataURL('image/png'));
    }
  };

  const clearSignatureCanvas = () => {
    const canvas = sigCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setSignatureUrl(null);
  };

  // Line item manipulation
  const addItem = () => {
    setItems((prev) => [
      ...prev,
      { id: Math.random().toString(36).slice(2, 7), description: '', quantity: 1, rate: 0 }
    ]);
  };

  const updateItem = (id: string, field: keyof InvoiceItem, value: any) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const removeItem = (id: string) => {
    if (items.length > 1) {
      setItems((prev) => prev.filter((i) => i.id !== id));
    }
  };

  // Math Calculations
  const subtotal = useMemo(() => {
    return items.reduce((acc, curr) => acc + (Number(curr.quantity) || 0) * (Number(curr.rate) || 0), 0);
  }, [items]);

  const discountAmount = useMemo(() => subtotal * (discount / 100), [subtotal, discount]);
  const taxableBase = useMemo(() => subtotal - discountAmount, [subtotal, discountAmount]);
  const taxAmount = useMemo(() => taxableBase * (taxRate / 100), [taxableBase, taxRate]);
  const grandTotal = useMemo(() => taxableBase + taxAmount + (Number(shippingFee) || 0), [taxableBase, taxAmount, shippingFee]);

  // Paginate items for the Live A4 Preview to mirror PDF page breaks
  const paginatedPreviewPages = useMemo(() => {
    const clearance = letterheadUrl ? letterheadTopMargin : 50;
    const logoExtraPt = logoUrl ? Math.max(0, logoSize - 40) : 0;
    const firstPageAvailablePt = Math.max(180, 841.89 - clearance - logoExtraPt - 170 - 55);
    const nextPageAvailablePt = Math.max(240, 841.89 - (letterheadUrl && repeatLetterheadOnPages ? clearance : 50) - 50 - 55);
    const closingBlockPt = 165;

    const pages: { items: InvoiceItem[]; showSummaryOnThisPage: boolean }[] = [];
    let currentBucket: InvoiceItem[] = [];
    let usedHeight = 0;

    items.forEach((item) => {
      const estLines = Math.max(1, Math.ceil((item.description || 'Item').length / 42));
      const rowHeight = Math.max(22, estLines * 12 + 10);
      const limit = pages.length === 0 ? firstPageAvailablePt : nextPageAvailablePt;

      if (usedHeight + rowHeight > limit && currentBucket.length > 0) {
        pages.push({ items: currentBucket, showSummaryOnThisPage: false });
        currentBucket = [item];
        usedHeight = rowHeight;
      } else {
        currentBucket.push(item);
        usedHeight += rowHeight;
      }
    });

    const lastPageLimit = pages.length === 0 ? firstPageAvailablePt : nextPageAvailablePt;
    if (usedHeight + closingBlockPt <= lastPageLimit) {
      pages.push({ items: currentBucket, showSummaryOnThisPage: true });
    } else {
      pages.push({ items: currentBucket, showSummaryOnThisPage: false });
      pages.push({ items: [], showSummaryOnThisPage: true });
    }

    return pages;
  }, [items, letterheadUrl, letterheadTopMargin, repeatLetterheadOnPages, logoUrl, logoSize]);

  // Normalizes PNG, JPG, and WebP uploads via Canvas so pdf-lib always embeds cleanly
  const readNormalizedImage = (file: File, onLoad: (result: string) => void) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const rawDataUrl = event.target?.result as string;
      if (!rawDataUrl) return;

      if (file.type === 'image/png' || file.type === 'image/jpeg') {
        onLoad(rawDataUrl);
        return;
      }

      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0);
        onLoad(canvas.toDataURL('image/png'));
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  // PDF Export
  const handleDownloadPdf = async () => {
    setIsExporting(true);
    try {
      const payload: InvoiceData = {
        type: docType,
        invoiceNumber,
        issueDate,
        dueDate,
        currency: currency.code,
        currencySymbol: currency.symbol,
        fromName,
        fromEmail,
        fromAddress,
        clientName,
        clientEmail,
        clientAddress,
        items,
        taxRatePercent: taxRate,
        discountPercent: discount,
        shippingFee,
        notes,
        paymentDetails,
        logoDataUrl: logoUrl,
        logoSize,
        letterheadDataUrl: letterheadUrl,
        letterheadWidthPercent,
        letterheadAlign,
        letterheadTopOffset,
        letterheadTopMargin,
        hideIssuerOnLetterhead,
        repeatLetterheadOnPages,
        signatureDataUrl: signatureUrl,
        signatoryName
      };

      const pdfBytes = await generateInvoicePdf(payload);
      const blob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${docType.toLowerCase()}-${invoiceNumber || 'draft'}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      console.error(err);
      alert('Failed to generate PDF document.');
    } finally {
      setIsExporting(false);
    }
  };

  const hideIssuer = Boolean(letterheadUrl && hideIssuerOnLetterhead);

  const getLetterheadPreviewStyle = (): React.CSSProperties => {
    const base: React.CSSProperties = {
      width: `${letterheadWidthPercent}%`,
      height: 'auto',
      top: `${(letterheadTopOffset / 841.89) * 100}%`
    };
    if (letterheadAlign === 'left') base.left = '0px';
    if (letterheadAlign === 'right') base.right = '0px';
    if (letterheadAlign === 'center') {
      base.left = '50%';
      base.transform = 'translateX(-50%)';
    }
    return base;
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 w-full">
      {/* LEFT: Editor Workstation */}
      <div className="xl:col-span-7 flex flex-col gap-5">
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-5">
          {/* Top Controls: Type & Currency */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
            <div className="flex gap-1.5 bg-zinc-950 p-1 border border-zinc-800 rounded-lg">
              {(['INVOICE', 'RECEIPT', 'QUOTE'] as const).map((type) => (
                <button
                  key={type}
                  onClick={() => setDocType(type)}
                  className={`px-3 py-1 rounded text-xs font-semibold transition-colors ${
                    docType === type
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <Coins className="w-4 h-4 text-zinc-400" />
              <select
                value={currency.code}
                onChange={(e) => {
                  const found = CURRENCIES.find((c) => c.code === e.target.value);
                  if (found) setCurrency(found);
                }}
                className="bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1 text-xs text-zinc-200 focus:outline-none"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Dedicated Company Logo Section */}
          <div className="p-3.5 bg-zinc-950/70 border border-zinc-800 rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {logoUrl ? (
                  <div className="w-10 h-10 rounded-lg bg-white p-1 flex items-center justify-center border border-zinc-700 shrink-0 overflow-hidden">
                    <img src={logoUrl} alt="Company Logo" className="max-w-full max-h-full object-contain" />
                  </div>
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-500 shrink-0">
                    <Building2 className="w-4 h-4" />
                  </div>
                )}
                <div>
                  <span className="text-xs font-semibold text-zinc-200 block">Company Logo</span>
                  <span className="text-[11px] text-zinc-400">PNG, JPG, or WebP (renders at top-left)</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <label className="cursor-pointer px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{logoUrl ? 'Change Logo' : 'Upload Logo'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) readNormalizedImage(f, setLogoUrl);
                    }}
                    className="hidden"
                  />
                </label>
                {logoUrl && (
                  <button
                    onClick={() => setLogoUrl(null)}
                    className="text-xs text-red-400 hover:text-red-300 px-2 py-1"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            {logoUrl && (
              <div className="pt-2 border-t border-zinc-800/80">
                <label className="text-[11px] text-zinc-400 block mb-1">
                  Logo Size ({logoSize}pt)
                </label>
                <input
                  type="range"
                  min="30"
                  max="120"
                  value={logoSize}
                  onChange={(e) => setLogoSize(parseInt(e.target.value, 10))}
                  className="w-full accent-emerald-500"
                />
              </div>
            )}
          </div>

          {/* Sizable Headed Paper (Letterhead) Section */}
          <div className="p-3.5 bg-zinc-950/70 border border-zinc-800 rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileImage className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-semibold text-zinc-200">Headed Paper / Company Letterhead</span>
              </div>
              <div className="flex items-center gap-2">
                <label className="cursor-pointer px-3 py-1 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{letterheadUrl ? 'Change Letterhead' : 'Upload Letterhead'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) readNormalizedImage(f, setLetterheadUrl);
                    }}
                    className="hidden"
                  />
                </label>
                {letterheadUrl && (
                  <button
                    onClick={() => setLetterheadUrl(null)}
                    className="text-xs text-red-400 hover:text-red-300 px-2 py-1"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            {letterheadUrl && (
              <div className="space-y-3 pt-2.5 border-t border-zinc-800/80">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] text-zinc-400 block mb-1">
                      Letterhead Width ({letterheadWidthPercent}%)
                    </label>
                    <input
                      type="range"
                      min="20"
                      max="100"
                      value={letterheadWidthPercent}
                      onChange={(e) => setLetterheadWidthPercent(parseInt(e.target.value, 10))}
                      className="w-full accent-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-zinc-400 block mb-1">
                      Top Position Offset ({letterheadTopOffset}pt)
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="150"
                      value={letterheadTopOffset}
                      onChange={(e) => setLetterheadTopOffset(parseInt(e.target.value, 10))}
                      className="w-full accent-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-zinc-400 block mb-1">Horizontal Alignment</label>
                    <div className="flex gap-1 bg-zinc-900 p-0.5 border border-zinc-800 rounded-lg">
                      {[
                        { id: 'left', icon: AlignLeft, label: 'Left' },
                        { id: 'center', icon: AlignCenter, label: 'Center' },
                        { id: 'right', icon: AlignRight, label: 'Right' }
                      ].map((al) => {
                        const Icon = al.icon;
                        return (
                          <button
                            key={al.id}
                            onClick={() => setLetterheadAlign(al.id as any)}
                            className={`flex-1 py-1 rounded flex items-center justify-center transition-colors ${
                              letterheadAlign === al.id
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                            title={al.label}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="text-[11px] text-zinc-400 block mb-1">
                      Content Top Clearance ({letterheadTopMargin}pt)
                    </label>
                    <input
                      type="range"
                      min="40"
                      max="280"
                      value={letterheadTopMargin}
                      onChange={(e) => setLetterheadTopMargin(parseInt(e.target.value, 10))}
                      className="w-full accent-emerald-500"
                    />
                  </div>

                  <div className="flex flex-col justify-center gap-1.5">
                    <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hideIssuerOnLetterhead}
                        onChange={(e) => setHideIssuerOnLetterhead(e.target.checked)}
                        className="accent-emerald-500 rounded"
                      />
                      <span>Hide "Issued By" text</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={repeatLetterheadOnPages}
                        onChange={(e) => setRepeatLetterheadOnPages(e.target.checked)}
                        className="accent-emerald-500 rounded"
                      />
                      <span>Repeat letterhead on multi-page exports</span>
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Document Identifiers */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1 font-medium">{docType} Number</label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 font-mono focus:border-zinc-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1 font-medium">Issue Date</label>
              <input
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:border-zinc-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1 font-medium">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:border-zinc-700 focus:outline-none"
              />
            </div>
          </div>

          {/* Issuer & Client Parties */}
          <div className={`grid grid-cols-1 ${hideIssuer ? '' : 'sm:grid-cols-2'} gap-4 pt-1`}>
            {!hideIssuer && (
              <div className="p-3.5 bg-zinc-950/60 border border-zinc-800/80 rounded-xl space-y-2">
                <span className="text-[10px] font-semibold text-emerald-400 uppercase tracking-wider block">From (Your Business)</span>
                <input
                  type="text"
                  value={fromName}
                  onChange={(e) => setFromName(e.target.value)}
                  placeholder="Company / Freelancer Name"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1 text-xs text-zinc-200 focus:outline-none"
                />
                <input
                  type="email"
                  value={fromEmail}
                  onChange={(e) => setFromEmail(e.target.value)}
                  placeholder="billing@email.com"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1 text-xs text-zinc-200 focus:outline-none"
                />
                <textarea
                  value={fromAddress}
                  onChange={(e) => setFromAddress(e.target.value)}
                  placeholder="Address line..."
                  rows={2}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1 text-xs text-zinc-200 focus:outline-none resize-none"
                />
              </div>
            )}

            <div className="p-3.5 bg-zinc-950/60 border border-zinc-800/80 rounded-xl space-y-2">
              <span className="text-[10px] font-semibold text-sky-400 uppercase tracking-wider block">Billed To (Client)</span>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Client / Company Name"
                className="w-full bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1 text-xs text-zinc-200 focus:outline-none"
              />
              <input
                type="email"
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                placeholder="client@company.com"
                className="w-full bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1 text-xs text-zinc-200 focus:outline-none"
              />
              <textarea
                value={clientAddress}
                onChange={(e) => setClientAddress(e.target.value)}
                placeholder="Client address..."
                rows={2}
                className="w-full bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1 text-xs text-zinc-200 focus:outline-none resize-none"
              />
            </div>
          </div>

          {/* Dynamic Itemized Table */}
          <div className="space-y-2 pt-1">
            <div className="flex justify-between items-center">
              <span className="text-xs font-semibold text-zinc-200">
                Line Items & Services ({items.length})
              </span>
              <button
                onClick={addItem}
                className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1 font-medium transition-colors"
              >
                <Plus className="w-3.5 h-3.5" /> Add Row
              </button>
            </div>

            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {items.map((item, idx) => {
                const lineTotal = (Number(item.quantity) || 0) * (Number(item.rate) || 0);
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap sm:flex-nowrap items-center gap-2 bg-zinc-950 p-2 rounded-lg border border-zinc-800"
                  >
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) => updateItem(item.id, 'description', e.target.value)}
                      placeholder={`Item #${idx + 1} description`}
                      className="flex-1 bg-transparent text-xs text-zinc-100 focus:outline-none px-2 py-1 min-w-[140px]"
                    />
                    <div className="flex items-center gap-2">
                      <div className="w-16">
                        <input
                          type="number"
                          min="0"
                          value={item.quantity}
                          onChange={(e) => updateItem(item.id, 'quantity', parseFloat(e.target.value))}
                          placeholder="Qty"
                          className="w-full bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-xs text-center text-zinc-200 focus:outline-none font-mono"
                        />
                      </div>
                      <div className="w-24">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={item.rate}
                          onChange={(e) => updateItem(item.id, 'rate', parseFloat(e.target.value))}
                          placeholder="Rate"
                          className="w-full bg-zinc-900 border border-zinc-800 rounded px-2 py-1 text-xs text-right text-zinc-200 focus:outline-none font-mono"
                        />
                      </div>
                      <span className="w-24 text-right font-mono text-xs text-emerald-400 font-semibold px-1">
                        {currency.symbol}{lineTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </span>
                      <button
                        onClick={() => removeItem(item.id)}
                        disabled={items.length <= 1}
                        className="p-1 text-zinc-500 hover:text-red-400 disabled:opacity-30 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tax, Discounts & Fees */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div className="bg-zinc-950 p-2.5 rounded-lg border border-zinc-800">
              <label className="text-[10px] text-zinc-400 block mb-1">Discount %</label>
              <input
                type="number"
                min="0"
                max="100"
                value={discount}
                onChange={(e) => setDiscount(parseFloat(e.target.value) || 0)}
                className="w-full bg-transparent text-xs text-zinc-200 font-mono focus:outline-none"
              />
            </div>
            <div className="bg-zinc-950 p-2.5 rounded-lg border border-zinc-800">
              <label className="text-[10px] text-zinc-400 block mb-1">Tax Rate (VAT / Sales) %</label>
              <input
                type="number"
                min="0"
                max="100"
                value={taxRate}
                onChange={(e) => setTaxRate(parseFloat(e.target.value) || 0)}
                className="w-full bg-transparent text-xs text-zinc-200 font-mono focus:outline-none"
              />
            </div>
            <div className="bg-zinc-950 p-2.5 rounded-lg border border-zinc-800">
              <label className="text-[10px] text-zinc-400 block mb-1">Shipping / Extra Fee ({currency.symbol})</label>
              <input
                type="number"
                min="0"
                value={shippingFee}
                onChange={(e) => setShippingFee(parseFloat(e.target.value) || 0)}
                className="w-full bg-transparent text-xs text-zinc-200 font-mono focus:outline-none"
              />
            </div>
          </div>

          {/* Notes & Bank Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1 font-medium">Payment Instructions / Bank Wire</label>
              <textarea
                value={paymentDetails}
                onChange={(e) => setPaymentDetails(e.target.value)}
                rows={3}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2 text-xs text-zinc-300 focus:outline-none resize-none font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1 font-medium">Terms & Notes</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2 text-xs text-zinc-300 focus:outline-none resize-none"
              />
            </div>
          </div>

          {/* Signature Section */}
          <div className="p-3.5 bg-zinc-950/70 border border-zinc-800 rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PenTool className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-semibold text-zinc-200">Authorized Signature</span>
              </div>
              <div className="flex gap-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800">
                {[
                  { id: 'none', label: 'None' },
                  { id: 'draw', label: 'Draw Pad' },
                  { id: 'upload', label: 'Upload Image' }
                ].map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => {
                      setSignatureMode(opt.id as any);
                      if (opt.id === 'none') setSignatureUrl(null);
                    }}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                      signatureMode === opt.id
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {signatureMode === 'draw' && (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-zinc-400 mr-1">Ink:</span>
                    {INK_COLORS.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => setSigColor(c.hex)}
                        className={`w-5 h-5 rounded-full ${c.bg} border-2 transition-transform ${
                          sigColor === c.hex ? 'border-emerald-400 scale-110' : 'border-transparent'
                        }`}
                        title={c.label}
                      />
                    ))}
                  </div>
                  <button
                    onClick={clearSignatureCanvas}
                    className="text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1"
                  >
                    <Eraser className="w-3.5 h-3.5" /> Clear
                  </button>
                </div>

                <canvas
                  ref={sigCanvasRef}
                  width={560}
                  height={160}
                  onMouseDown={startDraw}
                  onMouseMove={drawStroke}
                  onMouseUp={endDraw}
                  onMouseLeave={endDraw}
                  onTouchStart={startDraw}
                  onTouchMove={drawStroke}
                  onTouchEnd={endDraw}
                  style={{
                    width: '100%',
                    height: '88px',
                    cursor: `url('/10601400_41915.svg') 0 32, crosshair`
                  }}
                  className="bg-white border border-zinc-400 rounded-lg shadow-inner touch-none"
                />
              </div>
            )}

            {signatureMode === 'upload' && (
              <div className="flex items-center gap-3 pt-1">
                <label className="cursor-pointer px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{signatureUrl ? 'Replace Signature Image' : 'Select Signature Image'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) readNormalizedImage(f, setSignatureUrl);
                    }}
                    className="hidden"
                  />
                </label>
                {signatureUrl && (
                  <button
                    onClick={() => setSignatureUrl(null)}
                    className="text-xs text-red-400 hover:text-red-300"
                  >
                    Remove
                  </button>
                )}
              </div>
            )}

            {signatureMode !== 'none' && (
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Signatory Label / Title</label>
                <input
                  type="text"
                  value={signatoryName}
                  onChange={(e) => setSignatoryName(e.target.value)}
                  placeholder="Authorized Signatory"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 focus:outline-none"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* RIGHT: Multi-Page Live Styled A4 Paper Preview & Download Action */}
      <div className="xl:col-span-5 flex flex-col gap-4">
        {/* Export Action Card */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-xs text-zinc-400 flex items-center gap-2">
              <span>Total Calculated</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono">
                {paginatedPreviewPages.length} {paginatedPreviewPages.length === 1 ? 'Page' : 'Pages'}
              </span>
            </div>
            <div className="text-xl font-bold font-mono text-emerald-400">
              {currency.symbol}{grandTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </div>
          </div>
          <button
            onClick={handleDownloadPdf}
            disabled={isExporting}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold rounded-lg text-xs flex items-center gap-2 transition-all shadow-md"
          >
            {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            <span>Export Clean PDF</span>
          </button>
        </div>

        {/* Multi-Page Scaled A4 Paper Stack */}
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 overflow-y-auto max-h-[840px] space-y-5 shadow-inner">
          {paginatedPreviewPages.map((pageSlice, pageIdx) => {
            const isFirstPage = pageIdx === 0;
            const showLetterhead = Boolean(letterheadUrl && (isFirstPage || repeatLetterheadOnPages));
            const topPaddingPx = showLetterhead ? `${Math.round(letterheadTopMargin * 0.65)}px` : '24px';

            return (
              <div key={pageIdx} className="space-y-1.5">
                {paginatedPreviewPages.length > 1 && (
                  <div className="flex justify-between items-center text-[10px] text-zinc-500 font-mono px-1">
                    <span>Page {pageIdx + 1} of {paginatedPreviewPages.length}</span>
                    {!isFirstPage && <span>Continuation</span>}
                  </div>
                )}

                <div
                  style={{ paddingTop: topPaddingPx }}
                  className="relative bg-white text-zinc-900 rounded px-6 pb-8 shadow-2xl min-w-[340px] text-[11px] font-sans flex flex-col justify-between min-h-[580px] overflow-hidden"
                >
                  {/* Sizable Headed Paper Layer */}
                  {showLetterhead && letterheadUrl && (
                    <img
                      src={letterheadUrl}
                      alt="Company Letterhead"
                      style={getLetterheadPreviewStyle()}
                      className="absolute pointer-events-none select-none z-0"
                    />
                  )}

                  <div className="relative z-10">
                    {isFirstPage ? (
                      <>
                        {/* Page 1 Header */}
                        <div className="flex justify-between items-start border-b border-zinc-200/80 pb-4 mb-4">
                          <div>
                            {logoUrl ? (
                              <img
                                src={logoUrl}
                                alt="Company Logo"
                                style={{ maxHeight: `${Math.round(logoSize * 0.85)}px` }}
                                className="max-w-[140px] object-contain mb-2"
                              />
                            ) : (
                              !hideIssuer && (
                                <div className="w-9 h-9 rounded bg-emerald-600 text-white flex items-center justify-center font-bold text-xs mb-2">
                                  {fromName.slice(0, 2).toUpperCase() || 'IN'}
                                </div>
                              )
                            )}
                            {!hideIssuer && (
                              <>
                                <div className="font-bold text-xs text-zinc-900">{fromName || 'Your Business'}</div>
                                <div className="text-[10px] text-zinc-500">{fromEmail}</div>
                              </>
                            )}
                          </div>
                          <div className="text-right">
                            <div className="text-lg font-extrabold text-zinc-900 tracking-tight">{docType}</div>
                            <div className="text-[10px] font-mono text-zinc-500">#{invoiceNumber}</div>
                            <div className="text-[10px] text-zinc-600 mt-1">Date: {issueDate}</div>
                            <div className="text-[10px] text-zinc-600">Due: {dueDate}</div>
                          </div>
                        </div>

                        {/* Client Info */}
                        <div className="mb-4">
                          <span className="text-[9px] uppercase font-bold text-zinc-400 tracking-wider block">Billed To</span>
                          <div className="font-semibold text-zinc-800">{clientName || 'Client Name'}</div>
                          <div className="text-[10px] text-zinc-500">{clientEmail}</div>
                        </div>
                      </>
                    ) : (
                      <div className="text-[10px] font-bold text-zinc-500 border-b border-zinc-200 pb-2 mb-3">
                        {docType} #{invoiceNumber} — {pageSlice.items.length > 0 ? 'Continued' : 'Summary & Payment'}
                      </div>
                    )}

                    {/* Items Table */}
                    {pageSlice.items.length > 0 && (
                      <table className="w-full text-left mb-4">
                        <thead>
                          <tr className="border-b border-zinc-200 text-[10px] text-zinc-500 uppercase">
                            <th className="py-1">Description</th>
                            <th className="py-1 text-center">Qty</th>
                            <th className="py-1 text-right">Rate</th>
                            <th className="py-1 text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100">
                          {pageSlice.items.map((item) => (
                            <tr key={item.id}>
                              <td className="py-1.5 font-medium text-zinc-800">{item.description || 'Item'}</td>
                              <td className="py-1.5 text-center text-zinc-600">{item.quantity}</td>
                              <td className="py-1.5 text-right font-mono text-zinc-600">
                                {currency.symbol}{Number(item.rate).toFixed(2)}
                              </td>
                              <td className="py-1.5 text-right font-mono font-semibold text-zinc-900">
                                {currency.symbol}{(item.quantity * item.rate).toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>

                  {/* Closing Summary, Notes & Signature */}
                  {pageSlice.showSummaryOnThisPage && (
                    <div className="relative z-10">
                      <div className="border-t border-zinc-200/80 pt-2 flex justify-between items-start gap-4">
                        <div className="max-w-[54%] text-[9px] text-zinc-600">
                          {paymentDetails && (
                            <div className="mb-2">
                              <span className="font-bold text-zinc-800 block">Payment Details:</span>
                              <pre className="whitespace-pre-line font-sans">{paymentDetails}</pre>
                            </div>
                          )}
                          {notes && (
                            <div>
                              <span className="font-bold text-zinc-800 block">Notes:</span>
                              <p>{notes}</p>
                            </div>
                          )}
                        </div>

                        <div className="w-40 text-right space-y-1">
                          <div className="flex justify-between text-[10px] text-zinc-500">
                            <span>Subtotal:</span>
                            <span className="font-mono text-zinc-800">{currency.symbol}{subtotal.toFixed(2)}</span>
                          </div>
                          {discount > 0 && (
                            <div className="flex justify-between text-[10px] text-emerald-600">
                              <span>Discount ({discount}%):</span>
                              <span className="font-mono">-{currency.symbol}{discountAmount.toFixed(2)}</span>
                            </div>
                          )}
                          {taxRate > 0 && (
                            <div className="flex justify-between text-[10px] text-zinc-500">
                              <span>Tax ({taxRate}%):</span>
                              <span className="font-mono text-zinc-800">+{currency.symbol}{taxAmount.toFixed(2)}</span>
                            </div>
                          )}
                          {shippingFee > 0 && (
                            <div className="flex justify-between text-[10px] text-zinc-500">
                              <span>Fee:</span>
                              <span className="font-mono text-zinc-800">+{currency.symbol}{Number(shippingFee).toFixed(2)}</span>
                            </div>
                          )}
                          <div className="flex justify-between text-xs font-bold text-zinc-900 border-t border-zinc-300 pt-1">
                            <span>Total:</span>
                            <span className="font-mono text-emerald-600">{currency.symbol}{grandTotal.toFixed(2)}</span>
                          </div>

                          {/* Signature Preview Block */}
                          {signatureUrl && (
                            <div className="pt-5 flex flex-col items-center">
                              <img
                                src={signatureUrl}
                                alt="Signature"
                                className="max-h-11 max-w-[120px] object-contain mb-1"
                              />
                              <div className="w-32 border-t border-zinc-400 pt-0.5 text-[8.5px] text-zinc-500 text-center">
                                {signatoryName || 'Authorized Signature'}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {paginatedPreviewPages.length > 1 && (
                    <div className="relative z-10 text-right text-[8.5px] text-zinc-400 pt-3">
                      Page {pageIdx + 1} of {paginatedPreviewPages.length}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
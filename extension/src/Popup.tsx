import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import {
  QrCode,
  ArrowLeftRight,
  Download,
  Copy,
  Check,
  RefreshCw,
  ExternalLink,
  PanelRight,
  PictureInPicture2,
  ShieldCheck,
  Loader2,
  Upload,
  Send,
  Camera,
  FileText,
  Crop,
  Trash2,
  Sparkles
} from 'lucide-react';
import {
  HUB_ORIGIN,
  createExtensionSession,
  ExtensionAirSyncReceiver,
  formatBytes,
  type ReceivedExtensionItem,
  type SyncStatus
} from './airsyncClient';
import {
  processDocumentCanvas,
  warpPerspectiveQuad,
  buildMultiPagePdf,
  openScannedPdfInStudio,
  type ScanFilterMode,
  type CornerPoint,
  type ScannedPage
} from './docScanner';

const DEFAULT_CORNERS: [CornerPoint, CornerPoint, CornerPoint, CornerPoint] = [
  { x: 0.08, y: 0.08 },
  { x: 0.92, y: 0.08 },
  { x: 0.92, y: 0.92 },
  { x: 0.08, y: 0.92 }
];

export default function Popup() {
  const params = new URLSearchParams(window.location.search);
  const initialMode = params.get('mode') === 'receive' ? 'sync' : 'tab-qr';
  const initialPayload = params.get('payload') || '';
  const forcedView = params.get('view');

  const [mode, setMode] = useState<'tab-qr' | 'sync'>(initialMode);
  const [isSidePanel, setIsSidePanel] = useState<boolean>(forcedView !== 'popup');

  // Mode 1: Active Tab / Custom Text QR
  const [qrPayload, setQrPayload] = useState<string>(initialPayload);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedPayload, setCopiedPayload] = useState<boolean>(false);

  // Mode 2: Two-Way AirSync & Document Scanner
  const [pairingUri, setPairingUri] = useState<string>('');
  const [pairingQrUrl, setPairingQrUrl] = useState<string>('');
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('initializing');
  const [transportLabel, setTransportLabel] = useState<string>('');
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [progressName, setProgressName] = useState<string>('');
  const [items, setItems] = useState<ReceivedExtensionItem[]>([]);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  // Document Scanner State
  const [scanFilter, setScanFilter] = useState<ScanFilterMode>('crisp-doc');
  const [cropEnabled, setCropEnabled] = useState<boolean>(false);
  const [corners, setCorners] =
    useState<[CornerPoint, CornerPoint, CornerPoint, CornerPoint]>(DEFAULT_CORNERS);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [scannedPages, setScannedPages] = useState<ScannedPage[]>([]);
  const [isBuildingPdf, setIsBuildingPdf] = useState<boolean>(false);

  // PC -> Phone Sending State
  const [sendingPct, setSendingPct] = useState<number | null>(null);
  const [sendingName, setSendingName] = useState<string>('');
  const [pcMessage, setPcMessage] = useState<string>('');
  const [sendFeedback, setSendFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const receiverRef = useRef<ExtensionAirSyncReceiver | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const castVideoRef = useRef<HTMLVideoElement>(null);
  const viewfinderRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (castVideoRef.current) {
      castVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  useEffect(() => {
    if (forcedView === 'popup') {
      setIsSidePanel(false);
      return;
    }
    const checkContainer = () => {
      setIsSidePanel(window.innerHeight > 540 || window.innerWidth !== 380);
    };
    checkContainer();
    window.addEventListener('resize', checkContainer);
    return () => window.removeEventListener('resize', checkContainer);
  }, [forcedView]);

  // Drag handler for 4-corner perspective crop handles
  useEffect(() => {
    if (draggingIdx === null) return;

    const handleMove = (e: PointerEvent) => {
      const box = viewfinderRef.current?.getBoundingClientRect();
      if (!box) return;
      const nx = Math.min(0.98, Math.max(0.02, (e.clientX - box.left) / box.width));
      const ny = Math.min(0.98, Math.max(0.02, (e.clientY - box.top) / box.height));
      setCorners((prev) => {
        const next = [...prev] as [CornerPoint, CornerPoint, CornerPoint, CornerPoint];
        next[draggingIdx] = { x: nx, y: ny };
        return next;
      });
    };

    const handleUp = () => setDraggingIdx(null);

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [draggingIdx]);

  // Sync active tab URL automatically
  useEffect(() => {
    if (initialPayload || typeof chrome === 'undefined' || !chrome.tabs) {
      if (!initialPayload) setQrPayload(HUB_ORIGIN);
      return;
    }

    const syncActiveTab = () => {
      chrome.tabs.query({ active: true, lastFocusedWindow: true }, (tabs) => {
        const activeUrl = tabs[0]?.url;
        if (
          activeUrl &&
          !activeUrl.startsWith('chrome://') &&
          !activeUrl.startsWith('chrome-extension://') &&
          !activeUrl.startsWith('edge://')
        ) {
          setQrPayload(activeUrl);
        } else if (!qrPayload) {
          setQrPayload(HUB_ORIGIN);
        }
      });
    };

    syncActiveTab();
    const onActivated = () => syncActiveTab();
    const onUpdated = (_tabId: number, changeInfo: chrome.tabs.TabChangeInfo) => {
      if (changeInfo.url) syncActiveTab();
    };

    chrome.tabs.onActivated?.addListener(onActivated);
    chrome.tabs.onUpdated?.addListener(onUpdated);

    return () => {
      chrome.tabs.onActivated?.removeListener(onActivated);
      chrome.tabs.onUpdated?.removeListener(onUpdated);
    };
  }, [initialPayload]);

  useEffect(() => {
    if (!qrPayload.trim()) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(qrPayload, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#1F2937', light: '#FFFFFF' }
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [qrPayload]);

  const startSession = async () => {
    receiverRef.current?.cleanup();
    setSendFeedback(null);
    setRemoteStream(null);
    const session = await createExtensionSession();
    setPairingUri(session.pairingUri);

    const qrImg = await QRCode.toDataURL(session.pairingUri, {
      width: 220,
      margin: 3,
      errorCorrectionLevel: 'L',
      color: { dark: '#1F2937', light: '#FFFFFF' }
    });
    setPairingQrUrl(qrImg);

    const receiver = new ExtensionAirSyncReceiver({
      onStatus: (st, detail) => {
        setSyncStatus(st);
        if (detail) setTransportLabel(detail);
      },
      onProgress: (pct, name) => {
        setProgressPct(pct);
        if (name) setProgressName(name);
      },
      onItem: (item) => {
        setItems((prev) => [item, ...prev]);
      },
      onRemoteStream: (stream) => setRemoteStream(stream)
    });

    receiverRef.current = receiver;
    await receiver.start(session.sessionId, session.cryptoKey);
  };

  useEffect(() => {
    if (mode !== 'sync') return;
    startSession();
    return () => {
      receiverRef.current?.cleanup();
      receiverRef.current = null;
    };
  }, [mode]);

  // Snap & Enhance Document Page from Live Phone Camera
  const handleSnapDocumentPage = () => {
    const video = castVideoRef.current;
    if (!video || !video.videoWidth) return;

    let baseCanvas: HTMLCanvasElement;
    if (cropEnabled) {
      baseCanvas = warpPerspectiveQuad(video, corners);
    } else {
      baseCanvas = document.createElement('canvas');
      baseCanvas.width = video.videoWidth;
      baseCanvas.height = video.videoHeight;
      baseCanvas.getContext('2d')?.drawImage(video, 0, 0, baseCanvas.width, baseCanvas.height);
    }

    const enhanced = processDocumentCanvas(baseCanvas, scanFilter);
    const dataUrl = enhanced.toDataURL('image/png');

    setScannedPages((prev) => [
      ...prev,
      {
        id: Math.random().toString(36).slice(2, 9),
        dataUrl,
        width: enhanced.width,
        height: enhanced.height,
        timestamp: new Date().toLocaleTimeString()
      }
    ]);
  };

  // Export all snapped pages into a single multi-page PDF
  const handleDownloadScannedPdf = async () => {
    if (scannedPages.length === 0) return;
    setIsBuildingPdf(true);
    try {
      const pdfBlob = await buildMultiPagePdf(scannedPages);
      const url = URL.createObjectURL(pdfBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `airsync-scan-${Date.now()}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsBuildingPdf(false);
    }
  };

  const handleSendFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !receiverRef.current) return;
    setSendFeedback(null);

    const files = Array.from(fileList);
    for (const file of files) {
      setSendingName(file.name);
      setSendingPct(0);
      try {
        await receiverRef.current.sendFileToPhone(file, (pct) => setSendingPct(pct));
        setSendFeedback({ type: 'ok', text: `Sent "${file.name}" to phone` });
      } catch (err: unknown) {
        setSendFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'Failed to send file'
        });
        break;
      }
    }

    setSendingPct(null);
    setSendingName('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pcMessage.trim();
    if (!trimmed || !receiverRef.current) return;

    try {
      receiverRef.current.sendTextToPhone(trimmed);
      setPcMessage('');
      setSendFeedback({ type: 'ok', text: 'Sent note/link to phone' });
    } catch (err: unknown) {
      setSendFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to send text'
      });
    }
  };

  const openFloatingPopup = () => {
    if (typeof chrome !== 'undefined' && chrome.windows) {
      chrome.windows.create({
        url: chrome.runtime.getURL(
          `popup.html?view=popup&mode=${mode === 'sync' ? 'receive' : 'tab-qr'}`
        ),
        type: 'popup',
        width: 400,
        height: 620
      });
    }
  };

  const dockToSidePanel = async () => {
    if (typeof chrome !== 'undefined' && chrome.sidePanel && chrome.windows) {
      const currentWin = await chrome.windows.getLastFocused();
      if (currentWin.id) {
        await chrome.sidePanel.open({ windowId: currentWin.id });
        if (forcedView === 'popup') window.close();
      }
    }
  };

  return (
    <div
      className={`${
        isSidePanel ? 'w-full min-h-screen' : 'w-[380px]'
      } bg-white text-gray-800 flex flex-col justify-between overflow-x-hidden`}
    >
      <div>
        {/* Charcoal Header (#4A4A4A) + Orange Brand Accent (#F48120) */}
        <header className="bg-[#4A4A4A] text-white px-4 py-3 border-b-4 border-[#F48120] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded bg-[#F48120] text-white font-mono text-xs font-bold flex items-center justify-center">
              &gt;_
            </span>
            <span className="font-semibold text-sm tracking-tight">AirSync QR &amp; Drop</span>
          </div>

          <div className="flex items-center gap-2">
            {isSidePanel ? (
              <button
                type="button"
                onClick={openFloatingPopup}
                className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[11px] text-gray-100 flex items-center gap-1 cursor-pointer"
                title="Open in Floating Popup Window"
              >
                <PictureInPicture2 className="w-3 h-3 text-[#F48120]" />
                <span>Popup</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={dockToSidePanel}
                className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[11px] text-gray-100 flex items-center gap-1 cursor-pointer"
                title="Dock to Browser Side Panel"
              >
                <PanelRight className="w-3 h-3 text-[#F48120]" />
                <span>Side View</span>
              </button>
            )}

            <a
              href={HUB_ORIGIN}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-gray-200 hover:text-white flex items-center gap-1"
              title="Open DevUtils Hub Web Suite"
            >
              <span>Hub</span>
              <ExternalLink className="w-3 h-3 text-[#F48120]" />
            </a>
          </div>
        </header>

        {/* Mode Switcher Tabs */}
        <div className="bg-[#F3F4F6] p-2 border-b border-gray-200 flex gap-1.5">
          <button
            type="button"
            onClick={() => setMode('tab-qr')}
            className={`flex-1 py-1.5 px-2.5 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              mode === 'tab-qr'
                ? 'bg-[#2C93E3] text-white shadow-xs'
                : 'bg-white text-gray-700 border border-gray-200 hover:border-[#2C93E3]/50'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Instant Tab QR</span>
          </button>

          <button
            type="button"
            onClick={() => setMode('sync')}
            className={`flex-1 py-1.5 px-2.5 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              mode === 'sync'
                ? 'bg-[#2C93E3] text-white shadow-xs'
                : 'bg-white text-gray-700 border border-gray-200 hover:border-[#2C93E3]/50'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>Two-Way AirSync</span>
          </button>
        </div>

        {/* VIEW 1: BEAM ACTIVE TAB OR TEXT TO PHONE */}
        {mode === 'tab-qr' && (
          <div className="p-4 space-y-3.5">
            <div className="bg-[#F3F4F6] border border-gray-200 rounded-xl p-4 flex flex-col items-center justify-center">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Tab QR Code"
                  className="w-48 h-48 rounded-lg bg-white p-2 border border-gray-200 shadow-xs"
                />
              ) : (
                <div className="w-48 h-48 flex items-center justify-center text-xs text-gray-400">
                  Enter URL or text below
                </div>
              )}
              <span className="text-[11px] text-gray-500 mt-2.5 text-center">
                {isSidePanel
                  ? 'Auto-updates as you switch tabs • Scan with phone camera'
                  : 'Point your phone camera to open instantly'}
              </span>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-gray-600 block">
                URL or Text Payload (Editable)
              </label>
              <textarea
                value={qrPayload}
                onChange={(e) => setQrPayload(e.target.value)}
                rows={3}
                placeholder="https://..."
                className="w-full bg-[#F3F4F6] border border-gray-300 rounded-lg p-2 text-xs font-mono text-gray-800 focus:border-[#2C93E3] focus:bg-white focus:outline-none resize-none"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(qrPayload);
                  setCopiedPayload(true);
                  setTimeout(() => setCopiedPayload(false), 1500);
                }}
                className="flex-1 py-2 bg-[#F3F4F6] hover:bg-gray-200 border border-gray-300 text-gray-800 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedPayload ? (
                  <Check className="w-3.5 h-3.5 text-[#2C93E3]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedPayload ? 'Copied' : 'Copy Text'}</span>
              </button>

              {qrDataUrl && (
                <a
                  href={qrDataUrl}
                  download={`airsync-qr-${Date.now()}.png`}
                  className="flex-1 py-2 bg-[#F48120] hover:bg-[#DC6E12] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Save PNG</span>
                </a>
              )}
            </div>
          </div>
        )}

        {/* VIEW 2: TWO-WAY AIRSYNC & DOCUMENT SCANNER */}
        {mode === 'sync' && (
          <div className="p-4 space-y-3.5">
            {/* Status Bar */}
            <div className="flex items-center justify-between bg-[#F3F4F6] border border-gray-200 rounded-lg px-3 py-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                {syncStatus === 'connected' ? (
                  <span className="text-[#2C93E3] flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#2C93E3] animate-pulse" />
                    Connected ({transportLabel || 'E2E'})
                  </span>
                ) : syncStatus === 'error' ? (
                  <span className="text-red-600 truncate max-w-[210px]" title={transportLabel}>
                    {transportLabel || 'Connection Error'}
                  </span>
                ) : (
                  <span className="text-gray-700 flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F48120]" />
                    Waiting for Phone Scan...
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={startSession}
                className="p-1.5 bg-white hover:bg-gray-100 border border-gray-200 rounded-md text-gray-600 cursor-pointer"
                title="Generate New QR Session"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* LIVE DOCUMENT SCANNER VIEWFINDER */}
            {remoteStream && (
              <div className="bg-[#1F2937] border border-[#2C93E3] rounded-xl p-3 space-y-2.5 text-white">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#F48120]" />
                    <span>Live Document Scanner</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setCropEnabled((v) => !v)}
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold flex items-center gap-1 cursor-pointer ${
                        cropEnabled
                          ? 'bg-[#F48120] text-white'
                          : 'bg-white/10 hover:bg-white/20 text-gray-200'
                      }`}
                      title="Toggle 4-Corner Perspective Deskew"
                    >
                      <Crop className="w-3 h-3" />
                      <span>4-Corner</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => castVideoRef.current?.requestPictureInPicture?.()}
                      className="px-2 py-0.5 bg-[#2C93E3] hover:bg-[#1D7EC9] rounded text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                      title="Float in Picture-in-Picture"
                    >
                      <PictureInPicture2 className="w-3 h-3" />
                      <span>PiP</span>
                    </button>
                  </div>
                </div>

                {/* Video + Interactive 4-Corner Crop Quad */}
                <div
                  ref={viewfinderRef}
                  className="relative bg-black rounded-lg overflow-hidden flex items-center justify-center max-h-[340px] select-none touch-none"
                >
                  <video
                    ref={castVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`max-h-[340px] w-full object-contain ${
                      scanFilter === 'bw-receipt'
                        ? 'grayscale contrast-200 brightness-110'
                        : scanFilter === 'crisp-doc'
                        ? 'contrast-150 brightness-110'
                        : ''
                    }`}
                  />

                  {cropEnabled && (
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      <polygon
                        points={corners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ')}
                        fill="rgba(44, 147, 227, 0.16)"
                        stroke="#2C93E3"
                        strokeWidth="0.7"
                      />
                    </svg>
                  )}

                  {cropEnabled &&
                    corners.map((c, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setDraggingIdx(idx);
                        }}
                        style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#F48120] border-2 border-white shadow cursor-grab active:cursor-grabbing"
                        title="Drag corner to deskew document"
                      />
                    ))}
                </div>

                {/* Scan Enhancement Filter Pills */}
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'crisp-doc', label: 'Crisp Doc' },
                      { id: 'bw-receipt', label: 'B&W Receipt' },
                      { id: 'color', label: 'Color' }
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setScanFilter(f.id)}
                      className={`flex-1 py-1 rounded text-[10px] font-semibold cursor-pointer ${
                        scanFilter === f.id
                          ? 'bg-[#2C93E3] text-white'
                          : 'bg-white/10 text-gray-300 hover:bg-white/20'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {/* Snap Page Button */}
                <button
                  type="button"
                  onClick={handleSnapDocumentPage}
                  className="w-full py-2 bg-[#F48120] hover:bg-[#DC6E12] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Snap &amp; Enhance Page ({scannedPages.length} snapped)</span>
                </button>
              </div>
            )}

            {/* SCANNED PAGES TRAY & MULTI-PAGE PDF EXPORT */}
            {scannedPages.length > 0 && (
              <div className="bg-[#F3F4F6] border border-[#2C93E3]/40 rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-gray-800">
                    Scanned Pages ({scannedPages.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setScannedPages([])}
                    className="text-[11px] text-gray-500 hover:text-red-600 flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                </div>

                <div className="flex gap-2 overflow-x-auto pb-1">
                  {scannedPages.map((pg, i) => (
                    <div
                      key={pg.id}
                      className="relative shrink-0 w-16 h-20 rounded border border-gray-300 bg-white overflow-hidden group"
                    >
                      <img
                        src={pg.dataUrl}
                        alt={`Page ${i + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-0.5 left-1 px-1 rounded bg-black/70 text-[9px] text-white font-mono">
                        P{i + 1}
                      </span>
                      <a
                        href={pg.dataUrl}
                        download={`scan-page-${i + 1}.png`}
                        className="absolute top-0.5 right-0.5 p-0.5 rounded bg-[#2C93E3] text-white opacity-0 group-hover:opacity-100 transition-opacity"
                        title="Save PNG"
                      >
                        <Download className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={isBuildingPdf}
                  onClick={handleDownloadScannedPdf}
                  className="w-full py-2 px-3 bg-[#2C93E3] hover:bg-[#1D7EC9] disabled:opacity-60 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>
                    {isBuildingPdf
                      ? 'Building PDF...'
                      : `Download ${scannedPages.length}-Page PDF`}
                  </span>
                </button>

                <button
                    type="button"
                    disabled={isBuildingPdf}
                    onClick={async () => {
                      setIsBuildingPdf(true);
                      try {
                        await openScannedPdfInStudio(scannedPages, HUB_ORIGIN);
                      } finally {
                        setIsBuildingPdf(false);
                      }
                    }}
                    className="py-2 px-2.5 bg-[#F48120] hover:bg-[#DC6E12] disabled:opacity-60 text-white text-[11px] font-semibold rounded-lg flex items-center justify-center gap-1 cursor-pointer"
                    title="Open scanned document in DevUtils PDF Studio to sign, annotate, or compress"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Edit in PDF Studio</span>
                  </button>
              </div>
            )}

            {/* Pairing QR Code */}
            {pairingQrUrl && syncStatus !== 'connected' && (
              <div className="bg-[#F3F4F6] border border-gray-200 rounded-xl p-3 flex items-center gap-3.5">
                <img
                  src={pairingQrUrl}
                  alt="AirSync Pairing QR"
                  className="w-28 h-28 rounded-lg bg-white p-1.5 border border-gray-200 shrink-0"
                />
                <div className="space-y-1.5 text-xs">
                  <p className="font-semibold text-gray-900">1. Scan with Phone Camera</p>
                  <p className="text-[11px] text-gray-600 leading-relaxed">
                    Opens the E2E encrypted mobile bridge to scan documents or beam files directly to your PC.
                  </p>
                  {pairingUri && (
                    <button
                      type="button"
                      onClick={() => navigator.clipboard.writeText(pairingUri)}
                      className="text-[11px] text-[#2C93E3] hover:underline font-medium cursor-pointer"
                    >
                      Copy Pairing Link
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* PC -> Phone File & Note Sender */}
            {syncStatus === 'connected' && (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleSendFiles(e.dataTransfer.files);
                }}
                className="bg-[#F3F4F6] border border-dashed border-[#2C93E3] rounded-xl p-3 space-y-2.5"
              >
                <span className="text-[11px] font-semibold text-gray-800 block">
                  Send from PC → Phone
                </span>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  onChange={(e) => handleSendFiles(e.target.files)}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={sendingPct !== null}
                  className="w-full py-2 px-3 bg-[#F48120] hover:bg-[#DC6E12] disabled:opacity-60 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {sendingPct !== null
                      ? `Sending ${sendingName} (${sendingPct}%)...`
                      : 'Choose or Drop Files to Send to Phone'}
                  </span>
                </button>

                {sendingPct !== null && (
                  <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${sendingPct}%` }}
                      className="h-full bg-[#F48120] transition-all"
                    />
                  </div>
                )}

                <form onSubmit={handleSendText} className="flex gap-1.5">
                  <input
                    type="text"
                    value={pcMessage}
                    onChange={(e) => setPcMessage(e.target.value)}
                    placeholder="Send link or note to phone..."
                    className="flex-1 bg-white border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs text-gray-800 focus:border-[#2C93E3] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1.5 bg-[#2C93E3] hover:bg-[#1D7EC9] text-white rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    title="Send text to phone"
                  >
                    <Send className="w-3 h-3" />
                  </button>
                </form>

                {sendFeedback && (
                  <p
                    className={`text-[11px] font-medium ${
                      sendFeedback.type === 'ok' ? 'text-[#2C93E3]' : 'text-red-600'
                    }`}
                  >
                    {sendFeedback.text}
                  </p>
                )}
              </div>
            )}

            {/* Active Phone -> PC File Progress */}
            {progressPct !== null && (
              <div className="bg-[#2C93E3]/10 border border-[#2C93E3]/30 rounded-lg p-2.5 space-y-1">
                <div className="flex justify-between text-[11px] font-medium text-gray-800">
                  <span className="truncate max-w-[220px]">Receiving: {progressName}</span>
                  <span className="font-mono text-[#2C93E3]">{progressPct}%</span>
                </div>
                <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden">
                  <div
                    style={{ width: `${progressPct}%` }}
                    className="h-full bg-[#2C93E3] transition-all"
                  />
                </div>
              </div>
            )}

            {/* Received from Phone Items List */}
            {items.length > 0 && (
              <div
                className={`space-y-2 ${isSidePanel ? 'max-h-[420px]' : 'max-h-44'} overflow-y-auto`}
              >
                <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 block">
                  Received from Phone ({items.length})
                </span>
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 bg-[#F3F4F6] border border-gray-200 rounded-lg flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-gray-900 truncate">
                        {item.kind === 'text' ? item.text : item.name}
                      </div>
                      <div className="text-[10px] font-mono text-gray-500">
                        {formatBytes(item.size)} • {item.timestamp}
                      </div>
                    </div>

                    {item.kind === 'file' && item.blobUrl ? (
                      <a
                        href={item.blobUrl}
                        download={item.name}
                        className="px-2.5 py-1 bg-[#F48120] hover:bg-[#DC6E12] text-white text-[11px] font-semibold rounded-md shrink-0"
                      >
                        Save
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => item.text && navigator.clipboard.writeText(item.text)}
                        className="px-2.5 py-1 bg-[#2C93E3] text-white text-[11px] font-semibold rounded-md shrink-0 cursor-pointer"
                      >
                        Copy
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer Growth Funnel to Full DevUtils Hub */}
      <footer className="bg-[#F3F4F6] border-t border-gray-200 px-4 py-2.5 flex items-center justify-between text-[11px] text-gray-600">
        <span className="flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 text-[#2C93E3]" /> E2E Encrypted
        </span>
        <a
          href={`${HUB_ORIGIN}/tools/pdf-studio`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#2C93E3] hover:underline font-medium"
        >
          PDF, Invoice &amp; Diff Tools →
        </a>
      </footer>
    </div>
  );
}
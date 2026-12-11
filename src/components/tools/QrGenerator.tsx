import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import {
  QrCode,
  ArrowLeftRight,
  Wifi,
  UserSquare2,
  Coins,
  Link2,
  Download,
  Copy,
  Check,
  RefreshCw,
  Upload,
  Send,
  ShieldCheck,
  Loader2,
  Smartphone,
  Laptop,
  ScanLine,
  FileText,
  Image as ImageIcon,
  StopCircle,
  PictureInPicture2,
  Camera,
  SwitchCamera,
  Crop,
  Trash2,
  Sparkles,
  ScanText
} from 'lucide-react';
import {
  parseAirSyncPayload,
  generateSyncCredentials,
  PcAirSyncReceiver,
  MobileAirSyncSender,
  formatFileSize,
  type ReceivedMediaItem,
  type IncomingProgress,
  type P2PConnectionState,
  type SyncTransportMode
} from '@/utils/webrtcSync';
import {
  processDocumentCanvas,
  warpPerspectiveQuad,
  buildMultiPagePdf,
  openScannedPdfInStudio,
  type ScanFilterMode,
  type CornerPoint,
  type ScannedPage
} from '@/utils/docScanner';
import { extractTextFromVideoFrame } from '@/utils/liveOcr';

type QrPreset = 'url' | 'vcard' | 'wifi' | 'crypto';

const DEFAULT_CORNERS: [CornerPoint, CornerPoint, CornerPoint, CornerPoint] = [
  { x: 0.08, y: 0.08 },
  { x: 0.92, y: 0.08 },
  { x: 0.92, y: 0.92 },
  { x: 0.08, y: 0.92 }
];

export default function QrGenerator() {
  const [activeTab, setActiveTab] = useState<'airsync' | 'qr-studio'>('airsync');

  // Detect if opened via mobile pairing link (#sync=<sessionId>.<keyB64>)
  const [pairedTarget, setPairedTarget] = useState<{ sessionId: string; keyB64: string } | null>(
    null
  );

  // PC Host AirSync State
  const [pcPairingUrl, setPcPairingUrl] = useState<string>('');
  const [pcQrDataUrl, setPcQrDataUrl] = useState<string>('');
  const [pcStatus, setPcStatus] = useState<P2PConnectionState>('initializing');
  const [pcDetail, setPcDetail] = useState<string>('');
  const [pcTransportMode, setPcTransportMode] = useState<SyncTransportMode>('relay');
  const [pcProgress, setPcProgress] = useState<IncomingProgress | null>(null);
  const [pcItems, setPcItems] = useState<ReceivedMediaItem[]>([]);
  const [pcRemoteStream, setPcRemoteStream] = useState<MediaStream | null>(null);
  const [copiedPairing, setCopiedPairing] = useState<boolean>(false);

  // PC Document Scanner State
  const [scanFilter, setScanFilter] = useState<ScanFilterMode>('crisp-doc');
  const [cropEnabled, setCropEnabled] = useState<boolean>(false);
  const [corners, setCorners] =
    useState<[CornerPoint, CornerPoint, CornerPoint, CornerPoint]>(DEFAULT_CORNERS);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [scannedPages, setScannedPages] = useState<ScannedPage[]>([]);
  const [isBuildingPdf, setIsBuildingPdf] = useState<boolean>(false);

  // PC Live OCR to Clipboard State
  const [isRunningOcr, setIsRunningOcr] = useState<boolean>(false);
  const [ocrText, setOcrText] = useState<string>('');
  const [ocrCopiedToast, setOcrCopiedToast] = useState<boolean>(false);
  const [ocrError, setOcrError] = useState<string>('');

  // Mobile Sender & Receiver State
  const [mobileStatus, setMobileStatus] = useState<P2PConnectionState>('initializing');
  const [mobileError, setMobileError] = useState<string>('');
  const [mobileTransportMode, setMobileTransportMode] = useState<SyncTransportMode>('relay');
  const [mobileText, setMobileText] = useState<string>('');
  const [mobileSendingPct, setMobileSendingPct] = useState<number | null>(null);
  const [mobileSendingName, setMobileSendingName] = useState<string>('');
  const [mobileSendToast, setMobileSendToast] = useState<string>('');
  const [mobileIncomingProgress, setMobileIncomingProgress] = useState<IncomingProgress | null>(null);
  const [mobileReceivedItems, setMobileReceivedItems] = useState<ReceivedMediaItem[]>([]);
  const [isMobileCasting, setIsMobileCasting] = useState<boolean>(false);
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [manualPairingInput, setManualPairingInput] = useState<string>('');

  const pcReceiverRef = useRef<PcAirSyncReceiver | null>(null);
  const mobileSenderRef = useRef<MobileAirSyncSender | null>(null);
  const mobileFileInputRef = useRef<HTMLInputElement>(null);
  const pcVideoRef = useRef<HTMLVideoElement>(null);
  const pcViewfinderRef = useRef<HTMLDivElement>(null);

  // Custom QR Studio State
  const [qrPreset, setQrPreset] = useState<QrPreset>('url');
  const [urlValue, setUrlValue] = useState<string>('https://devutils-hub.pages.dev');
  const [vcard, setVcard] = useState({
    firstName: 'Alex',
    lastName: 'Morgan',
    org: 'Acme Labs',
    title: 'Lead Systems Engineer',
    phone: '+1 415 555 0194',
    email: 'alex@acmelabs.io',
    website: 'https://acmelabs.io'
  });
  const [wifi, setWifi] = useState({
    ssid: 'Office-Guest-5G',
    password: 'SuperSecretPassword!',
    encryption: 'WPA' as 'WPA' | 'WEP' | 'nopass',
    hidden: false
  });
  const [cryptoPay, setCryptoPay] = useState({
    chain: 'ethereum' as 'ethereum' | 'bitcoin' | 'solana',
    address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    amount: ''
  });
  const [qrDarkColor, setQrDarkColor] = useState<string>('#1F2937');
  const [qrBgColor, setQrBgColor] = useState<string>('#FFFFFF');
  const [qrEcLevel, setQrEcLevel] = useState<'L' | 'M' | 'Q' | 'H'>('M');
  const [studioPngUrl, setStudioPngUrl] = useState<string>('');
  const [studioSvgString, setStudioSvgString] = useState<string>('');
  const [copiedSvg, setCopiedSvg] = useState<boolean>(false);

  // Attach incoming live camera/screen stream to <video>
  useEffect(() => {
    if (pcVideoRef.current) {
      pcVideoRef.current.srcObject = pcRemoteStream;
    }
  }, [pcRemoteStream]);

  // Drag handler for 4-corner perspective crop handles
  useEffect(() => {
    if (draggingIdx === null) return;

    const handleMove = (e: PointerEvent) => {
      const box = pcViewfinderRef.current?.getBoundingClientRect();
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

  // Check URL hash on load & hashchange for mobile pairing mode
  useEffect(() => {
    const checkHash = () => {
      const parsed = parseAirSyncPayload(window.location.hash);
      if (parsed) {
        setPairedTarget(parsed);
        setActiveTab('airsync');
      }
    };
    checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, []);

  // Initialize PC Host Session when in AirSync tab & not paired as mobile sender
  const startPcSession = async () => {
    pcReceiverRef.current?.cleanup();
    setPcDetail('');
    setPcRemoteStream(null);
    setOcrError('');
    const { sessionId, keyB64, cryptoKey } = await generateSyncCredentials();
    const origin = window.location.origin;
    const pairingUri = `${origin}/tools/qr-vcard-generator#sync=${sessionId}.${keyB64}`;
    setPcPairingUrl(pairingUri);

    const qrImg = await QRCode.toDataURL(pairingUri, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'L',
      color: { dark: '#1F2937', light: '#FFFFFF' }
    });
    setPcQrDataUrl(qrImg);

    const receiver = new PcAirSyncReceiver({
      onStateChange: (state, detail, mode) => {
        setPcStatus(state);
        if (detail) setPcDetail(detail);
        if (mode) setPcTransportMode(mode);
      },
      onProgress: (progress) => setPcProgress(progress),
      onItemReceived: (item) => setPcItems((prev) => [item, ...prev]),
      onRemoteStream: (stream) => setPcRemoteStream(stream)
    });

    pcReceiverRef.current = receiver;
    await receiver.start(sessionId, cryptoKey);
  };

  useEffect(() => {
    if (activeTab !== 'airsync' || pairedTarget) return;
    startPcSession();
    return () => {
      pcReceiverRef.current?.cleanup();
      pcReceiverRef.current = null;
    };
  }, [activeTab, pairedTarget]);

  // Connect Mobile Sender & Bidirectional Receiver when pairedTarget is present
  useEffect(() => {
    if (!pairedTarget) return;

    setMobileError('');
    setIsMobileCasting(false);
    const sender = new MobileAirSyncSender({
      onStateChange: (state, detail, mode) => {
        setMobileStatus(state);
        if (detail) setMobileError(detail);
        if (mode) setMobileTransportMode(mode);
      },
      onIncomingProgress: (progress) => setMobileIncomingProgress(progress),
      onItemReceived: (item) => setMobileReceivedItems((prev) => [item, ...prev]),
      onScreenCastChange: (casting) => setIsMobileCasting(casting)
    });

    mobileSenderRef.current = sender;
    sender.connect(pairedTarget.sessionId, pairedTarget.keyB64);

    return () => {
      sender.cleanup();
      mobileSenderRef.current = null;
    };
  }, [pairedTarget]);

  // Mobile: Toggle Wireless Document Camera Stream
  const toggleMobileDocCam = async (targetFacing: 'environment' | 'user' = cameraFacing) => {
    if (!mobileSenderRef.current) return;
    setMobileError('');
    try {
      if (isMobileCasting) {
        mobileSenderRef.current.stopScreenCast();
      } else {
        await mobileSenderRef.current.startScreenCast(targetFacing);
      }
    } catch (err: unknown) {
      setMobileError(err instanceof Error ? err.message : 'Unable to start document camera');
    }
  };

  // Mobile: Flip Front / Rear Camera on the fly
  const handleFlipCamera = async () => {
    const nextFacing = cameraFacing === 'environment' ? 'user' : 'environment';
    setCameraFacing(nextFacing);
    if (isMobileCasting && mobileSenderRef.current) {
      setMobileError('');
      try {
        await mobileSenderRef.current.startScreenCast(nextFacing);
      } catch (err: unknown) {
        setMobileError(err instanceof Error ? err.message : 'Unable to switch camera');
      }
    }
  };

  // PC: Snap & Enhance Document Page from Live Camera Feed
  const handleSnapDocumentPage = () => {
    const video = pcVideoRef.current;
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

  // PC: Extract Text via OCR & Copy Straight to Clipboard
  const handleGrabOcrText = async () => {
    if (!pcVideoRef.current) return;
    setIsRunningOcr(true);
    setOcrError('');
    try {
      const result = await extractTextFromVideoFrame(
        pcVideoRef.current,
        cropEnabled ? corners : undefined
      );
      setOcrText(result.text);
      await navigator.clipboard.writeText(result.text);
      setOcrCopiedToast(true);
      setTimeout(() => setOcrCopiedToast(false), 2500);
    } catch (err: unknown) {
      setOcrError(err instanceof Error ? err.message : 'OCR failed');
    } finally {
      setIsRunningOcr(false);
    }
  };

  // PC: Export all snapped pages into a single multi-page PDF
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

  // Mobile: Send Text/Link to PC
  const handleMobileSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = mobileText.trim();
    if (!trimmed || !mobileSenderRef.current) return;

    try {
      await mobileSenderRef.current.sendText(trimmed);
      setMobileText('');
      setMobileSendToast('Sent text to PC');
      setTimeout(() => setMobileSendToast(''), 2500);
    } catch (err: unknown) {
      setMobileError(err instanceof Error ? err.message : 'Failed to send text');
    }
  };

  // Mobile: Send Files/Photos/Videos to PC
  const handleMobileFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !mobileSenderRef.current) return;
    setMobileError('');

    for (const file of Array.from(files)) {
      setMobileSendingName(file.name);
      setMobileSendingPct(0);
      try {
        await mobileSenderRef.current.sendFile(file, (pct) => setMobileSendingPct(pct));
        setMobileSendToast(`Sent "${file.name}"`);
        setTimeout(() => setMobileSendToast(''), 3000);
      } catch (err: unknown) {
        setMobileError(err instanceof Error ? err.message : 'File transfer failed');
        break;
      }
    }

    setMobileSendingPct(null);
    setMobileSendingName('');
    if (mobileFileInputRef.current) mobileFileInputRef.current.value = '';
  };

  // Manual pairing code entry
  const handleManualPair = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseAirSyncPayload(manualPairingInput);
    if (!parsed) {
      setMobileError('Invalid AirSync pairing link or code.');
      return;
    }
    window.location.hash = `sync=${parsed.sessionId}.${parsed.keyB64}`;
    setPairedTarget(parsed);
  };

  // Build formatted string for Custom QR Studio
  const computedStudioPayload = (() => {
    if (qrPreset === 'url') {
      return urlValue.trim() || 'https://devutils-hub.pages.dev';
    }
    if (qrPreset === 'vcard') {
      return [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `N:${vcard.lastName};${vcard.firstName};;;`,
        `FN:${vcard.firstName} ${vcard.lastName}`.trim(),
        vcard.org ? `ORG:${vcard.org}` : '',
        vcard.title ? `TITLE:${vcard.title}` : '',
        vcard.phone ? `TEL;TYPE=CELL:${vcard.phone}` : '',
        vcard.email ? `EMAIL:${vcard.email}` : '',
        vcard.website ? `URL:${vcard.website}` : '',
        'END:VCARD'
      ]
        .filter(Boolean)
        .join('\n');
    }
    if (qrPreset === 'wifi') {
      const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');
      return `WIFI:T:${wifi.encryption};S:${esc(wifi.ssid)};P:${
        wifi.encryption === 'nopass' ? '' : esc(wifi.password)
      };H:${wifi.hidden ? 'true' : 'false'};;`;
    }
    const amt = cryptoPay.amount.trim();
    if (cryptoPay.chain === 'ethereum') {
      return amt ? `ethereum:${cryptoPay.address}?value=${amt}` : `ethereum:${cryptoPay.address}`;
    }
    if (cryptoPay.chain === 'bitcoin') {
      return amt ? `bitcoin:${cryptoPay.address}?amount=${amt}` : `bitcoin:${cryptoPay.address}`;
    }
    return amt ? `solana:${cryptoPay.address}?amount=${amt}` : `solana:${cryptoPay.address}`;
  })();

  // Render Studio QR PNG + SVG
  useEffect(() => {
    if (activeTab !== 'qr-studio') return;
    const opts = {
      width: 512,
      margin: 2,
      errorCorrectionLevel: qrEcLevel,
      color: { dark: qrDarkColor, light: qrBgColor }
    };

    QRCode.toDataURL(computedStudioPayload, opts)
      .then(setStudioPngUrl)
      .catch(() => setStudioPngUrl(''));

    QRCode.toString(computedStudioPayload, { ...opts, type: 'svg' })
      .then(setStudioSvgString)
      .catch(() => setStudioSvgString(''));
  }, [activeTab, computedStudioPayload, qrDarkColor, qrBgColor, qrEcLevel]);

  const downloadSvg = () => {
    if (!studioSvgString) return;
    const blob = new Blob([studioSvgString], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `devutils-qr-${qrPreset}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Top Mode Switcher */}
      <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('airsync')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'airsync'
                ? 'bg-[#2C93E3] text-white shadow-xs'
                : 'bg-zinc-900 text-zinc-300 border border-zinc-800 hover:border-[#2C93E3]/50'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>AirSync Doc Cam &amp; Drop</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('qr-studio')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'qr-studio'
                ? 'bg-[#2C93E3] text-white shadow-xs'
                : 'bg-zinc-900 text-zinc-300 border border-zinc-800 hover:border-[#2C93E3]/50'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Vector SVG &amp; vCard QR Studio</span>
          </button>
        </div>

        <span className="text-[11px] text-zinc-400 flex items-center gap-1.5 px-2">
          <ShieldCheck className="w-3.5 h-3.5 text-[#2C93E3]" />
          <span>AES-256-GCM End-to-End Encrypted • Zero Server Storage</span>
        </span>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: AIRSYNC (MOBILE PAIRED VIEW OR PC HOST VIEW)                   */}
      {/* ===================================================================== */}
      {activeTab === 'airsync' && pairedTarget && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-5">
          {/* Mobile Connection Status Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-950 border border-zinc-800 rounded-xl p-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#2C93E3]/15 border border-[#2C93E3]/30 flex items-center justify-center text-[#2C93E3]">
                <Smartphone className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-zinc-100 flex items-center gap-2">
                  <span>Mobile AirSync Bridge</span>
                  {mobileStatus === 'connected' ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#2C93E3] text-white">
                      {mobileTransportMode === 'p2p' ? 'P2P Connected (LAN)' : 'E2E Relay Connected'}
                    </span>
                  ) : mobileStatus === 'error' ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-600 text-white">
                      Disconnected
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#F48120] text-white flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" /> Pairing...
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-400">
                  Session <span className="font-mono">{pairedTarget.sessionId.slice(0, 10)}…</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                mobileSenderRef.current?.cleanup();
                window.history.replaceState(null, '', window.location.pathname);
                setPairedTarget(null);
              }}
              className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 rounded-lg text-xs font-medium text-zinc-300 cursor-pointer"
            >
              Switch to PC Host Mode
            </button>
          </div>

          {mobileError && (
            <div className="p-3 bg-red-950/50 border border-red-800 rounded-lg text-xs text-red-400">
              {mobileError}
            </div>
          )}

          {mobileSendToast && (
            <div className="p-2.5 bg-emerald-950/50 border border-emerald-700 rounded-lg text-xs text-emerald-400 font-medium">
              ✓ {mobileSendToast}
            </div>
          )}

          {/* Wireless Document Scanner & Camera Feed Card */}
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-[#F48120]" />
                <span>Wireless Document Scanner &amp; OCR Cam</span>
              </h2>
              <p className="text-[11px] text-zinc-400">
                Stream your {cameraFacing === 'environment' ? 'rear' : 'front'} camera to PC to scan pages or grab OCR text to clipboard.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={mobileTransportMode !== 'p2p'}
                onClick={handleFlipCamera}
                className="px-2.5 py-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 rounded-lg text-xs font-medium text-zinc-200 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                title="Switch between Rear and Front Camera"
              >
                <SwitchCamera className="w-3.5 h-3.5 text-[#2C93E3]" />
                <span>{cameraFacing === 'environment' ? 'Rear' : 'Front'}</span>
              </button>

              <button
                type="button"
                disabled={mobileTransportMode !== 'p2p'}
                onClick={() => toggleMobileDocCam()}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                  isMobileCasting
                    ? 'bg-red-600 hover:bg-red-500 text-white'
                    : 'bg-[#F48120] hover:bg-[#DC6E12] text-white'
                }`}
              >
                {isMobileCasting ? (
                  <>
                    <StopCircle className="w-3.5 h-3.5" />
                    <span>Stop Cam</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-3.5 h-3.5" />
                    <span>Start Doc Cam</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Phone -> PC File & Photo Dropzone */}
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Send Photos, Videos &amp; Files to PC
            </h2>

            <input
              ref={mobileFileInputRef}
              type="file"
              multiple
              onChange={(e) => handleMobileFileUpload(e.target.files)}
              className="hidden"
            />

            <button
              type="button"
              disabled={mobileStatus !== 'connected' || mobileSendingPct !== null}
              onClick={() => mobileFileInputRef.current?.click()}
              className="w-full py-4 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
            >
              <Upload className="w-4 h-4" />
              <span>
                {mobileSendingPct !== null
                  ? `Sending ${mobileSendingName} (${mobileSendingPct}%)...`
                  : 'Select Photos, Videos, or Files'}
              </span>
            </button>

            {mobileSendingPct !== null && (
              <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                <div
                  style={{ width: `${mobileSendingPct}%` }}
                  className="h-full bg-[#F48120] transition-all"
                />
              </div>
            )}

            {/* Send Link or Clipboard Note to PC */}
            <form onSubmit={handleMobileSendText} className="flex gap-2 pt-1">
              <input
                type="text"
                value={mobileText}
                onChange={(e) => setMobileText(e.target.value)}
                disabled={mobileStatus !== 'connected'}
                placeholder="Paste URL or note to send to PC..."
                className="flex-1 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 focus:border-[#2C93E3] focus:outline-none"
              />
              <button
                type="submit"
                disabled={mobileStatus !== 'connected' || !mobileText.trim()}
                className="px-4 py-2 bg-[#2C93E3] hover:bg-[#1D7EC9] disabled:opacity-50 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </form>
          </div>

          {/* Incoming Progress from PC Extension -> Phone */}
          {mobileIncomingProgress && (
            <div className="bg-emerald-950/40 border border-emerald-700 rounded-xl p-3.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-zinc-100">
                <span className="truncate max-w-[240px]">
                  Receiving from PC: {mobileIncomingProgress.name}
                </span>
                <span className="font-mono text-[#2C93E3]">
                  {Math.min(
                    100,
                    Math.round(
                      (mobileIncomingProgress.receivedBytes /
                        Math.max(1, mobileIncomingProgress.totalBytes)) *
                        100
                    )
                  )}
                  % ({mobileIncomingProgress.speedMBps.toFixed(1)} MB/s)
                </span>
              </div>
              <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                <div
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (mobileIncomingProgress.receivedBytes /
                          Math.max(1, mobileIncomingProgress.totalBytes)) *
                          100
                      )
                    )}%`
                  }}
                  className="h-full bg-[#2C93E3] transition-all"
                />
              </div>
            </div>
          )}

          {/* Received Items Sent from PC Extension -> Phone */}
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Received from PC ({mobileReceivedItems.length})
              </h2>
              {mobileReceivedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMobileReceivedItems([])}
                  className="text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            {mobileReceivedItems.length === 0 ? (
              <p className="text-xs text-zinc-400 py-4 text-center">
                Files, photos, or links sent from your PC browser extension will appear here for instant download.
              </p>
            ) : (
              <div className="space-y-2.5">
                {mobileReceivedItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 bg-zinc-900 border border-zinc-800 rounded-lg flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-xs font-semibold text-zinc-100 truncate">
                        {item.kind === 'text' ? item.text : item.name}
                      </div>
                      <div className="text-[11px] font-mono text-zinc-400">
                        {formatFileSize(item.size)} • {item.timestamp}
                        {item.speedMbps ? ` • ${item.speedMbps}` : ''}
                      </div>
                    </div>

                    {item.kind === 'file' && item.blobUrl ? (
                      <a
                        href={item.blobUrl}
                        download={item.name}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg flex items-center gap-1 shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Save</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => item.text && navigator.clipboard.writeText(item.text)}
                        className="px-3 py-1.5 bg-[#2C93E3] text-white text-xs font-semibold rounded-lg shrink-0 cursor-pointer"
                      >
                        Copy
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PC HOST VIEW (QR Code + Live Document Scanner + Live OCR + Incoming Media Feed) */}
      {activeTab === 'airsync' && !pairedTarget && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Pairing QR Code */}
          <div className="lg:col-span-5 bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                  <Laptop className="w-4 h-4 text-[#F48120]" />
                  <span>PC Host Session</span>
                </span>

                <button
                  type="button"
                  onClick={startPcSession}
                  className="px-2.5 py-1 bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 rounded-lg text-[11px] font-medium text-zinc-300 flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>New Session</span>
                </button>
              </div>

              {/* Status Pill */}
              <div className="p-2.5 bg-zinc-950 border border-zinc-800 rounded-lg flex items-center justify-between text-xs">
                {pcStatus === 'connected' ? (
                  <span className="text-[#2C93E3] font-semibold flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#2C93E3] animate-pulse" />
                    {pcTransportMode === 'p2p' ? 'P2P Connected (LAN)' : 'E2E Relay Connected'}
                  </span>
                ) : pcStatus === 'error' ? (
                  <span className="text-red-400">{pcDetail || 'Signaling error'}</span>
                ) : (
                  <span className="text-zinc-300 flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F48120]" />
                    <span>Waiting for phone scan…</span>
                  </span>
                )}
              </div>

              {/* QR Display */}
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 flex flex-col items-center justify-center">
                {pcQrDataUrl ? (
                  <img
                    src={pcQrDataUrl}
                    alt="AirSync Pairing QR Code"
                    className="w-52 h-52 rounded-lg bg-white p-2 border border-gray-200 shadow-xs"
                  />
                ) : (
                  <div className="w-52 h-52 flex items-center justify-center text-xs text-zinc-400">
                    Generating session…
                  </div>
                )}
                <p className="text-[11px] text-zinc-400 text-center mt-3">
                  Scan with your phone’s camera to pair via 256-bit AES-GCM E2E encryption.
                </p>
              </div>

              {pcPairingUrl && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(pcPairingUrl);
                    setCopiedPairing(true);
                    setTimeout(() => setCopiedPairing(false), 1800);
                  }}
                  className="w-full py-2 px-3 bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 rounded-lg text-xs font-medium text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedPairing ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#2C93E3]" />
                      <span>Pairing Link Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Pairing Link</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Manual Pairing Input */}
            <form onSubmit={handleManualPair} className="pt-3 border-t border-zinc-800 space-y-1.5">
              <label className="text-[11px] font-medium text-zinc-400 flex items-center gap-1">
                <ScanLine className="w-3 h-3 text-[#2C93E3]" />
                <span>Or paste a host pairing link to send from this device:</span>
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={manualPairingInput}
                  onChange={(e) => setManualPairingInput(e.target.value)}
                  placeholder="https://...#sync=..."
                  className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-200 focus:border-[#2C93E3] focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-[#2C93E3] hover:bg-[#1D7EC9] text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Pair
                </button>
              </div>
            </form>
          </div>

          {/* Right Column: Live Document Scanner + Live OCR + Multi-Page PDF + Incoming Media Feed */}
          <div className="lg:col-span-7 bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col space-y-4">
            {/* Live Document Scanner & OCR Viewfinder */}
            {pcRemoteStream && (
              <div className="bg-zinc-950 border border-[#2C93E3] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#2C93E3] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#F48120]" />
                    <span>Live Document Scanner &amp; OCR Viewfinder</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCropEnabled((v) => !v)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                        cropEnabled
                          ? 'bg-[#F48120] text-white'
                          : 'bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200'
                      }`}
                      title="Toggle 4-Corner Perspective Deskew"
                    >
                      <Crop className="w-3 h-3" />
                      <span>4-Corner Deskew</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => pcVideoRef.current?.requestPictureInPicture?.()}
                      className="px-2.5 py-1 bg-[#2C93E3] hover:bg-[#1D7EC9] rounded-md text-[11px] font-semibold text-white flex items-center gap-1 cursor-pointer"
                      title="Pop out into floating Picture-in-Picture window"
                    >
                      <PictureInPicture2 className="w-3 h-3" />
                      <span>PiP</span>
                    </button>
                  </div>
                </div>

                <div
                  ref={pcViewfinderRef}
                  className="relative bg-black rounded-lg overflow-hidden flex items-center justify-center max-h-[420px] select-none touch-none"
                >
                  <video
                    ref={pcVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`max-h-[420px] w-full object-contain ${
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
                        strokeWidth="0.6"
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

                {/* Scan Filter Pills */}
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'crisp-doc', label: 'Crisp Doc (Shadow Removal)' },
                      { id: 'bw-receipt', label: 'B&W Receipt' },
                      { id: 'color', label: 'Original Color' }
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setScanFilter(f.id)}
                      className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        scanFilter === f.id
                          ? 'bg-[#2C93E3] text-white'
                          : 'bg-zinc-900 text-zinc-300 border border-zinc-800 hover:border-[#2C93E3]/50'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {/* Snap Page + Grab Text (OCR) Action Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleSnapDocumentPage}
                    className="py-2.5 bg-[#F48120] hover:bg-[#DC6E12] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Snap &amp; Enhance Page ({scannedPages.length})</span>
                  </button>

                  <button
                    type="button"
                    disabled={isRunningOcr}
                    onClick={handleGrabOcrText}
                    className="py-2.5 bg-[#2C93E3] hover:bg-[#1D7EC9] disabled:opacity-60 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    title="Extract text from camera feed and copy straight to PC clipboard"
                  >
                    {isRunningOcr ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ScanText className="w-4 h-4" />
                    )}
                    <span>{isRunningOcr ? 'Reading Text...' : 'Grab Text (OCR to Clipboard)'}</span>
                  </button>
                </div>

                {ocrError && (
                  <p className="text-xs text-red-400 bg-red-950/60 border border-red-800 rounded-lg px-3 py-2">
                    {ocrError}
                  </p>
                )}

                {ocrText && (
                  <div className="bg-zinc-900 border border-[#2C93E3]/50 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#2C93E3]">
                        {ocrCopiedToast ? '✓ Copied to PC Clipboard!' : 'Extracted OCR Text'}
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(ocrText);
                            setOcrCopiedToast(true);
                            setTimeout(() => setOcrCopiedToast(false), 2000);
                          }}
                          className="text-zinc-200 hover:text-white underline cursor-pointer"
                        >
                          Copy Again
                        </button>
                        <button
                          type="button"
                          onClick={() => setOcrText('')}
                          className="text-zinc-400 hover:text-red-400 cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={3}
                      value={ocrText}
                      onChange={(e) => setOcrText(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2 text-xs font-mono text-zinc-100 focus:border-[#2C93E3] focus:outline-none resize-y"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Scanned Pages Tray & Multi-Page PDF Export */}
            {scannedPages.length > 0 && (
              <div className="bg-zinc-950 border border-[#2C93E3]/50 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-100">
                    Scanned Pages ({scannedPages.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setScannedPages([])}
                    className="text-[11px] text-zinc-400 hover:text-red-400 flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear Pages</span>
                  </button>
                </div>

                <div className="flex gap-2.5 overflow-x-auto pb-1">
                  {scannedPages.map((pg, i) => (
                    <div
                      key={pg.id}
                      className="relative shrink-0 w-20 h-24 rounded-lg border border-zinc-700 bg-white overflow-hidden group"
                    >
                      <img
                        src={pg.dataUrl}
                        alt={`Page ${i + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] text-white font-mono">
                        P{i + 1}
                      </span>
                      <a
                        href={pg.dataUrl}
                        download={`scan-page-${i + 1}.png`}
                        className="absolute top-1 right-1 p-1 rounded bg-[#2C93E3] text-white opacity-0 group-hover:opacity-100 transition-opacity"
                        title="Save Individual PNG"
                      >
                        <Download className="w-3 h-3" />
                      </a>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isBuildingPdf}
                    onClick={handleDownloadScannedPdf}
                    className="py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    <span>
                      {isBuildingPdf
                        ? 'Building Multi-Page PDF...'
                        : `Download ${scannedPages.length}-Page PDF`}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isBuildingPdf}
                    onClick={async () => {
                      setIsBuildingPdf(true);
                      try {
                        await openScannedPdfInStudio(scannedPages, window.location.origin);
                      } finally {
                        setIsBuildingPdf(false);
                      }
                    }}
                    className="py-2.5 px-4 bg-[#F48120] hover:bg-[#DC6E12] disabled:opacity-60 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Edit in PDF Studio →</span>
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-zinc-100">
                  Incoming Media &amp; File Drop ({pcItems.length})
                </h2>
                <p className="text-[11px] text-zinc-400">
                  Files stream directly into browser RAM/disk—nothing is saved on any server.
                </p>
              </div>
              {pcItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPcItems([])}
                  className="text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>

            {/* Active Transfer Progress Bar */}
            {pcProgress && (
              <div className="p-3.5 bg-emerald-950/40 border border-emerald-700 rounded-xl space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-zinc-100">
                  <span className="truncate max-w-xs">Receiving: {pcProgress.name}</span>
                  <span className="font-mono text-[#2C93E3]">
                    {Math.min(
                      100,
                      Math.round((pcProgress.receivedBytes / Math.max(1, pcProgress.totalBytes)) * 100)
                    )}
                    % ({pcProgress.speedMBps.toFixed(1)} MB/s)
                  </span>
                </div>
                <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (pcProgress.receivedBytes / Math.max(1, pcProgress.totalBytes)) * 100
                        )
                      )}%`
                    }}
                    className="h-full bg-[#2C93E3] transition-all"
                  />
                </div>
              </div>
            )}

            {/* Received Items */}
            {pcItems.length === 0 ? (
              <div className="flex-1 min-h-[240px] bg-zinc-950 border border-dashed border-zinc-800 rounded-xl p-6 flex flex-col items-center justify-center text-center space-y-2">
                <ArrowLeftRight className="w-7 h-7 text-zinc-500" />
                <p className="text-xs font-semibold text-zinc-200">No transfers received yet</p>
                <p className="text-[11px] text-zinc-400 max-w-sm">
                  Scan the QR code on the left with your phone camera, then start the Document Cam or select photos, videos, documents, or links to drop them here instantly.
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
                {pcItems.map((item) => {
                  const isImage = item.mime.startsWith('image/');
                  return (
                    <div
                      key={item.id}
                      className="p-3.5 bg-zinc-950 border border-zinc-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {isImage && item.blobUrl ? (
                          <img
                            src={item.blobUrl}
                            alt={item.name}
                            className="w-12 h-12 rounded-lg object-cover border border-zinc-800 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-[#2C93E3] shrink-0">
                            {item.kind === 'text' ? (
                              <FileText className="w-4 h-4" />
                            ) : (
                              <ImageIcon className="w-4 h-4" />
                            )}
                          </div>
                        )}

                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-100 truncate">
                            {item.kind === 'text' ? item.text : item.name}
                          </div>
                          <div className="text-[11px] font-mono text-zinc-400">
                            {formatFileSize(item.size)} • {item.timestamp}
                            {item.speedMbps ? ` • ${item.speedMbps}` : ''}
                          </div>
                        </div>
                      </div>

                      {item.kind === 'file' && item.blobUrl ? (
                        <a
                          href={item.blobUrl}
                          download={item.name}
                          className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 shrink-0 self-start sm:self-center"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => item.text && navigator.clipboard.writeText(item.text)}
                          className="px-3.5 py-2 bg-[#2C93E3] hover:bg-[#1D7EC9] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 shrink-0 self-start sm:self-center cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: VECTOR SVG, VCARD 3.0, WI-FI & CRYPTO QR STUDIO                */}
      {/* ===================================================================== */}
      {activeTab === 'qr-studio' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Preset & Payload Form */}
          <div className="lg:col-span-7 bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'url', label: 'URL / Text', icon: Link2 },
                  { id: 'vcard', label: 'vCard 3.0 Contact', icon: UserSquare2 },
                  { id: 'wifi', label: 'Wi-Fi Login', icon: Wifi },
                  { id: 'crypto', label: 'Crypto Address', icon: Coins }
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = qrPreset === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setQrPreset(item.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#2C93E3] text-white'
                        : 'bg-zinc-950 text-zinc-300 border border-zinc-800 hover:border-[#2C93E3]/50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {qrPreset === 'url' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300">Website URL or Plain Text</label>
                <textarea
                  rows={4}
                  value={urlValue}
                  onChange={(e) => setUrlValue(e.target.value)}
                  placeholder="https://example.com"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-xs font-mono text-zinc-100 focus:border-[#2C93E3] focus:outline-none"
                />
              </div>
            )}

            {qrPreset === 'vcard' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400">First Name</label>
                  <input
                    type="text"
                    value={vcard.firstName}
                    onChange={(e) => setVcard({ ...vcard, firstName: e.target.value })}
                    className="w-full mt-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400">Last Name</label>
                  <input
                    type="text"
                    value={vcard.lastName}
                    onChange={(e) => setVcard({ ...vcard, lastName: e.target.value })}
                    className="w-full mt-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400">Company / Org</label>
                  <input
                    type="text"
                    value={vcard.org}
                    onChange={(e) => setVcard({ ...vcard, org: e.target.value })}
                    className="w-full mt-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400">Job Title</label>
                  <input
                    type="text"
                    value={vcard.title}
                    onChange={(e) => setVcard({ ...vcard, title: e.target.value })}
                    className="w-full mt-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400">Mobile Phone</label>
                  <input
                    type="text"
                    value={vcard.phone}
                    onChange={(e) => setVcard({ ...vcard, phone: e.target.value })}
                    className="w-full mt-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400">Email</label>
                  <input
                    type="email"
                    value={vcard.email}
                    onChange={(e) => setVcard({ ...vcard, email: e.target.value })}
                    className="w-full mt-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-[11px] font-medium text-zinc-400">Website</label>
                  <input
                    type="text"
                    value={vcard.website}
                    onChange={(e) => setVcard({ ...vcard, website: e.target.value })}
                    className="w-full mt-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
              </div>
            )}

            {qrPreset === 'wifi' && (
              <div className="space-y-3">
                <div>
                  <label className="text-[11px] font-medium text-zinc-400">Network Name (SSID)</label>
                  <input
                    type="text"
                    value={wifi.ssid}
                    onChange={(e) => setWifi({ ...wifi, ssid: e.target.value })}
                    className="w-full mt-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-medium text-zinc-400">Security</label>
                    <select
                      value={wifi.encryption}
                      onChange={(e) =>
                        setWifi({ ...wifi, encryption: e.target.value as 'WPA' | 'WEP' | 'nopass' })
                      }
                      className="w-full mt-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                    >
                      <option value="WPA">WPA / WPA2 / WPA3</option>
                      <option value="WEP">WEP</option>
                      <option value="nopass">None (Open Network)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-zinc-400">Password</label>
                    <input
                      type="text"
                      disabled={wifi.encryption === 'nopass'}
                      value={wifi.password}
                      onChange={(e) => setWifi({ ...wifi, password: e.target.value })}
                      className="w-full mt-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 disabled:opacity-50"
                    />
                  </div>
                </div>
              </div>
            )}

            {qrPreset === 'crypto' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-medium text-zinc-400">Network URI</label>
                    <select
                      value={cryptoPay.chain}
                      onChange={(e) =>
                        setCryptoPay({
                          ...cryptoPay,
                          chain: e.target.value as 'ethereum' | 'bitcoin' | 'solana'
                        })
                      }
                      className="w-full mt-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                    >
                      <option value="ethereum">Ethereum / EVM (EIP-681)</option>
                      <option value="bitcoin">Bitcoin (BIP-21)</option>
                      <option value="solana">Solana Pay</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-zinc-400">Optional Amount</label>
                    <input
                      type="text"
                      value={cryptoPay.amount}
                      onChange={(e) => setCryptoPay({ ...cryptoPay, amount: e.target.value })}
                      placeholder="e.g. 0.05"
                      className="w-full mt-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-zinc-100"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-zinc-400">Wallet Address</label>
                  <input
                    type="text"
                    value={cryptoPay.address}
                    onChange={(e) => setCryptoPay({ ...cryptoPay, address: e.target.value })}
                    className="w-full mt-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-zinc-100"
                  />
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-zinc-800 grid grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                  Foreground
                </label>
                <input
                  type="color"
                  value={qrDarkColor}
                  onChange={(e) => setQrDarkColor(e.target.value)}
                  className="w-full h-8 rounded cursor-pointer border border-zinc-700"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                  Background
                </label>
                <input
                  type="color"
                  value={qrBgColor}
                  onChange={(e) => setQrBgColor(e.target.value)}
                  className="w-full h-8 rounded cursor-pointer border border-zinc-700"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-zinc-400 block mb-1">
                  Error Correction
                </label>
                <select
                  value={qrEcLevel}
                  onChange={(e) => setQrEcLevel(e.target.value as 'L' | 'M' | 'Q' | 'H')}
                  className="w-full h-8 bg-zinc-950 border border-zinc-800 rounded-lg px-2 text-xs text-zinc-100"
                >
                  <option value="L">L (7%)</option>
                  <option value="M">M (15%)</option>
                  <option value="Q">Q (25%)</option>
                  <option value="H">H (30%)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Right Column: Live Vector Preview & Exports */}
          <div className="lg:col-span-5 bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col items-center justify-between space-y-4">
            <div className="w-full flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200">Print-Ready Vector Output</span>
              <span className="text-[11px] font-mono text-[#2C93E3]">512px PNG + SVG</span>
            </div>

            <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-6 flex items-center justify-center w-full">
              {studioPngUrl ? (
                <img
                  src={studioPngUrl}
                  alt="Generated QR Code"
                  className="w-52 h-52 rounded-lg border border-gray-200 shadow-xs"
                />
              ) : (
                <div className="w-52 h-52 flex items-center justify-center text-xs text-zinc-400">
                  Rendering QR…
                </div>
              )}
            </div>

            <div className="w-full grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={downloadSvg}
                className="py-2 px-3 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>SVG</span>
              </button>

              {studioPngUrl && (
                <a
                  href={studioPngUrl}
                  download={`devutils-qr-${qrPreset}.png`}
                  className="py-2 px-3 bg-[#2C93E3] hover:bg-[#1D7EC9] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>PNG</span>
                </a>
              )}

              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(studioSvgString);
                  setCopiedSvg(true);
                  setTimeout(() => setCopiedSvg(false), 1600);
                }}
                className="py-2 px-3 bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedSvg ? (
                  <Check className="w-3.5 h-3.5 text-[#2C93E3]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedSvg ? 'Copied' : 'Copy SVG'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
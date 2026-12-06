import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  QrCode,
  Smartphone,
  Download,
  Copy,
  Check,
  AlertCircle,
  Send,
  RefreshCw,
  ShieldCheck,
  ExternalLink,
  Image as ImageIcon,
  File as FileIcon,
  CheckCircle2,
  Loader2,
  Trash2,
  ScanLine
} from 'lucide-react';
import { generateQrSvg } from '@/utils/qrEngine';
import {
  generateSyncCredentials,
  PcAirSyncReceiver,
  MobileAirSyncSender,
  formatFileSize,
  type ReceivedMediaItem,
  type IncomingProgress,
  type P2PConnectionState,
  type SyncTransportMode
} from '@/utils/webrtcSync';
import AirSyncScanner from './AirSyncScanner';

interface AirSyncPanelProps {
  initialMobileTarget?: { sessionId: string; keyB64: string } | null;
  onClearMobileTarget?: () => void;
}

export default function AirSyncPanel({
  initialMobileTarget = null,
  onClearMobileTarget
}: AirSyncPanelProps) {
  const [showScanner, setShowScanner] = useState<boolean>(false);

  // Mobile Sender State
  const [mobileTarget, setMobileTarget] = useState<{ sessionId: string; keyB64: string } | null>(
    initialMobileTarget
  );
  const [mobileState, setMobileState] = useState<P2PConnectionState>('connecting');
  const [mobileTransport, setMobileTransport] = useState<SyncTransportMode>('relay');
  const [mobileError, setMobileError] = useState<string | null>(null);
  const [mobileText, setMobileText] = useState<string>('');
  const [mobileTextSent, setMobileTextSent] = useState<boolean>(false);
  const [mobileQueue, setMobileQueue] = useState<
    Array<{ id: string; name: string; size: number; progress: number; status: 'queued' | 'sending' | 'done' | 'error' }>
  >([]);
  const mobileSenderRef = useRef<MobileAirSyncSender | null>(null);

  // PC Receiver State
  const [pcSession, setPcSession] = useState<{ sessionId: string; keyB64: string; cryptoKey: CryptoKey } | null>(null);
  const [pcState, setPcState] = useState<P2PConnectionState>('initializing');
  const [pcTransport, setPcTransport] = useState<SyncTransportMode>('relay');
  const [pcDetail, setPcDetail] = useState<string | undefined>();
  const [incomingProgress, setIncomingProgress] = useState<IncomingProgress | null>(null);
  const [receivedItems, setReceivedItems] = useState<ReceivedMediaItem[]>([]);
  const [autoDownload, setAutoDownload] = useState<boolean>(false);
  const [copiedSyncId, setCopiedSyncId] = useState<string | null>(null);
  const [copiedUri, setCopiedUri] = useState<boolean>(false);

  const pcReceiverRef = useRef<PcAirSyncReceiver | null>(null);
  const autoDownloadRef = useRef<boolean>(autoDownload);
  autoDownloadRef.current = autoDownload;

  useEffect(() => {
    if (initialMobileTarget) {
      setMobileTarget(initialMobileTarget);
      setShowScanner(false);
    }
  }, [initialMobileTarget]);

  // Mobile Phone: Connect to PC once paired
  useEffect(() => {
    if (!mobileTarget) return;

    setMobileError(null);
    const sender = new MobileAirSyncSender({
      onStateChange: (state, detail, mode) => {
        setMobileState(state);
        if (detail) setMobileError(detail);
        if (mode) setMobileTransport(mode);
      }
    });
    mobileSenderRef.current = sender;
    sender.connect(mobileTarget.sessionId, mobileTarget.keyB64);

    return () => {
      sender.cleanup();
      mobileSenderRef.current = null;
    };
  }, [mobileTarget]);

  // PC Host: Create session & listen for incoming media/text
  const startNewPcSession = async () => {
    if (pcReceiverRef.current) {
      pcReceiverRef.current.cleanup();
    }
    const creds = await generateSyncCredentials();
    setPcSession(creds);

    const receiver = new PcAirSyncReceiver({
      onStateChange: (state, detail, mode) => {
        setPcState(state);
        setPcDetail(detail);
        if (mode) setPcTransport(mode);
      },
      onProgress: (prog) => setIncomingProgress(prog),
      onItemReceived: (item) => {
        setReceivedItems((prev) => [item, ...prev]);

        if (autoDownloadRef.current && item.kind === 'file' && item.blobUrl) {
          const link = document.createElement('a');
          link.href = item.blobUrl;
          link.download = item.name;
          link.click();
        }
      }
    });

    pcReceiverRef.current = receiver;
    await receiver.start(creds.sessionId, creds.cryptoKey);
  };

  useEffect(() => {
    if (mobileTarget || showScanner) return;
    startNewPcSession();

    return () => {
      if (pcReceiverRef.current) {
        pcReceiverRef.current.cleanup();
        pcReceiverRef.current = null;
        setPcSession(null);
      }
    };
  }, [mobileTarget, showScanner]);

  useEffect(() => {
    return () => {
      receivedItems.forEach((item) => {
        if (item.blobUrl) URL.revokeObjectURL(item.blobUrl);
      });
    };
  }, []);

  const airSyncUrl = useMemo(() => {
    if (!pcSession || typeof window === 'undefined') return 'https://devutils.hub';
    return `${window.location.origin}${window.location.pathname}#sync=${pcSession.sessionId}.${pcSession.keyB64}`;
  }, [pcSession]);

  const pairingQrDataUri = useMemo(() => {
    const { svg } = generateQrSvg({
      payload: airSyncUrl,
      fgColor: '#09090b',
      bgColor: '#ffffff',
      margin: 4,
      errorCorrectionLevel: 'L',
      moduleStyle: 'square'
    });
    return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : '';
  }, [airSyncUrl]);

  // Mobile Handlers
  const handleMobileFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !mobileSenderRef.current) return;

    const batch = Array.from(fileList).map((file) => ({
      id: Math.random().toString(36).slice(2, 9),
      file,
      name: file.name,
      size: file.size,
      progress: 0,
      status: 'queued' as const
    }));

    setMobileQueue((prev) => [...batch.map(({ file: _f, ...rest }) => rest), ...prev]);

    for (const entry of batch) {
      setMobileQueue((prev) =>
        prev.map((q) => (q.id === entry.id ? { ...q, status: 'sending' } : q))
      );
      try {
        await mobileSenderRef.current.sendFile(entry.file, (pct) => {
          setMobileQueue((prev) =>
            prev.map((q) => (q.id === entry.id ? { ...q, progress: pct } : q))
          );
        });
        setMobileQueue((prev) =>
          prev.map((q) => (q.id === entry.id ? { ...q, progress: 100, status: 'done' } : q))
        );
      } catch (err: unknown) {
        setMobileError(err instanceof Error ? err.message : 'File transfer failed');
        setMobileQueue((prev) =>
          prev.map((q) => (q.id === entry.id ? { ...q, status: 'error' } : q))
        );
      }
    }
  };

  const handleMobileSendText = async () => {
    if (!mobileSenderRef.current || !mobileText.trim()) return;
    try {
      await mobileSenderRef.current.sendText(mobileText);
      setMobileText('');
      setMobileTextSent(true);
      setTimeout(() => setMobileTextSent(false), 2000);
    } catch (err: unknown) {
      setMobileError(err instanceof Error ? err.message : 'Failed to send text');
    }
  };

  const clearReceived = () => {
    receivedItems.forEach((item) => {
      if (item.blobUrl) URL.revokeObjectURL(item.blobUrl);
    });
    setReceivedItems([]);
  };

  // --- VIEW 1: IN-APP CAMERA QR SCANNER ---
  if (showScanner) {
    return (
      <div className="max-w-md mx-auto w-full">
        <AirSyncScanner
          onDetected={(target) => {
            window.history.replaceState(
              null,
              '',
              `${window.location.pathname}#sync=${target.sessionId}.${target.keyB64}`
            );
            setShowScanner(false);
            setMobileTarget(target);
          }}
          onClose={() => setShowScanner(false)}
        />
      </div>
    );
  }

  // --- VIEW 2: MOBILE PHONE SENDER ---
  if (mobileTarget) {
    const isConnected = mobileState === 'connected';

    return (
      <div className="max-w-md mx-auto w-full bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2 text-zinc-100 font-semibold text-sm">
            <Smartphone className="w-4 h-4 text-emerald-400" />
            <span>Air Sync → PC</span>
          </div>

          {isConnected ? (
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-950 border border-emerald-700 text-emerald-400 flex items-center gap-1.5 font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              {mobileTransport === 'p2p' ? 'P2P Connected' : 'E2E Relay Connected'}
            </span>
          ) : mobileState === 'error' || mobileState === 'disconnected' ? (
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-red-950 border border-red-800 text-red-400">
              Disconnected
            </span>
          ) : (
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-950 border border-amber-800 text-amber-300 flex items-center gap-1.5">
              <Loader2 className="w-3 h-3 animate-spin" />
              Pairing...
            </span>
          )}
        </div>

        {mobileError && (
          <div className="p-3 rounded-xl bg-red-950/50 border border-red-900 text-xs text-red-300 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
              <span>{mobileError}</span>
            </div>
            <button
              onClick={() => {
                setMobileTarget(null);
                setShowScanner(true);
              }}
              className="px-2.5 py-1 bg-zinc-800 text-zinc-200 rounded-lg text-[11px] shrink-0"
            >
              Re-Scan
            </button>
          </div>
        )}

        <div className="space-y-2.5">
          <span className="text-xs font-semibold text-zinc-200 block">
            Send Photos, Videos & Files to PC
          </span>

          <div className="grid grid-cols-2 gap-2.5">
            <label
              className={`flex flex-col items-center justify-center gap-1.5 p-4 rounded-xl border-2 border-dashed transition-all text-center ${
                isConnected
                  ? 'border-emerald-500/60 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 cursor-pointer'
                  : 'border-zinc-800 bg-zinc-950/50 text-zinc-500 opacity-50 pointer-events-none'
              }`}
            >
              <ImageIcon className="w-6 h-6" />
              <span className="text-xs font-semibold">Photos & Videos</span>
              <span className="text-[10px] opacity-75">Open Gallery</span>
              <input
                type="file"
                accept="image/*,video/*"
                multiple
                disabled={!isConnected}
                onChange={(e) => handleMobileFiles(e.target.files)}
                className="hidden"
              />
            </label>

            <label
              className={`flex flex-col items-center justify-center gap-1.5 p-4 rounded-xl border-2 border-dashed transition-all text-center ${
                isConnected
                  ? 'border-sky-500/60 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 cursor-pointer'
                  : 'border-zinc-800 bg-zinc-950/50 text-zinc-500 opacity-50 pointer-events-none'
              }`}
            >
              <FileIcon className="w-6 h-6" />
              <span className="text-xs font-semibold">Any Files</span>
              <span className="text-[10px] opacity-75">PDFs, APKs, ZIPs</span>
              <input
                type="file"
                multiple
                disabled={!isConnected}
                onChange={(e) => handleMobileFiles(e.target.files)}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {mobileQueue.length > 0 && (
          <div className="space-y-2 max-h-44 overflow-y-auto pt-1">
            {mobileQueue.map((item) => (
              <div key={item.id} className="bg-zinc-950 border border-zinc-800 rounded-xl p-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-200 font-medium truncate max-w-[190px]">{item.name}</span>
                  <span className="font-mono text-[11px] text-zinc-400">
                    {item.status === 'done'
                      ? 'Sent ✓'
                      : item.status === 'error'
                      ? 'Failed'
                      : `${item.progress}% (${formatFileSize(item.size)})`}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                  <div
                    style={{ width: `${item.progress}%` }}
                    className={`h-full transition-all ${
                      item.status === 'done'
                        ? 'bg-emerald-500'
                        : item.status === 'error'
                        ? 'bg-red-500'
                        : 'bg-sky-400'
                    }`}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="pt-3 border-t border-zinc-800 space-y-2">
          <span className="text-xs font-semibold text-zinc-300 block">Or Beam Text / Link</span>
          <div className="flex gap-2">
            <input
              type="text"
              value={mobileText}
              onChange={(e) => setMobileText(e.target.value)}
              disabled={!isConnected}
              placeholder="Paste URL or note..."
              className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:border-emerald-500/50 focus:outline-none disabled:opacity-50"
            />
            <button
              onClick={handleMobileSendText}
              disabled={!isConnected || !mobileText.trim()}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5"
            >
              {mobileTextSent ? <Check className="w-4 h-4" /> : <Send className="w-4 h-4" />}
              <span>{mobileTextSent ? 'Sent' : 'Send'}</span>
            </button>
          </div>
        </div>

        <div className="pt-2 flex justify-between items-center text-[11px] text-zinc-500">
          <span className="flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> E2E Encrypted • Zero cloud storage
          </span>
          <button
            onClick={() => {
              window.history.replaceState(null, '', window.location.pathname);
              setMobileTarget(null);
              onClearMobileTarget?.();
            }}
            className="text-zinc-400 hover:text-zinc-200 underline"
          >
            Disconnect
          </button>
        </div>
      </div>
    );
  }

  // --- VIEW 3: PC RECEIVER & PAIRING QR ---
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 w-full">
      {/* Left: Connection Status & Received Media Feed */}
      <div className="lg:col-span-7 bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
        <div className="p-3.5 bg-zinc-950 border border-zinc-800 rounded-xl flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              {pcState === 'connected' ? (
                <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  {pcTransport === 'p2p'
                    ? 'Phone Connected via Direct P2P Tunnel'
                    : 'Phone Connected via E2E Encrypted Relay'}
                </span>
              ) : pcState === 'connecting' ? (
                <span className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Completing Handshake...
                </span>
              ) : pcState === 'error' ? (
                <span className="text-xs font-semibold text-red-400">
                  {pcDetail || 'Session Error'}
                </span>
              ) : (
                <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Ready to Receive Media & Files
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-400">
              Open this page on your phone and tap <strong className="text-zinc-200">Scan PC QR Code</strong> to pair.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowScanner(true)}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm"
            >
              <ScanLine className="w-3.5 h-3.5" />
              <span>Scan PC QR Code</span>
            </button>

            <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 rounded-lg cursor-pointer">
              <input
                type="checkbox"
                checked={autoDownload}
                onChange={(e) => setAutoDownload(e.target.checked)}
                className="accent-emerald-500 rounded"
              />
              <span>Auto-Save</span>
            </label>

            <button
              onClick={startNewPcSession}
              className="px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-xs flex items-center gap-1"
              title="Reset pairing session"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>New Session</span>
            </button>
          </div>
        </div>

        {/* Incoming Stream Progress */}
        {incomingProgress && (
          <div className="p-3 bg-emerald-950/30 border border-emerald-800/60 rounded-xl space-y-1.5">
            <div className="flex justify-between items-center text-xs">
              <span className="text-emerald-300 font-medium truncate max-w-[240px]">
                Receiving: {incomingProgress.name}
              </span>
              <span className="font-mono text-emerald-400">
                {Math.round((incomingProgress.receivedBytes / Math.max(1, incomingProgress.totalBytes)) * 100)}% (
                {formatFileSize(incomingProgress.receivedBytes)} / {formatFileSize(incomingProgress.totalBytes)})
              </span>
            </div>
            <div className="w-full h-2 bg-zinc-950 rounded-full overflow-hidden">
              <div
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((incomingProgress.receivedBytes / Math.max(1, incomingProgress.totalBytes)) * 100)
                  )}%`
                }}
                className="h-full bg-emerald-500 transition-all"
              />
            </div>
          </div>
        )}

        {/* Received Items Feed */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Received on PC ({receivedItems.length})
            </span>
            {receivedItems.length > 0 && (
              <button
                onClick={clearReceived}
                className="text-[11px] text-zinc-500 hover:text-red-400 flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" /> Clear All
              </button>
            )}
          </div>

          {receivedItems.length === 0 ? (
            <div className="p-10 bg-zinc-950/60 border border-zinc-800 rounded-xl text-center text-xs text-zinc-500 italic">
              No transfers yet. Scan the QR code on the right from your phone, then choose photos, videos, or files.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
              {receivedItems.map((item) => {
                const isImage = item.kind === 'file' && item.mime.startsWith('image/');
                const isVideo = item.kind === 'file' && item.mime.startsWith('video/');
                const isLink = item.kind === 'text' && /^https?:\/\//i.test((item.text || '').trim());

                return (
                  <div
                    key={item.id}
                    className="p-3 bg-zinc-950 border border-zinc-800 rounded-xl space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-zinc-100 truncate">{item.name}</div>
                          <div className="text-[10px] font-mono text-zinc-500">
                            {formatFileSize(item.size)} • {item.timestamp}
                          </div>
                        </div>
                      </div>

                      {item.kind === 'file' && item.blobUrl ? (
                        <a
                          href={item.blobUrl}
                          download={item.name}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Save File</span>
                        </a>
                      ) : (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isLink && item.text && (
                            <a
                              href={item.text.trim()}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 bg-zinc-800 hover:bg-zinc-700 text-sky-400 rounded-lg"
                              title="Open URL"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            onClick={() => {
                              if (!item.text) return;
                              navigator.clipboard.writeText(item.text);
                              setCopiedSyncId(item.id);
                              setTimeout(() => setCopiedSyncId(null), 1500);
                            }}
                            className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium rounded-lg flex items-center gap-1"
                          >
                            {copiedSyncId === item.id ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedSyncId === item.id ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {isImage && item.blobUrl && (
                      <img
                        src={item.blobUrl}
                        alt={item.name}
                        className="max-h-48 rounded-lg border border-zinc-800 object-contain bg-zinc-900"
                      />
                    )}

                    {isVideo && item.blobUrl && (
                      <video
                        src={item.blobUrl}
                        controls
                        className="max-h-52 w-full rounded-lg border border-zinc-800 bg-black"
                      />
                    )}

                    {item.kind === 'text' && item.text && (
                      <pre className="text-xs font-mono text-zinc-200 bg-zinc-900/70 p-2.5 rounded-lg whitespace-pre-wrap break-all">
                        {item.text}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right: Pairing QR Code Card */}
      <div className="lg:col-span-5 bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col items-center gap-4">
        <div className="w-full flex items-center justify-between border-b border-zinc-800 pb-3">
          <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
            <QrCode className="w-4 h-4 text-emerald-400" />
            <span>Air Sync Pairing QR</span>
          </span>
          <button
            onClick={() => {
              navigator.clipboard.writeText(airSyncUrl);
              setCopiedUri(true);
              setTimeout(() => setCopiedUri(false), 1600);
            }}
            className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs rounded-lg flex items-center gap-1.5 transition-colors"
          >
            {copiedUri ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedUri ? 'Copied' : 'Copy URI'}</span>
          </button>
        </div>

        <div className="w-full aspect-square max-w-[300px] rounded-xl bg-zinc-950 border border-zinc-800 p-4 flex items-center justify-center shadow-inner">
          {pairingQrDataUri && (
            <img
              src={pairingQrDataUri}
              alt="Air Sync Pairing QR Code"
              className="w-full h-full object-contain rounded-lg shadow-md"
            />
          )}
        </div>

        <div className="w-full pt-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 block mb-1">
            E2E Encrypted Pairing URI
          </span>
          <pre className="w-full max-h-24 overflow-auto bg-zinc-950 border border-zinc-800/80 rounded-lg p-2.5 font-mono text-[11px] text-zinc-400 whitespace-pre-wrap break-all">
            {airSyncUrl}
          </pre>
        </div>
      </div>
    </div>
  );
}
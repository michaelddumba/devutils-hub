import React, { useState, useEffect, useRef } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  ImagePlus,
  X,
  AlertCircle,
  CheckCircle2,
  ClipboardPaste
} from 'lucide-react';
import { parseAirSyncPayload } from '@/utils/webrtcSync';

interface AirSyncScannerProps {
  onDetected: (target: { sessionId: string; keyB64: string }) => void;
  onClose: () => void;
}

export default function AirSyncScanner({ onDetected, onClose }: AirSyncScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [cameraStatus, setCameraStatus] = useState<'starting' | 'active' | 'unavailable'>('starting');
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState<string>('');

  const stopCamera = () => {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  const handleDecodedString = (rawData: string): boolean => {
    const parsed = parseAirSyncPayload(rawData);
    if (!parsed) return false;

    stopCamera();
    onDetected(parsed);
    return true;
  };

  // Start Live Rear Camera Viewfinder when supported
  useEffect(() => {
    let isMounted = true;

    const initCamera = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (!isMounted) return;
        setCameraStatus('unavailable');
        setCameraNotice(
          window.isSecureContext
            ? 'Camera API is unavailable on this browser. Use "Snap Photo of QR" below.'
            : 'Live video requires HTTPS. Tap "Snap Photo of QR" below to scan directly over HTTP LAN.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 }
          },
          audio: false
        });

        if (!isMounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }

        setCameraStatus('active');

        // Scan video frames every 180ms
        scanIntervalRef.current = setInterval(() => {
          const vid = videoRef.current;
          const canvas = canvasRef.current;
          if (!vid || !canvas || vid.readyState < 2) return;

          const maxDim = 960;
          const scale = Math.min(1, maxDim / Math.max(vid.videoWidth, vid.videoHeight));
          const w = Math.floor(vid.videoWidth * scale);
          const h = Math.floor(vid.videoHeight * scale);
          if (w === 0 || h === 0) return;

          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;

          ctx.drawImage(vid, 0, 0, w, h);
          const imageData = ctx.getImageData(0, 0, w, h);
          const qr = jsQR(imageData.data, w, h, { inversionAttempts: 'dontInvert' });

          if (qr?.data) {
            handleDecodedString(qr.data);
          }
        }, 180);
      } catch {
        if (!isMounted) return;
        setCameraStatus('unavailable');
        setCameraNotice('Camera permission denied or unavailable. Use "Snap Photo of QR" below.');
      }
    };

    initCamera();

    return () => {
      isMounted = false;
      stopCamera();
    };
  }, []);

  // Decode QR from snapped camera photo or screenshot (works on both HTTP LAN and HTTPS)
  const handlePhotoCapture = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError(null);

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.floor(img.width * scale);
      const h = Math.floor(img.height * scale);

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');

      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const qr = jsQR(imageData.data, w, h, { inversionAttempts: 'attemptBoth' });

        if (qr?.data && handleDecodedString(qr.data)) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
      }

      URL.revokeObjectURL(objectUrl);
      setScanError('No valid Air Sync QR code found in that photo. Move closer and ensure the full QR square is visible.');
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setScanError('Could not read the selected image.');
    };
    img.src = objectUrl;
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setScanError(null);
    if (!handleDecodedString(manualInput)) {
      setScanError('Invalid Air Sync link or pairing token.');
    }
  };

  return (
    <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4 space-y-4 shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
          <Camera className="w-4 h-4 text-emerald-400" />
          <span>In-App Air Sync QR Scanner</span>
        </div>
        <button
          onClick={() => {
            stopCamera();
            onClose();
          }}
          className="p-1 text-zinc-400 hover:text-zinc-200 rounded-lg bg-zinc-900 border border-zinc-800"
          title="Close scanner"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Live Camera Viewfinder */}
      {cameraStatus !== 'unavailable' && (
        <div className="relative w-full aspect-square max-h-72 mx-auto rounded-xl overflow-hidden bg-black border border-zinc-800 flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            className="w-full h-full object-cover"
          />
          <canvas ref={canvasRef} className="hidden" />

          {/* Target Reticle */}
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
            <div className="w-48 h-48 border-2 border-emerald-400/80 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
          </div>

          <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 bg-zinc-950/85 border border-zinc-800 px-3 py-1 rounded-full text-[11px] text-zinc-200 whitespace-nowrap">
            {cameraStatus === 'starting' ? 'Starting rear camera...' : 'Point camera at PC QR code'}
          </div>
        </div>
      )}

      {cameraNotice && (
        <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-800/60 text-xs text-amber-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
          <span>{cameraNotice}</span>
        </div>
      )}

      {/* Primary HTTP-LAN & Mobile Fallback: Snap Photo of QR */}
      <label className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-md">
        <ImagePlus className="w-4 h-4" />
        <span>Snap Photo of PC QR Code</span>
        <input
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handlePhotoCapture}
          className="hidden"
        />
      </label>

      {scanError && (
        <div className="p-2.5 rounded-lg bg-red-950/50 border border-red-900 text-xs text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
          <span>{scanError}</span>
        </div>
      )}

      {/* Manual Paste Fallback */}
      <form onSubmit={handleManualSubmit} className="pt-2 border-t border-zinc-800/80 space-y-2">
        <label className="text-[11px] text-zinc-400 flex items-center gap-1.5">
          <ClipboardPaste className="w-3.5 h-3.5" />
          <span>Or paste Air Sync URI / code:</span>
        </label>
        <div className="flex gap-2">
          <input
            type="text"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder="http://...#sync=..."
            className="flex-1 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-200 focus:border-emerald-500/50 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!manualInput.trim()}
            className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-100 text-xs font-semibold rounded-lg flex items-center gap-1"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>Pair</span>
          </button>
        </div>
      </form>
    </div>
  );
}
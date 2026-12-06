import React, { useState, useMemo, useEffect } from 'react';
import {
  QrCode,
  Link,
  Contact,
  Wifi,
  Coins,
  Smartphone,
  Download,
  Copy,
  Check,
  Upload,
  AlertTriangle,
  AlertCircle,
  Palette
} from 'lucide-react';
import {
  buildVCardPayload,
  buildWifiPayload,
  buildCryptoPayload,
  checkQrContrast,
  generateQrSvg,
  CRYPTO_NETWORKS,
  type QrPayloadType,
  type QrErrorLevel,
  type QrModuleStyle,
  type VCardFields,
  type WifiFields,
  type CryptoFields,
  type CryptoNetwork
} from '@/utils/qrEngine';
import { parseAirSyncPayload } from '@/utils/webrtcSync';
import AirSyncPanel from './AirSyncPanel';

type StudioTab = QrPayloadType | 'airsync';

const COLOR_PRESETS = [
  { name: 'Classic', fg: '#09090b', bg: '#ffffff' },
  { name: 'Emerald', fg: '#065f46', bg: '#ecfdf5' },
  { name: 'Midnight', fg: '#1e3a8a', bg: '#eff6ff' },
  { name: 'Crimson', fg: '#991b1b', bg: '#fef2f2' }
];

export default function QrGenerator() {
  const [activeTab, setActiveTab] = useState<StudioTab>('url');
  const [mobileHashTarget, setMobileHashTarget] = useState<{ sessionId: string; keyB64: string } | null>(null);

  // 1. URL / Text State
  const [urlText, setUrlText] = useState<string>('https://devutils.hub');

  // 2. Business vCard State
  const [vcard, setVcard] = useState<VCardFields>({
    firstName: 'Alex',
    lastName: 'Mercer',
    organization: 'Acme Studio',
    title: 'Principal Engineer',
    phone: '+256 700 123456',
    email: 'alex@acmestudio.dev',
    website: 'https://acmestudio.dev',
    address: 'Kampala, Uganda'
  });

  // 3. Wi-Fi State
  const [wifi, setWifi] = useState<WifiFields>({
    ssid: 'Office_Guest_5G',
    password: 'StrongPassword2026',
    encryption: 'WPA',
    hidden: false
  });

  // 4. Crypto State
  const [crypto, setCrypto] = useState<CryptoFields>({
    network: 'ethereum',
    address: CRYPTO_NETWORKS.ethereum.sampleAddress,
    amount: ''
  });

  // Vector Styling State
  const [fgColor, setFgColor] = useState<string>('#09090b');
  const [bgColor, setBgColor] = useState<string>('#ffffff');
  const [moduleStyle, setModuleStyle] = useState<QrModuleStyle>('rounded');
  const [eccLevel, setEccLevel] = useState<QrErrorLevel>('M');
  const [margin, setMargin] = useState<number>(2);

  // Center Logo & Export State
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [logoScale, setLogoScale] = useState<number>(22);
  const [pngSize, setPngSize] = useState<number>(1024);
  const [copiedSvg, setCopiedSvg] = useState<boolean>(false);

  // Auto-open Mobile Air Sync sender when URL contains #sync=<sessionId>.<key>
  useEffect(() => {
    const syncFromHash = () => {
      const parsed = parseAirSyncPayload(window.location.hash);
      if (parsed) {
        setMobileHashTarget(parsed);
        setActiveTab('airsync');
      }
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, []);

  // If opened directly via #sync= link on mobile, show only the focused mobile sender
  if (mobileHashTarget) {
    return (
      <AirSyncPanel
        initialMobileTarget={mobileHashTarget}
        onClearMobileTarget={() => setMobileHashTarget(null)}
      />
    );
  }

  const handleCryptoNetworkChange = (nextNetwork: CryptoNetwork) => {
    const sampleAddresses = Object.values(CRYPTO_NETWORKS).map((n) => n.sampleAddress);
    const isUsingDefaultSample = !crypto.address.trim() || sampleAddresses.includes(crypto.address.trim());

    setCrypto({
      ...crypto,
      network: nextNetwork,
      address: isUsingDefaultSample ? CRYPTO_NETWORKS[nextNetwork].sampleAddress : crypto.address
    });
  };

  const isCryptoAddressValid = useMemo(() => {
    if (!crypto.address.trim()) return true;
    return CRYPTO_NETWORKS[crypto.network].isValidAddress(crypto.address);
  }, [crypto.network, crypto.address]);

  const rawPayload = useMemo(() => {
    if (activeTab === 'url') return urlText;
    if (activeTab === 'vcard') return buildVCardPayload(vcard);
    if (activeTab === 'wifi') return buildWifiPayload(wifi);
    if (activeTab === 'crypto') return buildCryptoPayload(crypto);
    return '';
  }, [activeTab, urlText, vcard, wifi, crypto]);

  const { svg: svgString, error: qrError } = useMemo(
    () =>
      generateQrSvg({
        payload: rawPayload,
        fgColor,
        bgColor,
        margin,
        errorCorrectionLevel: eccLevel,
        moduleStyle,
        logoDataUrl,
        logoScalePercent: logoScale
      }),
    [rawPayload, fgColor, bgColor, margin, eccLevel, moduleStyle, logoDataUrl, logoScale]
  );

  const contrastWarning = useMemo(() => checkQrContrast(fgColor, bgColor), [fgColor, bgColor]);

  const previewDataUri = useMemo(() => {
    if (!svgString) return '';
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`;
  }, [svgString]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const scale = Math.min(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        setLogoDataUrl(canvas.toDataURL('image/png'));
      }
      URL.revokeObjectURL(objectUrl);
    };
    img.onerror = () => URL.revokeObjectURL(objectUrl);
    img.src = objectUrl;
  };

  const handleDownloadSvg = () => {
    if (!svgString) return;
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `qr-${activeTab}-${Date.now()}.svg`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadPng = () => {
    if (!previewDataUri) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = pngSize;
      canvas.height = pngSize;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(img, 0, 0, pngSize, pngSize);
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `qr-${activeTab}-${pngSize}px-${Date.now()}.png`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, 'image/png');
    };
    img.src = previewDataUri;
  };

  const handleCopySvg = () => {
    if (!svgString) return;
    navigator.clipboard.writeText(svgString);
    setCopiedSvg(true);
    setTimeout(() => setCopiedSvg(false), 1600);
  };

  return (
    <div className="space-y-5 w-full">
      {/* Top Mode Navigation */}
      <div className="flex flex-wrap gap-1.5 bg-zinc-900 p-1.5 rounded-xl border border-zinc-800">
        {[
          { id: 'url', label: 'URL / Text', icon: Link },
          { id: 'vcard', label: 'Business vCard', icon: Contact },
          { id: 'wifi', label: 'Wi-Fi Login', icon: Wifi },
          { id: 'crypto', label: 'Crypto Address', icon: Coins },
          { id: 'airsync', label: 'Air Sync (Phone ↔ PC)', icon: Smartphone }
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as StudioTab)}
              className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-950/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* AIR SYNC TAB */}
      {activeTab === 'airsync' ? (
        <AirSyncPanel />
      ) : (
        /* STANDARD QR CODE BUILDER TABS */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 w-full">
          {/* Left: Payload & Vector Styling */}
          <div className="lg:col-span-7 bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-5">
            {activeTab === 'url' && (
              <div className="space-y-2">
                <label className="text-xs font-semibold text-zinc-200 block">Destination URL or Plain Text</label>
                <textarea
                  value={urlText}
                  onChange={(e) => setUrlText(e.target.value)}
                  rows={3}
                  placeholder="https://your-domain.com"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs font-mono text-zinc-100 focus:border-emerald-500/50 focus:outline-none resize-none"
                />
              </div>
            )}

            {activeTab === 'vcard' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-zinc-400 block mb-1">First Name</label>
                  <input
                    type="text"
                    value={vcard.firstName}
                    onChange={(e) => setVcard({ ...vcard, firstName: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 block mb-1">Last Name</label>
                  <input
                    type="text"
                    value={vcard.lastName}
                    onChange={(e) => setVcard({ ...vcard, lastName: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 block mb-1">Company / Organization</label>
                  <input
                    type="text"
                    value={vcard.organization}
                    onChange={(e) => setVcard({ ...vcard, organization: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 block mb-1">Job Title</label>
                  <input
                    type="text"
                    value={vcard.title}
                    onChange={(e) => setVcard({ ...vcard, title: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 block mb-1">Phone Number</label>
                  <input
                    type="tel"
                    value={vcard.phone}
                    onChange={(e) => setVcard({ ...vcard, phone: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-100 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 block mb-1">Email Address</label>
                  <input
                    type="email"
                    value={vcard.email}
                    onChange={(e) => setVcard({ ...vcard, email: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 block mb-1">Website</label>
                  <input
                    type="url"
                    value={vcard.website}
                    onChange={(e) => setVcard({ ...vcard, website: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-zinc-400 block mb-1">Location / City</label>
                  <input
                    type="text"
                    value={vcard.address}
                    onChange={(e) => setVcard({ ...vcard, address: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {activeTab === 'wifi' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-zinc-400 block mb-1">Network Name (SSID)</label>
                    <input
                      type="text"
                      value={wifi.ssid}
                      onChange={(e) => setWifi({ ...wifi, ssid: e.target.value })}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-100 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-zinc-400 block mb-1">Security Protocol</label>
                    <select
                      value={wifi.encryption}
                      onChange={(e) => setWifi({ ...wifi, encryption: e.target.value as WifiFields['encryption'] })}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-none"
                    >
                      <option value="WPA">WPA / WPA2 / WPA3</option>
                      <option value="WEP">WEP</option>
                      <option value="nopass">None (Open Network)</option>
                    </select>
                  </div>
                </div>

                {wifi.encryption !== 'nopass' && (
                  <div>
                    <label className="text-[11px] text-zinc-400 block mb-1">Wi-Fi Password</label>
                    <input
                      type="text"
                      value={wifi.password}
                      onChange={(e) => setWifi({ ...wifi, password: e.target.value })}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-100 focus:outline-none"
                    />
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={wifi.hidden}
                    onChange={(e) => setWifi({ ...wifi, hidden: e.target.checked })}
                    className="accent-emerald-500 rounded"
                  />
                  <span>Hidden SSID network</span>
                </label>
              </div>
            )}

            {activeTab === 'crypto' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-zinc-400 block mb-1">Blockchain Network</label>
                    <select
                      value={crypto.network}
                      onChange={(e) => handleCryptoNetworkChange(e.target.value as CryptoNetwork)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 focus:outline-none"
                    >
                      {(Object.keys(CRYPTO_NETWORKS) as CryptoNetwork[]).map((net) => (
                        <option key={net} value={net}>
                          {CRYPTO_NETWORKS[net].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-zinc-400 block mb-1">
                      Optional Amount ({CRYPTO_NETWORKS[crypto.network].symbol})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={crypto.amount}
                      onChange={(e) => setCrypto({ ...crypto, amount: e.target.value })}
                      placeholder="e.g. 0.25"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-100 focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] text-zinc-400">
                      Public {CRYPTO_NETWORKS[crypto.network].symbol} Address
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setCrypto({ ...crypto, address: CRYPTO_NETWORKS[crypto.network].sampleAddress })
                      }
                      className="text-[10px] text-emerald-400 hover:text-emerald-300"
                    >
                      Insert Sample {CRYPTO_NETWORKS[crypto.network].symbol} Address
                    </button>
                  </div>
                  <input
                    type="text"
                    value={crypto.address}
                    onChange={(e) => setCrypto({ ...crypto, address: e.target.value })}
                    placeholder={CRYPTO_NETWORKS[crypto.network].placeholder}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-emerald-300 focus:outline-none"
                  />
                </div>

                {!isCryptoAddressValid && (
                  <div className="px-3 py-2 bg-amber-950/40 border border-amber-800/60 rounded-lg text-amber-300 text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
                    <span>
                      Address format does not match a standard {CRYPTO_NETWORKS[crypto.network].symbol} public address.
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Vector Styling & Colors */}
            <div className="pt-4 border-t border-zinc-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                  <Palette className="w-4 h-4 text-emerald-400" />
                  <span>Vector Appearance & Colors</span>
                </span>
                <div className="flex gap-1.5">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      onClick={() => {
                        setFgColor(preset.fg);
                        setBgColor(preset.bg);
                      }}
                      className="px-2 py-0.5 rounded text-[11px] bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-300 flex items-center gap-1.5 transition-colors"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-zinc-600"
                        style={{ backgroundColor: preset.fg }}
                      />
                      <span>{preset.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                  <label className="text-[10px] text-zinc-400 block mb-1">Foreground</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={fgColor}
                      onChange={(e) => setFgColor(e.target.value)}
                      className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer"
                    />
                    <span className="font-mono text-[11px] text-zinc-300 uppercase">{fgColor}</span>
                  </div>
                </div>

                <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                  <label className="text-[10px] text-zinc-400 block mb-1">Background</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                      className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer"
                    />
                    <span className="font-mono text-[11px] text-zinc-300 uppercase">{bgColor}</span>
                  </div>
                </div>

                <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                  <label className="text-[10px] text-zinc-400 block mb-1">Module Shape</label>
                  <select
                    value={moduleStyle}
                    onChange={(e) => setModuleStyle(e.target.value as QrModuleStyle)}
                    className="w-full bg-transparent text-xs text-zinc-200 focus:outline-none"
                  >
                    <option value="square">Sharp Square</option>
                    <option value="rounded">Rounded</option>
                    <option value="dots">Circular Dots</option>
                  </select>
                </div>

                <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                  <label className="text-[10px] text-zinc-400 block mb-1">Error Correction</label>
                  <select
                    value={logoDataUrl ? 'H' : eccLevel}
                    disabled={Boolean(logoDataUrl)}
                    onChange={(e) => setEccLevel(e.target.value as QrErrorLevel)}
                    className="w-full bg-transparent text-xs text-zinc-200 focus:outline-none disabled:opacity-60"
                  >
                    <option value="L">Low (7%)</option>
                    <option value="M">Medium (15%)</option>
                    <option value="Q">Quartile (25%)</option>
                    <option value="H">High (30%)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center pt-1">
                <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                  <label className="text-[11px] text-zinc-400 block mb-1">
                    Quiet Zone Border ({margin} modules)
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="6"
                    value={margin}
                    onChange={(e) => setMargin(parseInt(e.target.value, 10))}
                    className="w-full accent-emerald-500"
                  />
                </div>

                <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-medium text-zinc-200 block">Center Logo</span>
                    <span className="text-[10px] text-zinc-500">Auto-sets ECC Level H</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="cursor-pointer px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-xs text-zinc-200 flex items-center gap-1.5 transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{logoDataUrl ? 'Change' : 'Upload'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>
                    {logoDataUrl && (
                      <button
                        onClick={() => setLogoDataUrl(null)}
                        className="text-xs text-red-400 hover:text-red-300"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {logoDataUrl && (
                <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                  <label className="text-[11px] text-zinc-400 block mb-1">
                    Center Logo Footprint ({logoScale}%)
                  </label>
                  <input
                    type="range"
                    min="15"
                    max="28"
                    value={logoScale}
                    onChange={(e) => setLogoScale(parseInt(e.target.value, 10))}
                    className="w-full accent-emerald-500"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Right: Live Vector Preview & Multi-Format Export */}
          <div className="lg:col-span-5 bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col items-center gap-4">
            <div className="w-full flex items-center justify-between border-b border-zinc-800 pb-3">
              <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-emerald-400" />
                <span>Live Vector Preview</span>
              </span>
              <button
                onClick={handleCopySvg}
                disabled={!svgString}
                className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-200 text-xs rounded-lg flex items-center gap-1.5 transition-colors"
              >
                {copiedSvg ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSvg ? 'SVG Copied' : 'Copy SVG'}</span>
              </button>
            </div>

            <div className="w-full aspect-square max-w-[300px] rounded-xl bg-zinc-950 border border-zinc-800 p-4 flex items-center justify-center shadow-inner">
              {qrError ? (
                <div className="text-center text-xs text-red-400 flex flex-col items-center gap-2">
                  <AlertCircle className="w-6 h-6" />
                  <span>{qrError}</span>
                </div>
              ) : previewDataUri ? (
                <img
                  src={previewDataUri}
                  alt="Generated QR Code"
                  className="w-full h-full object-contain rounded-lg shadow-md"
                />
              ) : null}
            </div>

            {(contrastWarning.isInverted || contrastWarning.lowContrast) && (
              <div className="w-full px-3 py-2 bg-amber-950/40 border border-amber-800/60 rounded-lg text-amber-300 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
                <span>
                  {contrastWarning.isInverted
                    ? 'Inverted colors detected: Dark foreground on a light background scans reliably on all devices.'
                    : 'Low contrast ratio: Increase contrast between foreground and background for faster camera scanning.'}
                </span>
              </div>
            )}

            <div className="w-full space-y-2.5 pt-2 border-t border-zinc-800">
              <button
                onClick={handleDownloadSvg}
                disabled={!svgString}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors shadow-sm"
              >
                <Download className="w-4 h-4" />
                <span>Download Vector .SVG (Infinite Scale)</span>
              </button>

              <div className="flex gap-2">
                <select
                  value={pngSize}
                  onChange={(e) => setPngSize(parseInt(e.target.value, 10))}
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200 font-mono focus:outline-none"
                >
                  <option value={512}>512 × 512 px</option>
                  <option value={1024}>1024 × 1024 px</option>
                  <option value={2048}>2048 × 2048 px</option>
                </select>

                <button
                  onClick={handleDownloadPng}
                  disabled={!previewDataUri}
                  className="flex-1 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-100 text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download High-Res .PNG</span>
                </button>
              </div>
            </div>

            <div className="w-full pt-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 block mb-1">
                Raw Encoded Payload ({rawPayload.length} chars)
              </span>
              <pre className="w-full max-h-28 overflow-auto bg-zinc-950 border border-zinc-800/80 rounded-lg p-2.5 font-mono text-[11px] text-zinc-400 whitespace-pre-wrap break-all">
                {rawPayload || '(empty)'}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
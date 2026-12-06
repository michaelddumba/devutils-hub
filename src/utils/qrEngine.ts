import QRCode from 'qrcode';

export type QrPayloadType = 'url' | 'vcard' | 'wifi' | 'crypto';
export type QrErrorLevel = 'L' | 'M' | 'Q' | 'H';
export type QrModuleStyle = 'square' | 'rounded' | 'dots';
export type CryptoNetwork = 'ethereum' | 'solana' | 'bitcoin';

export interface VCardFields {
  firstName: string;
  lastName: string;
  organization: string;
  title: string;
  phone: string;
  email: string;
  website: string;
  address: string;
}

export interface WifiFields {
  ssid: string;
  password: string;
  encryption: 'WPA' | 'WEP' | 'nopass';
  hidden: boolean;
}

export interface CryptoFields {
  network: CryptoNetwork;
  address: string;
  amount: string;
}

export const CRYPTO_NETWORKS: Record<
  CryptoNetwork,
  {
    label: string;
    symbol: string;
    placeholder: string;
    sampleAddress: string;
    isValidAddress: (addr: string) => boolean;
  }
> = {
  ethereum: {
    label: 'Ethereum / EVM (ethereum:)',
    symbol: 'ETH',
    placeholder: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    sampleAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    isValidAddress: (addr) => /^0x[a-fA-F0-9]{40}$/.test(addr.trim())
  },
  solana: {
    label: 'Solana (solana:)',
    symbol: 'SOL',
    placeholder: 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg',
    sampleAddress: 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg',
    isValidAddress: (addr) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr.trim())
  },
  bitcoin: {
    label: 'Bitcoin (bitcoin:)',
    symbol: 'BTC',
    placeholder: 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq',
    sampleAddress: 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq',
    isValidAddress: (addr) => /^(bc1[a-zA-HJ-NP-Z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(addr.trim())
  }
};

export interface QrRenderOptions {
  payload: string;
  fgColor: string;
  bgColor: string;
  margin: number; // modules (0 to 8)
  errorCorrectionLevel: QrErrorLevel;
  moduleStyle: QrModuleStyle;
  logoDataUrl?: string | null;
  logoScalePercent?: number; // 15 to 30
}

function escapeVCard(val: string): string {
  return (val || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

function escapeWifi(val: string): string {
  return (val || '').replace(/([\\;,:"])/g, '\\$1');
}

export function buildVCardPayload(v: VCardFields): string {
  const fullName = `${v.firstName} ${v.lastName}`.trim() || 'Contact';
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${escapeVCard(v.lastName)};${escapeVCard(v.firstName)};;;`,
    `FN:${escapeVCard(fullName)}`,
    v.organization ? `ORG:${escapeVCard(v.organization)}` : '',
    v.title ? `TITLE:${escapeVCard(v.title)}` : '',
    v.phone ? `TEL;TYPE=CELL,VOICE:${escapeVCard(v.phone)}` : '',
    v.email ? `EMAIL;TYPE=PREF,INTERNET:${escapeVCard(v.email)}` : '',
    v.website ? `URL:${escapeVCard(v.website)}` : '',
    v.address ? `ADR;TYPE=WORK:;;${escapeVCard(v.address)};;;;` : '',
    'END:VCARD'
  ].filter(Boolean);

  return lines.join('\n');
}

export function buildWifiPayload(w: WifiFields): string {
  const ssid = escapeWifi(w.ssid || 'MyNetwork');
  const pass = w.encryption === 'nopass' ? '' : escapeWifi(w.password);
  return `WIFI:T:${w.encryption};S:${ssid};P:${pass};H:${w.hidden ? 'true' : 'false'};;`;
}

export function buildCryptoPayload(c: CryptoFields): string {
  const addr = (c.address || '').trim();
  if (!addr) return '';
  const amt = parseFloat(c.amount);
  const hasAmt = !isNaN(amt) && amt > 0;
  return hasAmt ? `${c.network}:${addr}?amount=${amt}` : `${c.network}:${addr}`;
}

/**
 * Validates WCAG luminance contrast to warn if foreground is lighter than background
 */
export function checkQrContrast(fgHex: string, bgHex: string): {
  isInverted: boolean;
  lowContrast: boolean;
} {
  const getLuminance = (hex: string) => {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return 0;
    const rgb = [0, 2, 4].map((offset) => {
      const channel = parseInt(clean.slice(offset, offset + 2), 16) / 255;
      return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  };

  const fgLum = getLuminance(fgHex);
  const bgLum = getLuminance(bgHex);
  const brighter = Math.max(fgLum, bgLum);
  const darker = Math.min(fgLum, bgLum);
  const ratio = (brighter + 0.05) / (darker + 0.05);

  return {
    isInverted: fgLum > bgLum,
    lowContrast: ratio < 3.0
  };
}

/**
 * Generates a self-contained, CSP-safe vector SVG string from the QR matrix
 */
export function generateQrSvg(opts: QrRenderOptions): { svg: string; error: string | null } {
  const content = opts.payload.trim() || 'https://devutils.hub';

  // Force High ('H') error correction automatically when a center logo is embedded
  const effectiveEcc: QrErrorLevel = opts.logoDataUrl ? 'H' : opts.errorCorrectionLevel;

  try {
    const qr = QRCode.create(content, { errorCorrectionLevel: effectiveEcc });
    const count = qr.modules.size;
    const data = qr.modules.data;
    const margin = Math.max(0, Math.min(10, opts.margin));
    const totalSize = count + margin * 2;

    // Calculate center logo cutout bounds in module units
    const hasLogo = Boolean(opts.logoDataUrl);
    const logoRatio = Math.min(0.3, Math.max(0.14, (opts.logoScalePercent ?? 22) / 100));
    const logoModules = hasLogo ? Math.ceil(count * logoRatio) : 0;
    const cutoutStart = (count - logoModules) / 2;
    const cutoutEnd = cutoutStart + logoModules;

    const shapes: string[] = [];

    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (!data[row * count + col]) continue;

        // Leave clean quiet space behind center logo
        if (
          hasLogo &&
          row >= cutoutStart - 0.5 &&
          row < cutoutEnd + 0.5 &&
          col >= cutoutStart - 0.5 &&
          col < cutoutEnd + 0.5
        ) {
          continue;
        }

        const x = col + margin;
        const y = row + margin;

        if (opts.moduleStyle === 'dots') {
          shapes.push(`<circle cx="${x + 0.5}" cy="${y + 0.5}" r="0.42" />`);
        } else if (opts.moduleStyle === 'rounded') {
          shapes.push(`<rect x="${x + 0.06}" y="${y + 0.06}" width="0.88" height="0.88" rx="0.28" />`);
        } else {
          shapes.push(`<rect x="${x}" y="${y}" width="1" height="1" />`);
        }
      }
    }

    let logoMarkup = '';
    if (hasLogo && opts.logoDataUrl) {
      const pad = 0.4;
      const boxX = cutoutStart + margin - pad;
      const boxY = cutoutStart + margin - pad;
      const boxSize = logoModules + pad * 2;
      const imgX = cutoutStart + margin;
      const imgY = cutoutStart + margin;

      logoMarkup = `
        <rect x="${boxX}" y="${boxY}" width="${boxSize}" height="${boxSize}" rx="0.8" fill="${opts.bgColor}" />
        <image href="${opts.logoDataUrl}" x="${imgX}" y="${imgY}" width="${logoModules}" height="${logoModules}" preserveAspectRatio="xMidYMid meet" />
      `;
    }

    const svg = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalSize} ${totalSize}" width="1024" height="1024" shape-rendering="geometricPrecision">`,
      `<rect width="${totalSize}" height="${totalSize}" fill="${opts.bgColor}" />`,
      `<g fill="${opts.fgColor}">`,
      shapes.join(''),
      `</g>`,
      logoMarkup,
      `</svg>`
    ].join('');

    return { svg, error: null };
  } catch (err: unknown) {
    return {
      svg: '',
      error: err instanceof Error ? err.message : 'Payload exceeds maximum QR capacity.'
    };
  }
}
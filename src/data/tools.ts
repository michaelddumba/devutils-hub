import { TOOL_KEYWORDS } from './toolKeywords';

export interface ToolMetadata {
  id: string;
  name: string;
  category: 'Security & Keys' | 'Web3 & Finance' | 'JSON & Data' | 'Encoding & Format' | 'Code & Types';
  badge?: string;
  description: string;
  keywords: string[];
  seoTitle: string;
  seoDescription: string;
  partnerCategory: 'security' | 'web3' | 'infra' | 'productivity';
}

export const RAW_TOOLS: ToolMetadata[] = [
  {
    id: 'jwt-inspector',
    name: 'JWT Decoder & Inspector',
    category: 'Security & Keys',
    badge: 'Zero-Trust',
    description: 'Inspect token headers, expiration status, and payload claims with full UTF-8 support.',
    keywords: ['jwt decoder', 'jwt expiration check', 'json web token client side', 'base64url jwt'],
    seoTitle: 'Free Client-Side JWT Decoder & Expiration Inspector',
    seoDescription: 'Verify and decode JSON Web Tokens entirely within your browser. 100% client-side with zero data egress.',
    partnerCategory: 'security'
  },
  {
    id: 'crypto-units',
    name: 'Web3 Unit Converter',
    category: 'Web3 & Finance',
    badge: 'Exact Math',
    description: 'Lossless denomination conversions between Wei/Gwei/ETH, Lamports/SOL, and Satoshis/BTC.',
    keywords: ['wei to eth converter', 'gwei to eth calculator', 'lamports to sol', 'satoshi to btc'],
    seoTitle: 'Precision Crypto Unit Converter (Wei, Gwei, ETH, Lamports, SOL)',
    seoDescription: 'Convert blockchain gas and cryptocurrency denominations without floating point precision errors.',
    partnerCategory: 'web3'
  },
  {
    id: 'zero-trust-keys',
    name: 'Key & Secret Formatter',
    category: 'Security & Keys',
    badge: 'Offline Safe',
    description: 'Clean PEM certificate formatting, unescape multiline RSA backslashes, and parse .env files.',
    keywords: ['pem formatter', 'rsa private key cleaner', 'unescape newlines env', 'env to json'],
    seoTitle: 'PEM RSA Key & .env Secret Clean Formatter',
    seoDescription: 'Normalize multiline private keys, unescape newlines, and structure .env strings securely in memory.',
    partnerCategory: 'security'
  },
  {
    id: 'universal-image-converter',
    name: 'Universal Image & SVG Converter',
    category: 'Encoding & Format',
    badge: 'All-in-One',
    description: 'Drag & drop local image conversion: PNG to JPG, SVG to PNG, Raster to SVG, and ICO generation.',
    keywords: ['png to svg', 'jpg to png', 'svg to jpg', 'png to ico', 'image converter', 'client side converter'],
    seoTitle: 'Free Client-Side Universal Image & SVG Converter',
    seoDescription: 'Convert PNG, JPG, WebP, SVG, and ICO files locally in your browser. Features drag-and-drop and raster-to-vector tracing.',
    partnerCategory: 'infra'
  },
  {
    id: 'pdf-studio',
    name: 'Interactive PDF Studio & Converter',
    category: 'Code & Types',
    badge: 'Live Preview',
    description: 'Live interactive PDF preview with draggable signatures, real-time watermarking, OCR, and Word/Excel conversion.',
    keywords: ['live pdf preview', 'sign pdf visually', 'pdf to docx free', 'pdf to excel table', 'pdf watermark real time'],
    seoTitle: 'Interactive Live PDF Editor, Signer & Format Converter',
    seoDescription: 'Inspect, sign with draggable placement, watermark, and convert PDFs to Word, Excel, and JPG with zero file uploads.',
    partnerCategory: 'security'
  },
  {
    id: 'invoice-generator',
    name: 'Free Invoice & Receipt Builder',
    category: 'Code & Types',
    badge: 'Business',
    description: 'Generate itemized PDF invoices and receipts with tax, discounts, currency presets, and custom branding.',
    keywords: ['invoice generator free', 'receipt maker browser', 'pdf invoice template', 'client-side invoice maker'],
    seoTitle: 'Free Client-Side Invoice & Receipt Generator (Print & PDF)',
    seoDescription: 'Create professional PDF invoices and payment receipts with custom logos, multi-currency support, and live calculations. 100% private and client-side.',
    partnerCategory: 'productivity'
},
{
  id: 'json-diff-formatter',
  name: 'JSON Visual Diff & Formatter Studio',
  category: 'JSON & Data',
  badge: 'Web Worker',
  description: 'Compare two JSON payloads side-by-side with deep key sorting, structural diffing, formatting, and syntax validation.',
  keywords: ['json diff', 'compare json online', 'json formatter', 'json validator', 'sort json keys'],
  seoTitle: 'Free Client-Side JSON Visual Diff & Formatter Studio',
  seoDescription: 'Compare, diff, format, minify, and sort JSON objects 100% locally in a sandboxed Web Worker. Zero server uploads.',
  partnerCategory: 'infra'
},
{
  id: 'margin-runway-calculator',
  name: 'Profit Margin, Markup & SaaS Runway Calculator',
  category: 'Web3 & Finance',
  badge: 'Business',
  description: 'Calculate gross/net profit margins, markup percentages, break-even volume, and 24-month startup cash runway.',
  keywords: ['profit margin calculator', 'markup calculator', 'saas runway calculator', 'burn rate calculator', 'break even calculator'],
  seoTitle: 'Free Profit Margin, Markup & SaaS Runway Calculator',
  seoDescription: 'Model product margins, reverse-calculate target pricing, and forecast 24-month SaaS cash burn and runway locally in your browser.',
  partnerCategory: 'finance'
},
{
  id: 'qr-vcard-generator',
  name: 'Vector QR Code & vCard Generator',
  category: 'Encoding & Format',
  badge: 'SVG + PNG',
  description: 'Generate high-resolution SVG & PNG QR codes for URLs, vCard business cards, Wi-Fi logins, and crypto wallets with custom center logos.',
  keywords: ['qr code generator svg', 'vcard qr code', 'wifi qr generator', 'free vector qr code', 'qr code with logo'],
  seoTitle: 'Free Vector QR Code & Business vCard Generator (SVG & PNG)',
  seoDescription: 'Create crisp, scalable SVG and high-DPI PNG QR codes for digital business cards, Wi-Fi networks, and links 100% locally in your browser.',
  partnerCategory: 'productivity'
},
{
  id: 'crypto-profit-dca',
  name: 'Crypto Profit, ROI & DCA Calculator',
  category: 'Web3 & Finance',
  badge: 'Trading',
  description: 'Calculate spot trade P&L, exchange maker/taker fees, break-even sell prices, DCA compounding curves, and leveraged position sizes.',
  keywords: ['crypto profit calculator', 'bitcoin roi calculator', 'crypto dca calculator', 'crypto break even price', 'position size liquidation calculator'],
  seoTitle: 'Free Crypto Profit, ROI, Break-Even & DCA Calculator',
  seoDescription: 'Simulate crypto trade P&L with exchange maker/taker fees, Dollar-Cost Averaging (DCA) schedules, and leveraged position sizing 100% locally in your browser.',
  partnerCategory: 'web3'
},
{
  id: 'evm-solidity-toolkit',
  name: 'EVM ABI Encoder, Keccak-256 & Checksum Studio',
  category: 'Web3 & Finance',
  badge: 'Solidity',
  description: 'Encode and decode Solidity ABI calldata, compute Keccak-256 hashes & 4-byte selectors, and validate EIP-55 checksum addresses locally.',
  keywords: ['abi encoder online', 'abi decoder', 'keccak256 hash generator', 'eth checksum address', 'solidity function selector', 'eip 1967 slot'],
  seoTitle: 'Free EVM ABI Encoder, Decoder, Keccak-256 & Checksum Address Tool',
  seoDescription: 'Encode Solidity function calldata, decode raw 0x transaction input, generate Keccak-256 / 4-byte selectors, and convert EIP-55 checksum addresses offline.',
  partnerCategory: 'web3'
}
];

export const TOOLS: ToolMetadata[] = RAW_TOOLS.map((tool) => ({
  ...tool,
  keywords: Array.from(new Set([...tool.keywords, ...(TOOL_KEYWORDS[tool.id] ?? [])]))
}));
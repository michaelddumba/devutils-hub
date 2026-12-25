export type GeoTier = 'tier1' | 'tier2' | 'tier3';
export type UserStage = 'new' | 'returning' | 'power';
export type AdNetworkId = 'adsense' | 'ethicalads' | 'carbon' | 'affiliate' | 'self-promo' | 'none';

export interface AffiliateOffer {
  id: string;
  title: string;
  description: string;
  ctaLabel: string;
  href: string;
  badge?: string;
  tools: string[]; // ['*'] for all tools, or ['pdf-studio', 'qr-vcard-generator', ...]
}

export interface SelfPromoOffer {
  id: string;
  title: string;
  description: string;
  ctaLabel: string;
  href: string;
  badge?: string;
}

export const TIER_1_COUNTRIES = new Set([
  'US', 'CA', 'GB', 'AU', 'NZ', 'IE', 'CH', 'NO', 'SE', 'DK',
  'FI', 'DE', 'NL', 'AT', 'BE', 'LU', 'FR', 'SG', 'JP'
]);

export const TIER_2_COUNTRIES = new Set([
  'ES', 'IT', 'PT', 'PL', 'CZ', 'RO', 'GR', 'HU', 'KR', 'TW',
  'HK', 'AE', 'SA', 'IL', 'BR', 'MX', 'AR', 'CL', 'CO', 'ZA',
  'MY', 'TH'
]);

export const AD_ROUTER_CONFIG = {
  // Flip individual providers to `true` and paste your live IDs once approved
  networks: {
    adsense: {
      enabled: false,
      publisherId: 'ca-pub-XXXXXXXXXXXXXXXX',
      slots: {
        belowTool: '1234567890',
        sidebar: '0987654321'
      }
    },
    ethicalads: {
      enabled: false,
      publisherId: 'your-ethicalads-publisher-id'
    },
    carbon: {
      enabled: false,
      serveId: 'CKYIE2QW',
      placement: 'devutilshub'
    },
    affiliate: {
      enabled: false
    },
    selfPromo: {
      enabled: true
    }
  },

  // Priority order per (GeoTier x UserStage): first enabled provider wins
  rules: {
    tier1: {
      new: ['ethicalads', 'adsense', 'self-promo'],
      returning: ['adsense', 'affiliate', 'self-promo'],
      power: ['affiliate', 'adsense', 'self-promo']
    },
    tier2: {
      new: ['adsense', 'self-promo'],
      returning: ['adsense', 'affiliate', 'self-promo'],
      power: ['affiliate', 'adsense', 'self-promo']
    },
    tier3: {
      new: ['self-promo'],
      returning: ['self-promo', 'affiliate'],
      power: ['affiliate', 'adsense', 'self-promo']
    }
  } as Record<GeoTier, Record<UserStage, AdNetworkId[]>>,

  // Contextual affiliate offers (add your real referral URLs later)
  affiliates: [
    {
      id: 'pdf-cloud-sign',
      title: 'Need Legally Binding e-Signatures?',
      description: 'Upgrade your workflow with audit-trailed contracts and automated team reminders.',
      ctaLabel: 'Explore Partner Deal →',
      href: 'https://example.com/your-affiliate-link',
      badge: 'Partner',
      tools: ['pdf-studio']
    },
    {
      id: 'dev-hosting',
      title: 'Deploy Fast Web Apps Globally',
      description: 'Edge-first hosting and serverless APIs built for indie developers and tool suites.',
      ctaLabel: 'View Offer →',
      href: 'https://example.com/your-hosting-link',
      badge: 'Recommended',
      tools: ['*']
    }
  ] as AffiliateOffer[],

  // Self-promo banners (always safe, zero third-party scripts)
  selfPromos: [
    {
      id: 'airsync-extension',
      title: 'Get AirSync QR & Drop for Chrome',
      description: 'Beam tabs, scan paper documents wirelessly, and grab OCR text straight to your PC clipboard.',
      ctaLabel: 'Install Extension →',
      href: '/tools/qr-vcard-generator',
      badge: 'Free Tool'
    }
  ] as SelfPromoOffer[]
};

export function resolveGeoTier(countryCode: string): GeoTier {
  const code = (countryCode || 'XX').toUpperCase();
  if (TIER_1_COUNTRIES.has(code)) return 'tier1';
  if (TIER_2_COUNTRIES.has(code)) return 'tier2';
  return 'tier3';
}
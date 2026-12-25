import {
  AD_ROUTER_CONFIG,
  resolveGeoTier,
  type AdNetworkId,
  type AffiliateOffer,
  type GeoTier,
  type SelfPromoOffer,
  type UserStage
} from '@/config/adRouter';

const VISIT_KEY = 'devutils_ad_session_v1';
const GEO_CACHE_KEY = 'devutils_geo_country_v1';

interface LocalVisitState {
  visitCount: number;
  lastVisit: number;
  toolCounts: Record<string, number>;
}

export interface AdDecision {
  country: string;
  tier: GeoTier;
  stage: UserStage;
  visitCount: number;
  toolId: string;
  network: AdNetworkId;
  affiliate?: AffiliateOffer;
  selfPromo?: SelfPromoOffer;
}

export function trackAndGetVisitState(toolId: string): LocalVisitState {
  const now = Date.now();
  let state: LocalVisitState = { visitCount: 0, lastVisit: 0, toolCounts: {} };

  try {
    const raw = localStorage.getItem(VISIT_KEY);
    if (raw) {
      state = JSON.parse(raw) as LocalVisitState;
    }
  } catch {
    // Ignore storage errors
  }

  // Count a new visit if it's been > 30 minutes since last tracked hit
  if (!state.lastVisit || now - state.lastVisit > 30 * 60 * 1000) {
    state.visitCount = (state.visitCount || 0) + 1;
  }

  state.lastVisit = now;
  state.toolCounts[toolId] = (state.toolCounts[toolId] || 0) + 1;

  try {
    localStorage.setItem(VISIT_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }

  return state;
}

export function classifyUserStage(visitCount: number, toolUses: number): UserStage {
  if (visitCount >= 4 || toolUses >= 5) return 'power';
  if (visitCount >= 2) return 'returning';
  return 'new';
}

export async function getVisitorCountry(): Promise<string> {
  // Check session cache first
  try {
    const cached = sessionStorage.getItem(GEO_CACHE_KEY);
    if (cached && cached.length === 2) return cached;
  } catch {
    // Ignore storage errors
  }

  // 1. Primary: Cloudflare Pages Function (/api/geo)
  try {
    const res = await fetch('/api/geo', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { country?: string };
      if (data?.country && data.country.length === 2) {
        const code = data.country.toUpperCase();
        try {
          sessionStorage.setItem(GEO_CACHE_KEY, code);
        } catch {
          // Ignore
        }
        return code;
      }
    }
  } catch {
    // Fall through (e.g. local dev server)
  }

  // 2. Fallback: Cloudflare /cdn-cgi/trace (works on static Pages builds)
  try {
    const res = await fetch('/cdn-cgi/trace', { cache: 'no-store' });
    if (res.ok) {
      const txt = await res.text();
      const match = txt.match(/loc=([A-Z]{2})/);
      if (match?.[1]) {
        try {
          sessionStorage.setItem(GEO_CACHE_KEY, match[1]);
        } catch {
          // Ignore
        }
        return match[1];
      }
    }
  } catch {
    // Ignore
  }

  return 'XX';
}

function isNetworkEnabled(network: AdNetworkId, toolId: string): boolean {
  const { networks, affiliates, selfPromos } = AD_ROUTER_CONFIG;
  switch (network) {
    case 'adsense':
      return networks.adsense.enabled && !networks.adsense.publisherId.includes('XXXX');
    case 'ethicalads':
      return networks.ethicalads.enabled && Boolean(networks.ethicalads.publisherId);
    case 'carbon':
      return networks.carbon.enabled && Boolean(networks.carbon.serveId);
    case 'affiliate':
      return (
        networks.affiliate.enabled &&
        affiliates.some((a) => a.tools.includes(toolId) || a.tools.includes('*'))
      );
    case 'self-promo':
      return networks.selfPromo.enabled && selfPromos.length > 0;
    default:
      return false;
  }
}

export async function decideAdSlot(toolId: string): Promise<AdDecision> {
  const visit = trackAndGetVisitState(toolId);
  const country = await getVisitorCountry();
  const tier = resolveGeoTier(country);
  const stage = classifyUserStage(visit.visitCount, visit.toolCounts[toolId] || 1);

  const priorityList = AD_ROUTER_CONFIG.rules[tier][stage] || ['self-promo'];
  const winningNetwork =
    priorityList.find((net) => isNetworkEnabled(net, toolId)) || 'none';

  const affiliate =
    winningNetwork === 'affiliate'
      ? AD_ROUTER_CONFIG.affiliates.find((a) => a.tools.includes(toolId)) ||
        AD_ROUTER_CONFIG.affiliates.find((a) => a.tools.includes('*'))
      : undefined;

  const selfPromo =
    winningNetwork === 'self-promo' ? AD_ROUTER_CONFIG.selfPromos[0] : undefined;

  return {
    country,
    tier,
    stage,
    visitCount: visit.visitCount,
    toolId,
    network: winningNetwork,
    affiliate,
    selfPromo
  };
}
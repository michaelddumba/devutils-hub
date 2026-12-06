export interface ExchangeFeePreset {
  id: string;
  label: string;
  buyFeePct: number;
  sellFeePct: number;
}

export const EXCHANGE_FEE_PRESETS: ExchangeFeePreset[] = [
  { id: 'binance', label: 'Binance / Bybit Spot (0.10% / 0.10%)', buyFeePct: 0.1, sellFeePct: 0.1 },
  { id: 'okx', label: 'OKX Spot (0.08% / 0.10%)', buyFeePct: 0.08, sellFeePct: 0.1 },
  { id: 'uniswap', label: 'Uniswap v3 Pool (0.30% / 0.30%)', buyFeePct: 0.3, sellFeePct: 0.3 },
  { id: 'kraken', label: 'Kraken Pro (0.40% / 0.80%)', buyFeePct: 0.4, sellFeePct: 0.8 },
  { id: 'coinbase', label: 'Coinbase Advanced (0.50% / 0.90%)', buyFeePct: 0.5, sellFeePct: 0.9 },
  { id: 'zero', label: 'Zero-Fee Pair (0% / 0%)', buyFeePct: 0, sellFeePct: 0 }
];

export interface SpotTradeInput {
  inputMode: 'by-amount' | 'by-coins';
  investmentAmount: number;
  coinQuantity: number;
  entryPrice: number;
  exitPrice: number;
  buyFeePercent: number;
  sellFeePercent: number;
}

export interface SpotTradeResult {
  totalCapitalOutlay: number;
  buyFeeAmount: number;
  netTokensAcquired: number;
  grossExitValue: number;
  sellFeeAmount: number;
  netExitProceeds: number;
  totalFeesPaid: number;
  netProfit: number;
  netRoiPercent: number;
  priceChangePercent: number;
  breakEvenSellPrice: number;
}

export function calculateSpotTrade(input: SpotTradeInput): SpotTradeResult {
  const entry = Math.max(0, Number(input.entryPrice) || 0);
  const exit = Math.max(0, Number(input.exitPrice) || 0);
  const buyFeeRate = Math.min(50, Math.max(0, Number(input.buyFeePercent) || 0)) / 100;
  const sellFeeRate = Math.min(50, Math.max(0, Number(input.sellFeePercent) || 0)) / 100;

  let totalCapitalOutlay = 0;
  let buyFeeAmount = 0;
  let netTokensAcquired = 0;

  if (input.inputMode === 'by-amount') {
    totalCapitalOutlay = Math.max(0, Number(input.investmentAmount) || 0);
    buyFeeAmount = totalCapitalOutlay * buyFeeRate;
    const netUsdIntoAsset = Math.max(0, totalCapitalOutlay - buyFeeAmount);
    netTokensAcquired = entry > 0 ? netUsdIntoAsset / entry : 0;
  } else {
    netTokensAcquired = Math.max(0, Number(input.coinQuantity) || 0);
    const baseCost = netTokensAcquired * entry;
    buyFeeAmount = baseCost * buyFeeRate;
    totalCapitalOutlay = baseCost + buyFeeAmount;
  }

  const grossExitValue = netTokensAcquired * exit;
  const sellFeeAmount = grossExitValue * sellFeeRate;
  const netExitProceeds = grossExitValue - sellFeeAmount;
  const totalFeesPaid = buyFeeAmount + sellFeeAmount;

  const netProfit = netExitProceeds - totalCapitalOutlay;
  const netRoiPercent = totalCapitalOutlay > 0 ? (netProfit / totalCapitalOutlay) * 100 : 0;
  const priceChangePercent = entry > 0 ? ((exit - entry) / entry) * 100 : 0;

  // Break-even sell price: netTokens * P_be * (1 - sellFeeRate) = totalCapitalOutlay
  const breakEvenSellPrice =
    netTokensAcquired > 0 && sellFeeRate < 1
      ? totalCapitalOutlay / (netTokensAcquired * (1 - sellFeeRate))
      : 0;

  return {
    totalCapitalOutlay,
    buyFeeAmount,
    netTokensAcquired,
    grossExitValue,
    sellFeeAmount,
    netExitProceeds,
    totalFeesPaid,
    netProfit,
    netRoiPercent,
    priceChangePercent,
    breakEvenSellPrice
  };
}

export type DcaFrequency = 'weekly' | 'biweekly' | 'monthly';

export interface DcaInput {
  initialInvestment: number;
  recurringAmount: number;
  frequency: DcaFrequency;
  durationMonths: number;
  startPrice: number;
  targetEndPrice: number;
  feePercent: number;
}

export interface DcaPoint {
  step: number;
  label: string;
  tokenPrice: number;
  totalInvested: number;
  totalTokens: number;
  averageBuyPrice: number;
  portfolioValue: number;
  unrealizedPnl: number;
}

export interface DcaResult {
  totalInvested: number;
  totalFeesPaid: number;
  totalTokens: number;
  averageBuyPrice: number;
  finalPortfolioValue: number;
  netProfit: number;
  roiPercent: number;
  schedule: DcaPoint[];
}

export function calculateDcaSimulation(input: DcaInput): DcaResult {
  const initial = Math.max(0, Number(input.initialInvestment) || 0);
  const recurring = Math.max(0, Number(input.recurringAmount) || 0);
  const months = Math.min(120, Math.max(1, Math.round(Number(input.durationMonths) || 1)));
  const pStart = Math.max(0.00000001, Number(input.startPrice) || 0);
  const pEnd = Math.max(0, Number(input.targetEndPrice) || 0);
  const feeRate = Math.min(25, Math.max(0, Number(input.feePercent) || 0)) / 100;

  const stepsPerMonth =
    input.frequency === 'weekly' ? 4.3333 : input.frequency === 'biweekly' ? 2.1667 : 1;
  const totalSteps = Math.max(1, Math.round(months * stepsPerMonth));

  // Geometric interpolation from startPrice to targetEndPrice across all intervals
  const stepGrowthFactor =
    pStart > 0 && pEnd > 0 ? Math.pow(pEnd / pStart, 1 / totalSteps) : 0;

  let totalInvested = 0;
  let totalFeesPaid = 0;
  let totalTokens = 0;
  const schedule: DcaPoint[] = [];

  const recordContribution = (stepIdx: number, amount: number, price: number, label: string) => {
    if (amount > 0 && price > 0) {
      const fee = amount * feeRate;
      const netAmount = amount - fee;
      totalInvested += amount;
      totalFeesPaid += fee;
      totalTokens += netAmount / price;
    }
    const portfolioValue = totalTokens * price;
    const averageBuyPrice = totalTokens > 0 ? totalInvested / totalTokens : price;

    schedule.push({
      step: stepIdx,
      label,
      tokenPrice: price,
      totalInvested,
      totalTokens,
      averageBuyPrice,
      portfolioValue,
      unrealizedPnl: portfolioValue - totalInvested
    });
  };

  // Step 0: Initial lump sum at startPrice
  recordContribution(0, initial, pStart, 'Start');

  for (let s = 1; s <= totalSteps; s++) {
    const currentPrice =
      pEnd === 0 ? 0 : stepGrowthFactor > 0 ? pStart * Math.pow(stepGrowthFactor, s) : pStart;
    const approxMonth = Math.ceil(s / stepsPerMonth);
    recordContribution(s, recurring, currentPrice, `M${approxMonth}`);
  }

  const last = schedule[schedule.length - 1];
  const finalPortfolioValue = last ? last.portfolioValue : 0;
  const averageBuyPrice = totalTokens > 0 ? totalInvested / totalTokens : pStart;
  const netProfit = finalPortfolioValue - totalInvested;
  const roiPercent = totalInvested > 0 ? (netProfit / totalInvested) * 100 : 0;

  return {
    totalInvested,
    totalFeesPaid,
    totalTokens,
    averageBuyPrice,
    finalPortfolioValue,
    netProfit,
    roiPercent,
    schedule
  };
}

export interface PositionRiskInput {
  direction: 'long' | 'short';
  accountBalance: number;
  riskPercent: number;
  entryPrice: number;
  stopLossPrice: number;
  takeProfitPrice: number;
  leverage: number;
}

export interface PositionRiskResult {
  maxRiskAmount: number;
  stopDistancePercent: number;
  positionSizeUsd: number;
  positionSizeTokens: number;
  requiredMargin: number;
  estimatedLiquidationPrice: number;
  potentialProfit: number;
  riskRewardRatio: number;
  error: string | null;
}

export function calculatePositionRisk(input: PositionRiskInput): PositionRiskResult {
  const balance = Math.max(0, Number(input.accountBalance) || 0);
  const riskPct = Math.min(100, Math.max(0.1, Number(input.riskPercent) || 1));
  const entry = Math.max(0, Number(input.entryPrice) || 0);
  const stop = Math.max(0, Number(input.stopLossPrice) || 0);
  const tp = Math.max(0, Number(input.takeProfitPrice) || 0);
  const lev = Math.min(125, Math.max(1, Number(input.leverage) || 1));

  if (entry <= 0 || stop <= 0) {
    return {
      maxRiskAmount: 0,
      stopDistancePercent: 0,
      positionSizeUsd: 0,
      positionSizeTokens: 0,
      requiredMargin: 0,
      estimatedLiquidationPrice: 0,
      potentialProfit: 0,
      riskRewardRatio: 0,
      error: 'Enter valid Entry and Stop-Loss prices.'
    };
  }

  if (input.direction === 'long' && stop >= entry) {
    return {
      maxRiskAmount: 0,
      stopDistancePercent: 0,
      positionSizeUsd: 0,
      positionSizeTokens: 0,
      requiredMargin: 0,
      estimatedLiquidationPrice: 0,
      potentialProfit: 0,
      riskRewardRatio: 0,
      error: 'For a Long position, Stop-Loss must be below Entry Price.'
    };
  }

  if (input.direction === 'short' && stop <= entry) {
    return {
      maxRiskAmount: 0,
      stopDistancePercent: 0,
      positionSizeUsd: 0,
      positionSizeTokens: 0,
      requiredMargin: 0,
      estimatedLiquidationPrice: 0,
      potentialProfit: 0,
      riskRewardRatio: 0,
      error: 'For a Short position, Stop-Loss must be above Entry Price.'
    };
  }

  const maxRiskAmount = balance * (riskPct / 100);
  const priceDiffPerToken = Math.abs(entry - stop);
  const stopDistancePercent = (priceDiffPerToken / entry) * 100;

  const positionSizeTokens = maxRiskAmount / priceDiffPerToken;
  const positionSizeUsd = positionSizeTokens * entry;
  const requiredMargin = positionSizeUsd / lev;

  // Approximate isolated liquidation price (accounting for ~0.5% maintenance margin buffer)
  const maintenanceBuffer = 0.005;
  const estimatedLiquidationPrice =
    lev === 1
      ? input.direction === 'long'
        ? 0
        : entry * 2
      : input.direction === 'long'
      ? Math.max(0, entry * (1 - 1 / lev + maintenanceBuffer))
      : entry * (1 + 1 / lev - maintenanceBuffer);

  let potentialProfit = 0;
  if (tp > 0) {
    const rewardPerToken =
      input.direction === 'long' ? Math.max(0, tp - entry) : Math.max(0, entry - tp);
    potentialProfit = positionSizeTokens * rewardPerToken;
  }

  const riskRewardRatio = maxRiskAmount > 0 ? potentialProfit / maxRiskAmount : 0;

  return {
    maxRiskAmount,
    stopDistancePercent,
    positionSizeUsd,
    positionSizeTokens,
    requiredMargin,
    estimatedLiquidationPrice,
    potentialProfit,
    riskRewardRatio,
    error: requiredMargin > balance ? 'Required margin exceeds your account balance — increase leverage or widen stop.' : null
  };
}
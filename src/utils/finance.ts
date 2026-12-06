export interface MarginInput {
  mode: 'from-price' | 'from-target-margin';
  costPrice: number;
  sellingPrice: number;
  targetNetMarginPercent: number;
  platformFeePercent: number;
  marketingCostPerUnit: number;
  monthlyFixedOverhead: number;
  monthlyUnitVolume: number;
}

export interface MarginResult {
  effectiveSellingPrice: number;
  feeAmountPerUnit: number;
  totalCostPerUnit: number;
  grossProfitPerUnit: number;
  grossMarginPercent: number;
  markupPercent: number;
  netProfitPerUnit: number;
  netMarginPercent: number;
  monthlyRevenue: number;
  monthlyNetProfit: number;
  breakEvenUnits: number | null;
  breakEvenRevenue: number | null;
  isViable: boolean;
  error: string | null;
}

export function calculateMarginMetrics(input: MarginInput): MarginResult {
  const cost = Math.max(0, Number(input.costPrice) || 0);
  const feePct = Math.min(99, Math.max(0, Number(input.platformFeePercent) || 0));
  const cpa = Math.max(0, Number(input.marketingCostPerUnit) || 0);
  const fixedOverhead = Math.max(0, Number(input.monthlyFixedOverhead) || 0);
  const volume = Math.max(0, Number(input.monthlyUnitVolume) || 0);

  let price = Math.max(0, Number(input.sellingPrice) || 0);

  if (input.mode === 'from-target-margin') {
    const targetMargin = Math.max(0, Number(input.targetNetMarginPercent) || 0);
    const combinedDeductionPct = feePct + targetMargin;

    if (combinedDeductionPct >= 100) {
      return {
        effectiveSellingPrice: 0,
        feeAmountPerUnit: 0,
        totalCostPerUnit: cost + cpa,
        grossProfitPerUnit: 0,
        grossMarginPercent: 0,
        markupPercent: 0,
        netProfitPerUnit: 0,
        netMarginPercent: 0,
        monthlyRevenue: 0,
        monthlyNetProfit: -fixedOverhead,
        breakEvenUnits: null,
        breakEvenRevenue: null,
        isViable: false,
        error: 'Target Margin % + Platform Fee % must be less than 100%.'
      };
    }

    const denominator = 1 - combinedDeductionPct / 100;
    price = denominator > 0 ? (cost + cpa) / denominator : 0;
  }

  const feeAmountPerUnit = price * (feePct / 100);
  const totalCostPerUnit = cost + cpa + feeAmountPerUnit;
  const grossProfitPerUnit = price - cost;
  const netProfitPerUnit = price - totalCostPerUnit;

  const grossMarginPercent = price > 0 ? (grossProfitPerUnit / price) * 100 : 0;
  const markupPercent = cost > 0 ? (grossProfitPerUnit / cost) * 100 : 0;
  const netMarginPercent = price > 0 ? (netProfitPerUnit / price) * 100 : 0;

  const monthlyRevenue = price * volume;
  const monthlyContribution = netProfitPerUnit * volume;
  const monthlyNetProfit = monthlyContribution - fixedOverhead;

  let breakEvenUnits: number | null = null;
  let breakEvenRevenue: number | null = null;

  if (netProfitPerUnit > 0) {
    breakEvenUnits = fixedOverhead > 0 ? Math.ceil(fixedOverhead / netProfitPerUnit) : 0;
    breakEvenRevenue = breakEvenUnits * price;
  }

  return {
    effectiveSellingPrice: price,
    feeAmountPerUnit,
    totalCostPerUnit,
    grossProfitPerUnit,
    grossMarginPercent,
    markupPercent,
    netProfitPerUnit,
    netMarginPercent,
    monthlyRevenue,
    monthlyNetProfit,
    breakEvenUnits,
    breakEvenRevenue,
    isViable: netProfitPerUnit > 0,
    error: null
  };
}

export interface RunwayInput {
  cashBalance: number;
  currentMrr: number;
  monthlyExpenses: number;
  monthlyGrowthPercent: number;
  monthlyChurnPercent: number;
  expenseGrowthPercent: number;
}

export interface RunwayMonthPoint {
  month: number;
  label: string;
  cash: number;
  mrr: number;
  expenses: number;
  netBurn: number;
}

export interface RunwayResult {
  initialNetBurn: number;
  runwayMonths: number | null; // null = infinite / default alive
  isDefaultAlive: boolean;
  zeroCashDateLabel: string;
  profitabilityMonth: number | null;
  projection: RunwayMonthPoint[];
}

export function calculateSaasRunway(input: RunwayInput): RunwayResult {
  let cash = Math.max(0, Number(input.cashBalance) || 0);
  let mrr = Math.max(0, Number(input.currentMrr) || 0);
  let expenses = Math.max(0, Number(input.monthlyExpenses) || 0);

  const growthRate = (Number(input.monthlyGrowthPercent) || 0) / 100;
  const churnRate = (Number(input.monthlyChurnPercent) || 0) / 100;
  const expGrowthRate = (Number(input.expenseGrowthPercent) || 0) / 100;
  const netMrrGrowth = growthRate - churnRate;

  const initialNetBurn = expenses - mrr;
  const now = new Date();

  const formatMonthLabel = (offset: number) => {
    const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
  };

  const projection: RunwayMonthPoint[] = [
    {
      month: 0,
      label: 'Now',
      cash,
      mrr,
      expenses,
      netBurn: initialNetBurn
    }
  ];

  let runwayMonths: number | null = null;
  let profitabilityMonth: number | null = mrr >= expenses ? 0 : null;
  let cashDepleted = cash <= 0;

  if (cashDepleted) {
    runwayMonths = 0;
  }

  // Simulate up to 36 months to detect long runways while charting 24 months
  for (let m = 1; m <= 36; m++) {
    mrr = Math.max(0, mrr * (1 + netMrrGrowth));
    expenses = Math.max(0, expenses * (1 + expGrowthRate));
    const netBurn = expenses - mrr;

    if (profitabilityMonth === null && mrr >= expenses && !cashDepleted) {
      profitabilityMonth = m;
    }

    const prevCash = cash;
    cash = cash - netBurn;

    if (!cashDepleted && cash <= 0) {
      cashDepleted = true;
      const fraction = netBurn > 0 ? prevCash / netBurn : 0;
      runwayMonths = Number((m - 1 + Math.max(0, Math.min(1, fraction))).toFixed(1));
    }

    if (m <= 24) {
      projection.push({
        month: m,
        label: formatMonthLabel(m),
        cash: Math.max(0, cash),
        mrr,
        expenses,
        netBurn
      });
    }
  }

  const isDefaultAlive = !cashDepleted;
  let zeroCashDateLabel = 'Default Alive (Profitable)';

  if (runwayMonths !== null) {
    const wholeMonths = Math.floor(runwayMonths);
    const targetDate = new Date(now.getFullYear(), now.getMonth() + wholeMonths, 1);
    zeroCashDateLabel = targetDate.toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric'
    });
  } else if (!isDefaultAlive) {
    zeroCashDateLabel = '36+ Months';
  }

  return {
    initialNetBurn,
    runwayMonths,
    isDefaultAlive,
    zeroCashDateLabel,
    profitabilityMonth,
    projection
  };
}
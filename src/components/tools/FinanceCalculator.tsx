import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  Percent,
  Flame,
  DollarSign,
  Download,
  Copy,
  Check,
  AlertCircle,
  CheckCircle2,
  Calculator
} from 'lucide-react';
import {
  calculateMarginMetrics,
  calculateSaasRunway
} from '@/utils/finance';

const CURRENCIES = [
  { code: 'USD', symbol: '$' },
  { code: 'EUR', symbol: '€' },
  { code: 'GBP', symbol: '£' },
  { code: 'UGX', symbol: 'USh ' },
  { code: 'KES', symbol: 'KSh ' }
];

export default function FinanceCalculator() {
  const [activeTool, setActiveTool] = useState<'margin' | 'runway'>('margin');
  const [currency, setCurrency] = useState(CURRENCIES[0]);
  const [copied, setCopied] = useState(false);

  // --- MARGIN & MARKUP STATE ---
  const [marginMode, setMarginMode] = useState<'from-price' | 'from-target-margin'>('from-price');
  const [costPrice, setCostPrice] = useState<number>(28);
  const [sellingPrice, setSellingPrice] = useState<number>(65);
  const [targetNetMargin, setTargetNetMargin] = useState<number>(35);
  const [platformFeePct, setPlatformFeePct] = useState<number>(2.9);
  const [marketingCpa, setMarketingCpa] = useState<number>(8);
  const [fixedOverhead, setFixedOverhead] = useState<number>(1500);
  const [monthlyVolume, setMonthlyVolume] = useState<number>(120);

  // --- SAAS RUNWAY STATE ---
  const [cashBalance, setCashBalance] = useState<number>(180000);
  const [currentMrr, setCurrentMrr] = useState<number>(12500);
  const [monthlyExpenses, setMonthlyExpenses] = useState<number>(24000);
  const [monthlyGrowthPct, setMonthlyGrowthPct] = useState<number>(12);
  const [monthlyChurnPct, setMonthlyChurnPct] = useState<number>(2.5);
  const [expenseGrowthPct, setExpenseGrowthPct] = useState<number>(1);
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);

  const marginResult = useMemo(
    () =>
      calculateMarginMetrics({
        mode: marginMode,
        costPrice,
        sellingPrice,
        targetNetMarginPercent: targetNetMargin,
        platformFeePercent: platformFeePct,
        marketingCostPerUnit: marketingCpa,
        monthlyFixedOverhead: fixedOverhead,
        monthlyUnitVolume: monthlyVolume
      }),
    [marginMode, costPrice, sellingPrice, targetNetMargin, platformFeePct, marketingCpa, fixedOverhead, monthlyVolume]
  );

  const runwayResult = useMemo(
    () =>
      calculateSaasRunway({
        cashBalance,
        currentMrr,
        monthlyExpenses,
        monthlyGrowthPercent: monthlyGrowthPct,
        monthlyChurnPercent: monthlyChurnPct,
        expenseGrowthPercent: expenseGrowthPct
      }),
    [cashBalance, currentMrr, monthlyExpenses, monthlyGrowthPct, monthlyChurnPct, expenseGrowthPct]
  );

  const fmt = (val: number, decimals = 2) =>
    `${currency.symbol}${val.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    })}`;

  const handleCopySummary = () => {
    const summary =
      activeTool === 'margin'
        ? [
            `Selling Price: ${fmt(marginResult.effectiveSellingPrice)}`,
            `Gross Margin: ${marginResult.grossMarginPercent.toFixed(1)}% | Markup: ${marginResult.markupPercent.toFixed(1)}%`,
            `Net Profit / Unit: ${fmt(marginResult.netProfitPerUnit)} (${marginResult.netMarginPercent.toFixed(1)}%)`,
            `Monthly Net Profit (${monthlyVolume} units): ${fmt(marginResult.monthlyNetProfit)}`,
            `Break-Even Volume: ${marginResult.breakEvenUnits !== null ? `${marginResult.breakEvenUnits} units` : 'Unreachable'}`
          ].join('\n')
        : [
            `Cash Balance: ${fmt(cashBalance, 0)} | Starting MRR: ${fmt(currentMrr, 0)}`,
            `Initial Net Burn: ${fmt(runwayResult.initialNetBurn, 0)}/mo`,
            `Estimated Runway: ${runwayResult.isDefaultAlive ? 'Default Alive (Profitable)' : `${runwayResult.runwayMonths} months (${runwayResult.zeroCashDateLabel})`}`
          ].join('\n');

    navigator.clipboard.writeText(summary);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleExportRunwayCsv = () => {
    const headers = ['Month', 'Date', 'Cash Balance', 'MRR', 'Expenses', 'Net Burn'];
    const rows = runwayResult.projection.map((p) =>
      [p.month, p.label, p.cash.toFixed(2), p.mrr.toFixed(2), p.expenses.toFixed(2), p.netBurn.toFixed(2)].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `saas-runway-forecast-${Date.now()}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Native SVG Chart Geometry (24-month projection)
  const chartData = useMemo(() => {
    const pts = runwayResult.projection;
    const width = 620;
    const height = 220;
    const padX = 16;
    const padY = 20;

    const maxVal = Math.max(
      1000,
      ...pts.map((p) => Math.max(p.cash, p.mrr, p.expenses))
    );

    const getX = (idx: number) =>
      padX + (idx / Math.max(1, pts.length - 1)) * (width - padX * 2);
    const getY = (val: number) =>
      height - padY - (Math.max(0, val) / maxVal) * (height - padY * 2);

    const cashPoints = pts.map((p, i) => `${getX(i)},${getY(p.cash)}`).join(' ');
    const mrrPoints = pts.map((p, i) => `${getX(i)},${getY(p.mrr)}`).join(' ');
    const cashArea = `${getX(0)},${height - padY} ${cashPoints} ${getX(pts.length - 1)},${height - padY}`;

    return { width, height, padX, padY, maxVal, pts, getX, getY, cashPoints, mrrPoints, cashArea };
  }, [runwayResult.projection]);

  const activePoint =
    hoveredMonthIdx !== null ? chartData.pts[hoveredMonthIdx] : chartData.pts[chartData.pts.length - 1];

  return (
    <div className="flex flex-col gap-5 w-full">
      {/* Top Mode & Currency Switcher */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-zinc-950 p-1 rounded-lg border border-zinc-800">
          <button
            onClick={() => setActiveTool('margin')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              activeTool === 'margin'
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Percent className="w-3.5 h-3.5" />
            <span>Profit Margin & Markup</span>
          </button>
          <button
            onClick={() => setActiveTool('runway')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              activeTool === 'runway'
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>SaaS Burn & Runway</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={currency.code}
            onChange={(e) => {
              const found = CURRENCIES.find((c) => c.code === e.target.value);
              if (found) setCurrency(found);
            }}
            className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none"
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} ({c.symbol.trim()})
              </option>
            ))}
          </select>

          <button
            onClick={handleCopySummary}
            className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Summary'}</span>
          </button>
        </div>
      </div>

      {/* TOOL 1: PROFIT MARGIN, MARKUP & BREAK-EVEN */}
      {activeTool === 'margin' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Inputs */}
          <div className="lg:col-span-5 bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                <Calculator className="w-4 h-4 text-emerald-400" />
                Unit Economics Inputs
              </span>
              <div className="flex bg-zinc-950 border border-zinc-800 rounded-lg p-0.5 text-[11px]">
                <button
                  onClick={() => setMarginMode('from-price')}
                  className={`px-2 py-1 rounded ${
                    marginMode === 'from-price' ? 'bg-zinc-800 text-emerald-400 font-semibold' : 'text-zinc-400'
                  }`}
                >
                  By Price
                </button>
                <button
                  onClick={() => setMarginMode('from-target-margin')}
                  className={`px-2 py-1 rounded ${
                    marginMode === 'from-target-margin' ? 'bg-zinc-800 text-emerald-400 font-semibold' : 'text-zinc-400'
                  }`}
                >
                  Target Margin
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                <label className="text-[11px] text-zinc-400 block mb-1">Unit Cost / COGS ({currency.symbol.trim()})</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={costPrice}
                  onChange={(e) => setCostPrice(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-sm text-zinc-100 focus:outline-none"
                />
              </div>

              {marginMode === 'from-price' ? (
                <div className="bg-zinc-950 p-3 rounded-xl border border-emerald-500/40">
                  <label className="text-[11px] text-emerald-400 block mb-1 font-medium">Selling Price ({currency.symbol.trim()})</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(parseFloat(e.target.value) || 0)}
                    className="w-full bg-transparent font-mono text-sm text-zinc-100 focus:outline-none"
                  />
                </div>
              ) : (
                <div className="bg-zinc-950 p-3 rounded-xl border border-emerald-500/40">
                  <label className="text-[11px] text-emerald-400 block mb-1 font-medium">Target Net Margin (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="95"
                    step="0.5"
                    value={targetNetMargin}
                    onChange={(e) => setTargetNetMargin(parseFloat(e.target.value) || 0)}
                    className="w-full bg-transparent font-mono text-sm text-zinc-100 focus:outline-none"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                <label className="text-[11px] text-zinc-400 block mb-1">Payment / Platform Fee (%)</label>
                <input
                  type="number"
                  min="0"
                  max="90"
                  step="0.1"
                  value={platformFeePct}
                  onChange={(e) => setPlatformFeePct(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-sm text-zinc-100 focus:outline-none"
                />
              </div>
              <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                <label className="text-[11px] text-zinc-400 block mb-1">Ad / Acquisition Cost ({currency.symbol.trim()})</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={marketingCpa}
                  onChange={(e) => setMarketingCpa(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-sm text-zinc-100 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-zinc-800/80">
              <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                <label className="text-[11px] text-zinc-400 block mb-1">Monthly Fixed Overhead</label>
                <input
                  type="number"
                  min="0"
                  value={fixedOverhead}
                  onChange={(e) => setFixedOverhead(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-sm text-zinc-100 focus:outline-none"
                />
              </div>
              <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                <label className="text-[11px] text-zinc-400 block mb-1">Est. Monthly Units Sold</label>
                <input
                  type="number"
                  min="0"
                  value={monthlyVolume}
                  onChange={(e) => setMonthlyVolume(parseInt(e.target.value, 10) || 0)}
                  className="w-full bg-transparent font-mono text-sm text-zinc-100 focus:outline-none"
                />
              </div>
            </div>

            {marginResult.error && (
              <div className="p-3 bg-red-950/40 border border-red-900/60 rounded-lg text-xs text-red-400 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{marginResult.error}</span>
              </div>
            )}
          </div>

          {/* Right Results */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            {/* Primary KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">
                  {marginMode === 'from-target-margin' ? 'Required Price' : 'Gross Margin'}
                </span>
                <div className="text-lg font-bold font-mono text-zinc-100 mt-1">
                  {marginMode === 'from-target-margin'
                    ? fmt(marginResult.effectiveSellingPrice)
                    : `${marginResult.grossMarginPercent.toFixed(1)}%`}
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Net Margin</span>
                <div
                  className={`text-lg font-bold font-mono mt-1 ${
                    marginResult.netMarginPercent >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {marginResult.netMarginPercent.toFixed(1)}%
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Markup %</span>
                <div className="text-lg font-bold font-mono text-sky-400 mt-1">
                  {marginResult.markupPercent.toFixed(1)}%
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Net Profit / Unit</span>
                <div
                  className={`text-lg font-bold font-mono mt-1 ${
                    marginResult.netProfitPerUnit >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {fmt(marginResult.netProfitPerUnit)}
                </div>
              </div>
            </div>

            {/* Unit Cost Breakdown Bar */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
              <div className="flex justify-between items-center text-xs">
                <span className="font-semibold text-zinc-200">Per-Unit Revenue Breakdown</span>
                <span className="font-mono text-zinc-400">Price: {fmt(marginResult.effectiveSellingPrice)}</span>
              </div>

              {marginResult.effectiveSellingPrice > 0 && (
                <div className="w-full h-3.5 bg-zinc-950 rounded-full overflow-hidden flex border border-zinc-800">
                  <div
                    style={{ width: `${Math.min(100, (costPrice / marginResult.effectiveSellingPrice) * 100)}%` }}
                    className="bg-zinc-500"
                    title={`COGS: ${fmt(costPrice)}`}
                  />
                  <div
                    style={{ width: `${Math.min(100, (marketingCpa / marginResult.effectiveSellingPrice) * 100)}%` }}
                    className="bg-amber-500"
                    title={`Acquisition: ${fmt(marketingCpa)}`}
                  />
                  <div
                    style={{
                      width: `${Math.min(100, (marginResult.feeAmountPerUnit / marginResult.effectiveSellingPrice) * 100)}%`
                    }}
                    className="bg-purple-500"
                    title={`Fees: ${fmt(marginResult.feeAmountPerUnit)}`}
                  />
                  {marginResult.netProfitPerUnit > 0 && (
                    <div
                      style={{
                        width: `${Math.min(100, (marginResult.netProfitPerUnit / marginResult.effectiveSellingPrice) * 100)}%`
                      }}
                      className="bg-emerald-500"
                      title={`Net Profit: ${fmt(marginResult.netProfitPerUnit)}`}
                    />
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-4 text-[11px] text-zinc-400">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-zinc-500" /> COGS ({fmt(costPrice)})
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> CPA ({fmt(marketingCpa)})
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-purple-500" /> Fees ({fmt(marginResult.feeAmountPerUnit)})
                </span>
                <span className="flex items-center gap-1.5 text-emerald-400">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Net Profit ({fmt(marginResult.netProfitPerUnit)})
                </span>
              </div>
            </div>

            {/* Monthly Scale & Break-Even Summary */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <span className="text-[11px] text-zinc-400 block">Monthly Gross Revenue</span>
                <span className="text-base font-bold font-mono text-zinc-100 mt-0.5 block">
                  {fmt(marginResult.monthlyRevenue, 0)}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-zinc-400 block">Monthly Net Profit (After Overhead)</span>
                <span
                  className={`text-base font-bold font-mono mt-0.5 block ${
                    marginResult.monthlyNetProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {fmt(marginResult.monthlyNetProfit, 0)}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-zinc-400 block">Break-Even Volume</span>
                <span className="text-base font-bold font-mono text-sky-400 mt-0.5 block">
                  {marginResult.breakEvenUnits !== null
                    ? `${marginResult.breakEvenUnits.toLocaleString()} units/mo`
                    : 'Negative Unit Margin'}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* TOOL 2: SAAS BURN RATE & RUNWAY FORECASTER */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Inputs */}
          <div className="lg:col-span-4 bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-3.5">
            <div className="border-b border-zinc-800 pb-3 flex items-center gap-2 text-xs font-semibold text-zinc-200">
              <DollarSign className="w-4 h-4 text-emerald-400" />
              <span>Startup Treasury & Growth</span>
            </div>

            <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
              <label className="text-[11px] text-zinc-400 block mb-1">Current Cash Balance</label>
              <input
                type="number"
                min="0"
                step="1000"
                value={cashBalance}
                onChange={(e) => setCashBalance(parseFloat(e.target.value) || 0)}
                className="w-full bg-transparent font-mono text-sm text-emerald-400 font-semibold focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                <label className="text-[11px] text-zinc-400 block mb-1">Current MRR</label>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={currentMrr}
                  onChange={(e) => setCurrentMrr(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-sm text-zinc-100 focus:outline-none"
                />
              </div>

              <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                <label className="text-[11px] text-zinc-400 block mb-1">Monthly OpEx / Burn</label>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={monthlyExpenses}
                  onChange={(e) => setMonthlyExpenses(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-sm text-zinc-100 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-1">
              <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                <label className="text-[10px] text-zinc-400 block mb-1">MRR Growth %</label>
                <input
                  type="number"
                  step="0.5"
                  value={monthlyGrowthPct}
                  onChange={(e) => setMonthlyGrowthPct(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-xs text-emerald-400 focus:outline-none"
                />
              </div>

              <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                <label className="text-[10px] text-zinc-400 block mb-1">Churn %</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={monthlyChurnPct}
                  onChange={(e) => setMonthlyChurnPct(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-xs text-red-400 focus:outline-none"
                />
              </div>

              <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                <label className="text-[10px] text-zinc-400 block mb-1">OpEx Creep %</label>
                <input
                  type="number"
                  step="0.5"
                  value={expenseGrowthPct}
                  onChange={(e) => setExpenseGrowthPct(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-xs text-zinc-200 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Right Chart & Metrics */}
          <div className="lg:col-span-8 flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Estimated Runway</span>
                <div
                  className={`text-xl font-bold font-mono mt-1 ${
                    runwayResult.isDefaultAlive ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {runwayResult.isDefaultAlive
                    ? 'Default Alive'
                    : `${runwayResult.runwayMonths} Months`}
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Initial Net Burn</span>
                <div
                  className={`text-xl font-bold font-mono mt-1 ${
                    runwayResult.initialNetBurn <= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {runwayResult.initialNetBurn <= 0
                    ? `+${fmt(Math.abs(runwayResult.initialNetBurn), 0)}/mo`
                    : `-${fmt(runwayResult.initialNetBurn, 0)}/mo`}
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">
                  {runwayResult.isDefaultAlive ? 'Break-Even Month' : 'Zero-Cash Date'}
                </span>
                <div className="text-base font-bold font-mono text-zinc-100 mt-1.5">
                  {runwayResult.isDefaultAlive
                    ? runwayResult.profitabilityMonth === 0
                      ? 'Already Profitable'
                      : `Month ${runwayResult.profitabilityMonth}`
                    : runwayResult.zeroCashDateLabel}
                </div>
              </div>
            </div>

            {/* Interactive 24-Month SVG Projection Chart */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-4 text-xs">
                  <span className="font-semibold text-zinc-200 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                    24-Month Cash vs. MRR Trajectory
                  </span>
                  <span className="flex items-center gap-1.5 text-[11px] text-emerald-400">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" /> Cash
                  </span>
                  <span className="flex items-center gap-1.5 text-[11px] text-sky-400">
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-400" /> MRR
                  </span>
                </div>

                <button
                  onClick={handleExportRunwayCsv}
                  className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs rounded-lg flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>

              {/* Hover Inspector Readout */}
              {activePoint && (
                <div className="flex flex-wrap items-center justify-between bg-zinc-950/80 border border-zinc-800/80 rounded-lg px-3 py-2 text-xs font-mono">
                  <span className="text-zinc-400">
                    Month {activePoint.month} ({activePoint.label})
                  </span>
                  <div className="flex flex-wrap gap-4">
                    <span className="text-emerald-400">Cash: {fmt(activePoint.cash, 0)}</span>
                    <span className="text-sky-400">MRR: {fmt(activePoint.mrr, 0)}</span>
                    <span className="text-zinc-400">OpEx: {fmt(activePoint.expenses, 0)}</span>
                  </div>
                </div>
              )}

              <div className="w-full overflow-x-auto bg-zinc-950/60 border border-zinc-800/80 rounded-xl p-2">
                <svg
                  viewBox={`0 0 ${chartData.width} ${chartData.height}`}
                  className="w-full h-52 overflow-visible"
                  onMouseLeave={() => setHoveredMonthIdx(null)}
                >
                  <defs>
                    <linearGradient id="cashGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
                      <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                    </linearGradient>
                  </defs>

                  {/* Horizontal Grid Lines */}
                  {[0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = chartData.height - chartData.padY - ratio * (chartData.height - chartData.padY * 2);
                    return (
                      <line
                        key={ratio}
                        x1={chartData.padX}
                        y1={y}
                        x2={chartData.width - chartData.padX}
                        y2={y}
                        stroke="#27272a"
                        strokeDasharray="3 3"
                        strokeWidth="1"
                      />
                    );
                  })}

                  {/* Cash Area & Line */}
                  <polygon points={chartData.cashArea} fill="url(#cashGrad)" />
                  <polyline
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={chartData.cashPoints}
                  />

                  {/* MRR Growth Line */}
                  <polyline
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="2"
                    strokeDasharray="5 3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={chartData.mrrPoints}
                  />

                  {/* Interactive Hover Columns */}
                  {chartData.pts.map((pt, idx) => {
                    const cx = chartData.getX(idx);
                    const cyCash = chartData.getY(pt.cash);
                    const cyMrr = chartData.getY(pt.mrr);
                    const isHovered = hoveredMonthIdx === idx;

                    return (
                      <g key={pt.month}>
                        {isHovered && (
                          <line
                            x1={cx}
                            y1={chartData.padY}
                            x2={cx}
                            y2={chartData.height - chartData.padY}
                            stroke="#52525b"
                            strokeWidth="1"
                          />
                        )}
                        <circle
                          cx={cx}
                          cy={cyCash}
                          r={isHovered ? 4.5 : 2.5}
                          fill="#10b981"
                        />
                        <circle
                          cx={cx}
                          cy={cyMrr}
                          r={isHovered ? 4 : 2}
                          fill="#38bdf8"
                        />
                        <rect
                          x={cx - 12}
                          y={0}
                          width={24}
                          height={chartData.height}
                          fill="transparent"
                          className="cursor-crosshair"
                          onMouseEnter={() => setHoveredMonthIdx(idx)}
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
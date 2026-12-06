import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  Repeat,
  ShieldAlert,
  Copy,
  Check,
  Download,
  AlertCircle,
  ArrowUpRight,
  ArrowDownRight
} from 'lucide-react';
import {
  EXCHANGE_FEE_PRESETS,
  calculateSpotTrade,
  calculateDcaSimulation,
  calculatePositionRisk,
  type DcaFrequency
} from '@/utils/cryptoCalc';

const CURRENCIES = [
  { code: 'USD', symbol: '$' },
  { code: 'EUR', symbol: '€' },
  { code: 'GBP', symbol: '£' },
  { code: 'UGX', symbol: 'USh ' },
  { code: 'KES', symbol: 'KSh ' }
];

export default function CryptoProfitDcaCalculator() {
  const [activeTab, setActiveTab] = useState<'spot' | 'dca' | 'position'>('spot');
  const [currency, setCurrency] = useState(CURRENCIES[0]);
  const [copied, setCopied] = useState(false);

  // --- TAB 1: SPOT TRADE P&L STATE ---
  const [spotMode, setSpotMode] = useState<'by-amount' | 'by-coins'>('by-amount');
  const [investmentAmount, setInvestmentAmount] = useState<number>(2500);
  const [coinQuantity, setCoinQuantity] = useState<number>(0.04);
  const [entryPrice, setEntryPrice] = useState<number>(62000);
  const [exitPrice, setExitPrice] = useState<number>(85000);
  const [selectedPresetId, setSelectedPresetId] = useState<string>('binance');
  const [buyFeePct, setBuyFeePct] = useState<number>(0.1);
  const [sellFeePct, setSellFeePct] = useState<number>(0.1);

  // --- TAB 2: DCA SIMULATOR STATE ---
  const [dcaInitial, setDcaInitial] = useState<number>(1000);
  const [dcaRecurring, setDcaRecurring] = useState<number>(250);
  const [dcaFrequency, setDcaFrequency] = useState<DcaFrequency>('weekly');
  const [dcaMonths, setDcaMonths] = useState<number>(12);
  const [dcaStartPrice, setDcaStartPrice] = useState<number>(60000);
  const [dcaEndPrice, setDcaEndPrice] = useState<number>(95000);
  const [dcaFeePct, setDcaFeePct] = useState<number>(0.1);
  const [hoveredDcaIdx, setHoveredDcaIdx] = useState<number | null>(null);

  // --- TAB 3: POSITION SIZE & LIQUIDATION STATE ---
  const [direction, setDirection] = useState<'long' | 'short'>('long');
  const [accountBalance, setAccountBalance] = useState<number>(10000);
  const [riskPercent, setRiskPercent] = useState<number>(2);
  const [posEntry, setPosEntry] = useState<number>(3200);
  const [posStop, setPosStop] = useState<number>(3040);
  const [posTakeProfit, setPosTakeProfit] = useState<number>(3680);
  const [leverage, setLeverage] = useState<number>(5);

  const spotResult = useMemo(
    () =>
      calculateSpotTrade({
        inputMode: spotMode,
        investmentAmount,
        coinQuantity,
        entryPrice,
        exitPrice,
        buyFeePercent: buyFeePct,
        sellFeePercent: sellFeePct
      }),
    [spotMode, investmentAmount, coinQuantity, entryPrice, exitPrice, buyFeePct, sellFeePct]
  );

  const dcaResult = useMemo(
    () =>
      calculateDcaSimulation({
        initialInvestment: dcaInitial,
        recurringAmount: dcaRecurring,
        frequency: dcaFrequency,
        durationMonths: dcaMonths,
        startPrice: dcaStartPrice,
        targetEndPrice: dcaEndPrice,
        feePercent: dcaFeePct
      }),
    [dcaInitial, dcaRecurring, dcaFrequency, dcaMonths, dcaStartPrice, dcaEndPrice, dcaFeePct]
  );

  const posResult = useMemo(
    () =>
      calculatePositionRisk({
        direction,
        accountBalance,
        riskPercent,
        entryPrice: posEntry,
        stopLossPrice: posStop,
        takeProfitPrice: posTakeProfit,
        leverage
      }),
    [direction, accountBalance, riskPercent, posEntry, posStop, posTakeProfit, leverage]
  );

  const fmt = (val: number, decimals = 2) =>
    `${currency.symbol}${val.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    })}`;

  const fmtToken = (val: number) =>
    val >= 100
      ? val.toLocaleString('en-US', { maximumFractionDigits: 2 })
      : val.toLocaleString('en-US', { maximumFractionDigits: 6 });

  const handlePresetChange = (presetId: string) => {
    setSelectedPresetId(presetId);
    const found = EXCHANGE_FEE_PRESETS.find((p) => p.id === presetId);
    if (found) {
      setBuyFeePct(found.buyFeePct);
      setSellFeePct(found.sellFeePct);
    }
  };

  const handleCopySummary = () => {
    const text =
      activeTab === 'spot'
        ? [
            `Entry: ${fmt(entryPrice)} -> Target Exit: ${fmt(exitPrice)}`,
            `Total Outlay: ${fmt(spotResult.totalCapitalOutlay)} | Net Tokens: ${fmtToken(spotResult.netTokensAcquired)}`,
            `Net P&L: ${spotResult.netProfit >= 0 ? '+' : ''}${fmt(spotResult.netProfit)} (${spotResult.netRoiPercent.toFixed(2)}%)`,
            `Break-Even Sell Price: ${fmt(spotResult.breakEvenSellPrice)} | Total Fees: ${fmt(spotResult.totalFeesPaid)}`
          ].join('\n')
        : activeTab === 'dca'
        ? [
            `DCA Strategy: ${fmt(dcaRecurring, 0)} ${dcaFrequency} for ${dcaMonths} months (+ ${fmt(dcaInitial, 0)} initial)`,
            `Total Invested: ${fmt(dcaResult.totalInvested)} | Avg Buy Price: ${fmt(dcaResult.averageBuyPrice)}`,
            `Projected Value (@ ${fmt(dcaEndPrice)}): ${fmt(dcaResult.finalPortfolioValue)} (${dcaResult.roiPercent.toFixed(2)}% ROI)`
          ].join('\n')
        : [
            `${direction.toUpperCase()} ${leverage}x | Entry: ${fmt(posEntry)} | Stop: ${fmt(posStop)}`,
            `Position Size: ${fmt(posResult.positionSizeUsd)} (${fmtToken(posResult.positionSizeTokens)} tokens)`,
            `Required Margin: ${fmt(posResult.requiredMargin)} | Est. Liquidation: ${fmt(posResult.estimatedLiquidationPrice)}`
          ].join('\n');

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleExportDcaCsv = () => {
    const headers = ['Step', 'Period', 'Token Price', 'Cumulative Invested', 'Cumulative Tokens', 'Avg Cost Basis', 'Portfolio Value'];
    const rows = dcaResult.schedule.map((pt) =>
      [
        pt.step,
        pt.label,
        pt.tokenPrice.toFixed(4),
        pt.totalInvested.toFixed(2),
        pt.totalTokens.toFixed(6),
        pt.averageBuyPrice.toFixed(4),
        pt.portfolioValue.toFixed(2)
      ].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `crypto-dca-schedule-${Date.now()}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Sample down to max 48 points for crisp SVG rendering on long weekly schedules
  const sampledDcaPoints = useMemo(() => {
    const all = dcaResult.schedule;
    if (all.length <= 48) return all;
    const stride = Math.ceil(all.length / 48);
    const filtered = all.filter((_, idx) => idx % stride === 0);
    if (filtered[filtered.length - 1] !== all[all.length - 1]) {
      filtered.push(all[all.length - 1]);
    }
    return filtered;
  }, [dcaResult.schedule]);

  const dcaChart = useMemo(() => {
    const pts = sampledDcaPoints;
    const width = 620;
    const height = 220;
    const padX = 16;
    const padY = 20;

    const maxVal = Math.max(
      100,
      ...pts.map((p) => Math.max(p.portfolioValue, p.totalInvested))
    );

    const getX = (idx: number) =>
      padX + (idx / Math.max(1, pts.length - 1)) * (width - padX * 2);
    const getY = (val: number) =>
      height - padY - (Math.max(0, val) / maxVal) * (height - padY * 2);

    const valuePoints = pts.map((p, i) => `${getX(i)},${getY(p.portfolioValue)}`).join(' ');
    const investedPoints = pts.map((p, i) => `${getX(i)},${getY(p.totalInvested)}`).join(' ');
    const valueArea = `${getX(0)},${height - padY} ${valuePoints} ${getX(pts.length - 1)},${height - padY}`;

    return { width, height, padX, padY, pts, getX, getY, valuePoints, investedPoints, valueArea };
  }, [sampledDcaPoints]);

  const activeDcaPoint =
    hoveredDcaIdx !== null && dcaChart.pts[hoveredDcaIdx]
      ? dcaChart.pts[hoveredDcaIdx]
      : dcaChart.pts[dcaChart.pts.length - 1];

  return (
    <div className="flex flex-col gap-5 w-full">
      {/* Top Mode & Currency Toolbar */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-zinc-950 p-1 rounded-lg border border-zinc-800">
          <button
            onClick={() => setActiveTab('spot')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              activeTab === 'spot'
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Spot Trade P&amp;L</span>
          </button>

          <button
            onClick={() => setActiveTab('dca')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              activeTab === 'dca'
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
            <span>DCA Simulator</span>
          </button>

          <button
            onClick={() => setActiveTab('position')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              activeTab === 'position'
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Position &amp; Leverage</span>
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

      {/* TAB 1: SPOT TRADE P&L & BREAK-EVEN */}
      {activeTab === 'spot' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Inputs */}
          <div className="lg:col-span-5 bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <span className="text-xs font-semibold text-zinc-200">Trade Parameters</span>
              <div className="flex bg-zinc-950 border border-zinc-800 rounded-lg p-0.5 text-[11px]">
                <button
                  onClick={() => setSpotMode('by-amount')}
                  className={`px-2 py-1 rounded ${
                    spotMode === 'by-amount' ? 'bg-zinc-800 text-emerald-400 font-semibold' : 'text-zinc-400'
                  }`}
                >
                  By {currency.code}
                </button>
                <button
                  onClick={() => setSpotMode('by-coins')}
                  className={`px-2 py-1 rounded ${
                    spotMode === 'by-coins' ? 'bg-zinc-800 text-emerald-400 font-semibold' : 'text-zinc-400'
                  }`}
                >
                  By Coins
                </button>
              </div>
            </div>

            {spotMode === 'by-amount' ? (
              <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                <label className="text-[11px] text-zinc-400 block mb-1">
                  Investment Amount ({currency.symbol.trim()})
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={investmentAmount}
                  onChange={(e) => setInvestmentAmount(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-sm text-zinc-100 focus:outline-none"
                />
              </div>
            ) : (
              <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                <label className="text-[11px] text-zinc-400 block mb-1">Token / Coin Quantity</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={coinQuantity}
                  onChange={(e) => setCoinQuantity(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-sm text-zinc-100 focus:outline-none"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                <label className="text-[11px] text-zinc-400 block mb-1">Buy / Entry Price</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={entryPrice}
                  onChange={(e) => setEntryPrice(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-sm text-zinc-100 focus:outline-none"
                />
              </div>

              <div className="bg-zinc-950 p-3 rounded-xl border border-emerald-500/40">
                <label className="text-[11px] text-emerald-400 block mb-1 font-medium">Target Sell Price</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={exitPrice}
                  onChange={(e) => setExitPrice(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-sm text-zinc-100 focus:outline-none"
                />
              </div>
            </div>

            {/* Exchange Fee Presets */}
            <div className="space-y-2.5 pt-2 border-t border-zinc-800/80">
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Exchange Fee Tier Preset</label>
                <select
                  value={selectedPresetId}
                  onChange={(e) => handlePresetChange(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 focus:outline-none"
                >
                  {EXCHANGE_FEE_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                  <option value="custom">Custom Maker / Taker Fees</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                  <label className="text-[10px] text-zinc-400 block mb-1">Entry / Buy Fee (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="25"
                    step="0.01"
                    value={buyFeePct}
                    onChange={(e) => {
                      setSelectedPresetId('custom');
                      setBuyFeePct(parseFloat(e.target.value) || 0);
                    }}
                    className="w-full bg-transparent font-mono text-xs text-zinc-200 focus:outline-none"
                  />
                </div>
                <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                  <label className="text-[10px] text-zinc-400 block mb-1">Exit / Sell Fee (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="25"
                    step="0.01"
                    value={sellFeePct}
                    onChange={(e) => {
                      setSelectedPresetId('custom');
                      setSellFeePct(parseFloat(e.target.value) || 0);
                    }}
                    className="w-full bg-transparent font-mono text-xs text-zinc-200 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Right Results */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Net Profit / Loss</span>
                <div
                  className={`text-lg font-bold font-mono mt-1 flex items-center gap-1 ${
                    spotResult.netProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {spotResult.netProfit >= 0 ? (
                    <ArrowUpRight className="w-4 h-4 shrink-0" />
                  ) : (
                    <ArrowDownRight className="w-4 h-4 shrink-0" />
                  )}
                  <span>{fmt(Math.abs(spotResult.netProfit))}</span>
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Net ROI %</span>
                <div
                  className={`text-lg font-bold font-mono mt-1 ${
                    spotResult.netRoiPercent >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {spotResult.netRoiPercent >= 0 ? '+' : ''}
                  {spotResult.netRoiPercent.toFixed(2)}%
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Break-Even Price</span>
                <div className="text-lg font-bold font-mono text-sky-400 mt-1">
                  {fmt(spotResult.breakEvenSellPrice)}
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Total Fees Paid</span>
                <div className="text-lg font-bold font-mono text-amber-400 mt-1">
                  {fmt(spotResult.totalFeesPaid)}
                </div>
              </div>
            </div>

            {/* Detailed Ledger Breakdown */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-3 text-xs">
              <div className="font-semibold text-zinc-200 border-b border-zinc-800 pb-2">
                Execution Ledger Breakdown
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono">
                <div className="bg-zinc-950/70 p-3 rounded-lg border border-zinc-800/80 space-y-1.5">
                  <div className="text-[10px] text-zinc-500 uppercase font-sans font-semibold">Entry Side</div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Total Outlay:</span>
                    <span className="text-zinc-100">{fmt(spotResult.totalCapitalOutlay)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Entry Fee ({buyFeePct}%):</span>
                    <span className="text-amber-400">-{fmt(spotResult.buyFeeAmount)}</span>
                  </div>
                  <div className="flex justify-between border-t border-zinc-800 pt-1">
                    <span className="text-zinc-400">Tokens Acquired:</span>
                    <span className="text-emerald-400 font-semibold">{fmtToken(spotResult.netTokensAcquired)}</span>
                  </div>
                </div>

                <div className="bg-zinc-950/70 p-3 rounded-lg border border-zinc-800/80 space-y-1.5">
                  <div className="text-[10px] text-zinc-500 uppercase font-sans font-semibold">Exit Side</div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Gross Exit Value:</span>
                    <span className="text-zinc-100">{fmt(spotResult.grossExitValue)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Exit Fee ({sellFeePct}%):</span>
                    <span className="text-amber-400">-{fmt(spotResult.sellFeeAmount)}</span>
                  </div>
                  <div className="flex justify-between border-t border-zinc-800 pt-1">
                    <span className="text-zinc-400">Net Proceeds:</span>
                    <span className="text-emerald-400 font-semibold">{fmt(spotResult.netExitProceeds)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DOLLAR-COST AVERAGING (DCA) SIMULATOR */}
      {activeTab === 'dca' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Inputs */}
          <div className="lg:col-span-4 bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-3.5">
            <div className="border-b border-zinc-800 pb-3 text-xs font-semibold text-zinc-200">
              DCA Accumulation Schedule
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                <label className="text-[11px] text-zinc-400 block mb-1">Initial Lump Sum</label>
                <input
                  type="number"
                  min="0"
                  step="100"
                  value={dcaInitial}
                  onChange={(e) => setDcaInitial(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-sm text-zinc-100 focus:outline-none"
                />
              </div>

              <div className="bg-zinc-950 p-3 rounded-xl border border-emerald-500/40">
                <label className="text-[11px] text-emerald-400 block mb-1 font-medium">Recurring Buy</label>
                <input
                  type="number"
                  min="0"
                  step="25"
                  value={dcaRecurring}
                  onChange={(e) => setDcaRecurring(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-sm text-zinc-100 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                <label className="text-[11px] text-zinc-400 block mb-1">Frequency</label>
                <select
                  value={dcaFrequency}
                  onChange={(e) => setDcaFrequency(e.target.value as DcaFrequency)}
                  className="w-full bg-transparent text-xs text-zinc-100 focus:outline-none"
                >
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Bi-Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>

              <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                <label className="text-[11px] text-zinc-400 block mb-1">Duration (Months)</label>
                <input
                  type="number"
                  min="1"
                  max="120"
                  value={dcaMonths}
                  onChange={(e) => setDcaMonths(parseInt(e.target.value, 10) || 1)}
                  className="w-full bg-transparent font-mono text-sm text-zinc-100 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-1">
              <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                <label className="text-[10px] text-zinc-400 block mb-1">Start Price</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={dcaStartPrice}
                  onChange={(e) => setDcaStartPrice(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-xs text-zinc-200 focus:outline-none"
                />
              </div>

              <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                <label className="text-[10px] text-zinc-400 block mb-1">Target Price</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={dcaEndPrice}
                  onChange={(e) => setDcaEndPrice(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-xs text-emerald-400 focus:outline-none"
                />
              </div>

              <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                <label className="text-[10px] text-zinc-400 block mb-1">Fee %</label>
                <input
                  type="number"
                  min="0"
                  max="10"
                  step="0.05"
                  value={dcaFeePct}
                  onChange={(e) => setDcaFeePct(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-xs text-zinc-200 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Right Chart & KPIs */}
          <div className="lg:col-span-8 flex flex-col gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Total Invested</span>
                <div className="text-base font-bold font-mono text-zinc-100 mt-1">
                  {fmt(dcaResult.totalInvested, 0)}
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Avg Cost Basis</span>
                <div className="text-base font-bold font-mono text-sky-400 mt-1">
                  {fmt(dcaResult.averageBuyPrice)}
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Projected Value</span>
                <div className="text-base font-bold font-mono text-emerald-400 mt-1">
                  {fmt(dcaResult.finalPortfolioValue, 0)}
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Net DCA ROI</span>
                <div
                  className={`text-base font-bold font-mono mt-1 ${
                    dcaResult.roiPercent >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {dcaResult.roiPercent >= 0 ? '+' : ''}
                  {dcaResult.roiPercent.toFixed(1)}% ({fmtToken(dcaResult.totalTokens)} coins)
                </div>
              </div>
            </div>

            {/* SVG Accumulation Curve */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-4 text-xs">
                  <span className="font-semibold text-zinc-200">Portfolio Value vs. Principal Invested</span>
                  <span className="flex items-center gap-1.5 text-[11px] text-emerald-400">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" /> Value
                  </span>
                  <span className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                    <span className="w-2.5 h-2.5 rounded-full bg-zinc-400" /> Principal
                  </span>
                </div>

                <button
                  onClick={handleExportDcaCsv}
                  className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs rounded-lg flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>

              {activeDcaPoint && (
                <div className="flex flex-wrap items-center justify-between bg-zinc-950/80 border border-zinc-800/80 rounded-lg px-3 py-2 text-xs font-mono">
                  <span className="text-zinc-400">
                    {activeDcaPoint.label} • Token @ {fmt(activeDcaPoint.tokenPrice)}
                  </span>
                  <div className="flex flex-wrap gap-4">
                    <span className="text-emerald-400">Value: {fmt(activeDcaPoint.portfolioValue, 0)}</span>
                    <span className="text-zinc-300">Invested: {fmt(activeDcaPoint.totalInvested, 0)}</span>
                    <span className="text-sky-400">Avg: {fmt(activeDcaPoint.averageBuyPrice)}</span>
                  </div>
                </div>
              )}

              <div className="w-full overflow-x-auto bg-zinc-950/60 border border-zinc-800/80 rounded-xl p-2">
                <svg
                  viewBox={`0 0 ${dcaChart.width} ${dcaChart.height}`}
                  className="w-full h-52 overflow-visible"
                  onMouseLeave={() => setHoveredDcaIdx(null)}
                >
                  <defs>
                    <linearGradient id="dcaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
                      <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                    </linearGradient>
                  </defs>

                  {[0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = dcaChart.height - dcaChart.padY - ratio * (dcaChart.height - dcaChart.padY * 2);
                    return (
                      <line
                        key={ratio}
                        x1={dcaChart.padX}
                        y1={y}
                        x2={dcaChart.width - dcaChart.padX}
                        y2={y}
                        stroke="#27272a"
                        strokeDasharray="3 3"
                        strokeWidth="1"
                      />
                    );
                  })}

                  <polygon points={dcaChart.valueArea} fill="url(#dcaGrad)" />
                  <polyline
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={dcaChart.valuePoints}
                  />
                  <polyline
                    fill="none"
                    stroke="#a1a1aa"
                    strokeWidth="2"
                    strokeDasharray="4 3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={dcaChart.investedPoints}
                  />

                  {dcaChart.pts.map((pt, idx) => {
                    const cx = dcaChart.getX(idx);
                    const cyVal = dcaChart.getY(pt.portfolioValue);
                    const isHovered = hoveredDcaIdx === idx;

                    return (
                      <g key={pt.step}>
                        {isHovered && (
                          <line
                            x1={cx}
                            y1={dcaChart.padY}
                            x2={cx}
                            y2={dcaChart.height - dcaChart.padY}
                            stroke="#52525b"
                            strokeWidth="1"
                          />
                        )}
                        <circle cx={cx} cy={cyVal} r={isHovered ? 4.5 : 2} fill="#10b981" />
                        <rect
                          x={cx - 8}
                          y={0}
                          width={16}
                          height={dcaChart.height}
                          fill="transparent"
                          className="cursor-crosshair"
                          onMouseEnter={() => setHoveredDcaIdx(idx)}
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

      {/* TAB 3: POSITION SIZE & LIQUIDATION RISK */}
      {activeTab === 'position' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Inputs */}
          <div className="lg:col-span-5 bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <span className="text-xs font-semibold text-zinc-200">Risk &amp; Leverage Setup</span>
              <div className="flex bg-zinc-950 border border-zinc-800 rounded-lg p-0.5 text-[11px]">
                <button
                  onClick={() => setDirection('long')}
                  className={`px-3 py-1 rounded font-semibold ${
                    direction === 'long' ? 'bg-emerald-500/20 text-emerald-400' : 'text-zinc-400'
                  }`}
                >
                  Long
                </button>
                <button
                  onClick={() => setDirection('short')}
                  className={`px-3 py-1 rounded font-semibold ${
                    direction === 'short' ? 'bg-red-500/20 text-red-400' : 'text-zinc-400'
                  }`}
                >
                  Short
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                <label className="text-[11px] text-zinc-400 block mb-1">Account Capital</label>
                <input
                  type="number"
                  min="0"
                  step="100"
                  value={accountBalance}
                  onChange={(e) => setAccountBalance(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-sm text-zinc-100 focus:outline-none"
                />
              </div>

              <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                <label className="text-[11px] text-zinc-400 block mb-1">Risk Per Trade (%)</label>
                <input
                  type="number"
                  min="0.1"
                  max="100"
                  step="0.25"
                  value={riskPercent}
                  onChange={(e) => setRiskPercent(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-sm text-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                <label className="text-[10px] text-zinc-400 block mb-1">Entry Price</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={posEntry}
                  onChange={(e) => setPosEntry(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-xs text-zinc-100 focus:outline-none"
                />
              </div>

              <div className="bg-zinc-950 p-2.5 rounded-xl border border-red-500/40">
                <label className="text-[10px] text-red-400 block mb-1">Stop-Loss</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={posStop}
                  onChange={(e) => setPosStop(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-xs text-zinc-100 focus:outline-none"
                />
              </div>

              <div className="bg-zinc-950 p-2.5 rounded-xl border border-emerald-500/40">
                <label className="text-[10px] text-emerald-400 block mb-1">Take-Profit</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={posTakeProfit}
                  onChange={(e) => setPosTakeProfit(parseFloat(e.target.value) || 0)}
                  className="w-full bg-transparent font-mono text-xs text-zinc-100 focus:outline-none"
                />
              </div>
            </div>

            <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800 space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-zinc-400">Isolated Leverage</span>
                <span className="font-mono font-bold text-emerald-400">{leverage}x</span>
              </div>
              <input
                type="range"
                min="1"
                max="50"
                value={leverage}
                onChange={(e) => setLeverage(parseInt(e.target.value, 10))}
                className="w-full accent-emerald-500"
              />
            </div>

            {posResult.error && (
              <div className="p-3 bg-red-950/40 border border-red-900/60 rounded-lg text-xs text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                <span>{posResult.error}</span>
              </div>
            )}
          </div>

          {/* Right Results */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Position Size</span>
                <div className="text-base font-bold font-mono text-emerald-400 mt-1">
                  {fmt(posResult.positionSizeUsd, 0)}
                </div>
                <span className="text-[10px] font-mono text-zinc-500 block mt-0.5">
                  {fmtToken(posResult.positionSizeTokens)} tokens
                </span>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Required Margin</span>
                <div className="text-base font-bold font-mono text-zinc-100 mt-1">
                  {fmt(posResult.requiredMargin)}
                </div>
                <span className="text-[10px] font-mono text-zinc-500 block mt-0.5">
                  @ {leverage}x leverage
                </span>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Est. Liquidation</span>
                <div className="text-base font-bold font-mono text-red-400 mt-1">
                  {leverage === 1 && direction === 'long' ? 'None (1x)' : fmt(posResult.estimatedLiquidationPrice)}
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                <span className="text-[10px] text-zinc-400 uppercase tracking-wider block">Risk / Reward</span>
                <div className="text-base font-bold font-mono text-sky-400 mt-1">
                  1 : {posResult.riskRewardRatio.toFixed(2)}
                </div>
              </div>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <span className="text-zinc-400 block">Max Capital at Risk</span>
                <span className="font-mono text-base font-bold text-red-400 mt-0.5 block">
                  -{fmt(posResult.maxRiskAmount)}
                </span>
              </div>
              <div>
                <span className="text-zinc-400 block">Stop-Loss Distance</span>
                <span className="font-mono text-base font-bold text-zinc-100 mt-0.5 block">
                  {posResult.stopDistancePercent.toFixed(2)}%
                </span>
              </div>
              <div>
                <span className="text-zinc-400 block">Target Take-Profit Gain</span>
                <span className="font-mono text-base font-bold text-emerald-400 mt-0.5 block">
                  +{fmt(posResult.potentialProfit)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
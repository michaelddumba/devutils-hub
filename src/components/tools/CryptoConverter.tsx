import React, { useState } from 'react';
import { Coins, Copy, Check } from 'lucide-react';
import { shiftDecimals, multiplyDecimals } from '@/utils/crypto';

const CHAINS = {
  ethereum: { name: 'Ethereum', base: 'Wei', mid: 'Gwei', top: 'ETH', baseToMid: 9, baseToTop: 18 },
  solana: { name: 'Solana', base: 'Lamport', mid: 'Micro-SOL', top: 'SOL', baseToMid: 3, baseToTop: 9 },
  bitcoin: { name: 'Bitcoin', base: 'Satoshi', mid: 'Bits', top: 'BTC', baseToMid: 2, baseToTop: 8 }
};

export default function CryptoConverter() {
  const [selectedChain, setSelectedChain] = useState<'ethereum' | 'solana' | 'bitcoin'>('ethereum');
  const [baseValue, setBaseValue] = useState('1000000000000000000'); // 1 full coin in base units
  const [copiedUnit, setCopiedUnit] = useState<string | null>(null);

  const chain = CHAINS[selectedChain];

  const midValue = shiftDecimals(baseValue, chain.baseToMid);
  const topValue = shiftDecimals(baseValue, chain.baseToTop);

  const handleCopy = (val: string, unit: string) => {
    navigator.clipboard.writeText(val);
    setCopiedUnit(unit);
    setTimeout(() => setCopiedUnit(null), 1500);
  };

  const setFromTop = (topAmt: string) => {
    setBaseValue(multiplyDecimals(topAmt, chain.baseToTop));
  };

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 w-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 mb-5 border-b border-zinc-800 gap-3">
        <div className="flex items-center gap-2.5">
          <Coins className="w-5 h-5 text-emerald-400" />
          <h2 className="text-sm font-semibold text-zinc-100">Exact Web3 Gas & Denomination Converter</h2>
        </div>
        <div className="flex gap-1.5 bg-zinc-950 p-1 border border-zinc-800 rounded-lg">
          {(Object.keys(CHAINS) as Array<keyof typeof CHAINS>).map((key) => (
            <button
              key={key}
              onClick={() => {
                setSelectedChain(key);
                setBaseValue('1000000000');
              }}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                selectedChain === key
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {CHAINS[key].name}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800 flex flex-col justify-between">
          <div className="flex justify-between items-center mb-2">
            <span className="text-[10px] font-semibold text-zinc-400 uppercase tracking-wider">{chain.base} (Base)</span>
            <button onClick={() => handleCopy(baseValue, 'base')} className="text-zinc-500 hover:text-zinc-300">
              {copiedUnit === 'base' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
          <input
            type="text"
            value={baseValue}
            onChange={(e) => setBaseValue(e.target.value.replace(/[^\d]/g, ''))}
            className="w-full bg-transparent font-mono text-xs text-zinc-100 focus:outline-none"
            placeholder="0"
          />
        </div>

        <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800 flex flex-col justify-between">
          <div className="flex justify-between items-center mb-2">
            <span className="text-[10px] font-semibold text-sky-400 uppercase tracking-wider">{chain.mid} (Gas Units)</span>
            <button onClick={() => handleCopy(midValue, 'mid')} className="text-zinc-500 hover:text-zinc-300">
              {copiedUnit === 'mid' ? <Check className="w-3.5 h-3.5 text-sky-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
          <div className="font-mono text-xs text-sky-300 truncate">{midValue}</div>
        </div>

        <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800 flex flex-col justify-between">
          <div className="flex justify-between items-center mb-2">
            <span className="text-[10px] font-semibold text-emerald-400 uppercase tracking-wider">{chain.top} (Full Coin)</span>
            <button onClick={() => handleCopy(topValue, 'top')} className="text-zinc-500 hover:text-zinc-300">
              {copiedUnit === 'top' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
          <div className="font-mono text-xs text-emerald-300 truncate">{topValue}</div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2 text-xs">
        <span className="text-zinc-500 text-[11px] self-center">Presets:</span>
        {[
          { label: '0.1 ' + chain.top, val: '0.1' },
          { label: '1.0 ' + chain.top, val: '1.0' },
          { label: '10.0 ' + chain.top, val: '10.0' }
        ].map((p) => (
          <button
            key={p.label}
            onClick={() => setFromTop(p.val)}
            className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded text-xs font-mono transition-colors"
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}
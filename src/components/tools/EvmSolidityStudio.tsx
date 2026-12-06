import React, { useState, useMemo, useEffect } from 'react';
import {
  Code2,
  Binary,
  Hash,
  ShieldCheck,
  Copy,
  Check,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Sparkles
} from 'lucide-react';
import {
  ABI_PRESETS,
  parseSoliditySignature,
  encodeSolidityCalldata,
  decodeSolidityCalldata,
  computeKeccakAnalysis,
  inspectEvmAddresses
} from '@/utils/evmToolkit';

type EvmTab = 'encode' | 'decode' | 'keccak' | 'checksum';

const SAMPLE_DECODE_SIG = 'function transfer(address to, uint256 amount)';
const SAMPLE_DECODE_DATA =
  '0xa9059cbb00000000000000000000000071c7656ec7ab88b098defb751b7401b5f6d8976f0000000000000000000000000000000000000000000000000de0b6b3a7640000';

const SAMPLE_ADDRESSES = `0x71C7656EC7ab88b098defB751B7401B5f6d8976F
0xdac17f958d2ee523a2206206994597c13d831ec7
0xA0b86991c6218b36c1d19d4a2e9eb0ce3606eb48`;

export default function EvmSolidityStudio() {
  const [activeTab, setActiveTab] = useState<EvmTab>('encode');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // --- TAB 1: ABI ENCODER STATE ---
  const [encodeMode, setEncodeMode] = useState<'function' | 'constructor'>('function');
  const [selectedPreset, setSelectedPreset] = useState<string>(ABI_PRESETS[0].id);
  const [signatureInput, setSignatureInput] = useState<string>(ABI_PRESETS[0].signature);
  const [argValues, setArgValues] = useState<string[]>(ABI_PRESETS[0].sampleArgs);

  // --- TAB 2: ABI DECODER STATE ---
  const [decodeAbiInput, setDecodeAbiInput] = useState<string>(SAMPLE_DECODE_SIG);
  const [decodeHexInput, setDecodeHexInput] = useState<string>(SAMPLE_DECODE_DATA);

  // --- TAB 3: KECCAK-256 & SELECTOR STATE ---
  const [keccakFormat, setKeccakFormat] = useState<'utf8' | 'hex'>('utf8');
  const [keccakText, setKeccakText] = useState<string>('Transfer(address,address,uint256)');

  // --- TAB 4: EIP-55 CHECKSUM STATE ---
  const [addressBatchInput, setAddressBatchInput] = useState<string>(SAMPLE_ADDRESSES);

  const copyText = (text: string, key: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  // Parse signature dynamically to generate typed argument fields
  const parsedSig = useMemo(
    () => parseSoliditySignature(encodeMode, signatureInput),
    [encodeMode, signatureInput]
  );

  // Keep argValues array aligned with parsed parameter count
  useEffect(() => {
    if (parsedSig.error) return;
    setArgValues((prev) => {
      if (prev.length === parsedSig.inputs.length) return prev;
      return parsedSig.inputs.map((_, idx) => prev[idx] ?? '');
    });
  }, [parsedSig.inputs.length, parsedSig.error]);

  const encodedOutput = useMemo(
    () => encodeSolidityCalldata(encodeMode, signatureInput, argValues),
    [encodeMode, signatureInput, argValues]
  );

  const decodedOutput = useMemo(
    () => decodeSolidityCalldata(decodeAbiInput, decodeHexInput),
    [decodeAbiInput, decodeHexInput]
  );

  const keccakOutput = useMemo(
    () => computeKeccakAnalysis(keccakText, keccakFormat),
    [keccakText, keccakFormat]
  );

  const addressRows = useMemo(
    () => inspectEvmAddresses(addressBatchInput),
    [addressBatchInput]
  );

  const applyPreset = (presetId: string) => {
    setSelectedPreset(presetId);
    const preset = ABI_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setEncodeMode(preset.mode);
    setSignatureInput(preset.signature);
    setArgValues([...preset.sampleArgs]);
  };

  return (
    <div className="flex flex-col gap-5 w-full">
      {/* Top Sub-Tool Switcher */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2 flex flex-wrap gap-1.5">
        {[
          { id: 'encode', label: 'ABI Calldata Encoder', icon: Code2 },
          { id: 'decode', label: 'ABI Calldata Decoder', icon: Binary },
          { id: 'keccak', label: 'Keccak-256 & 4-Byte Selector', icon: Hash },
          { id: 'checksum', label: 'EIP-55 Checksum Validator', icon: ShieldCheck }
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as EvmTab)}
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

      {/* TAB 1: ABI CALLDATA & CONSTRUCTOR ENCODER */}
      {activeTab === 'encode' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Signature & Dynamic Parameter Inputs */}
          <div className="lg:col-span-6 bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
              <div className="flex bg-zinc-950 border border-zinc-800 rounded-lg p-0.5 text-[11px]">
                <button
                  onClick={() => {
                    setEncodeMode('function');
                    if (encodeMode === 'constructor') {
                      applyPreset('erc20-transfer');
                    }
                  }}
                  className={`px-2.5 py-1 rounded font-semibold ${
                    encodeMode === 'function' ? 'bg-zinc-800 text-emerald-400' : 'text-zinc-400'
                  }`}
                >
                  Function Call
                </button>
                <button
                  onClick={() => applyPreset('erc20-constructor')}
                  className={`px-2.5 py-1 rounded font-semibold ${
                    encodeMode === 'constructor' ? 'bg-zinc-800 text-emerald-400' : 'text-zinc-400'
                  }`}
                >
                  Constructor Args
                </button>
              </div>

              <select
                value={selectedPreset}
                onChange={(e) => applyPreset(e.target.value)}
                className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1 text-xs text-zinc-200 focus:outline-none"
              >
                {ABI_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
                <option value="custom">Custom Signature</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-200 block">
                {encodeMode === 'function'
                  ? 'Solidity Function Signature'
                  : 'Constructor Parameter Types'}
              </label>
              <input
                type="text"
                value={signatureInput}
                onChange={(e) => {
                  setSelectedPreset('custom');
                  setSignatureInput(e.target.value);
                }}
                placeholder={
                  encodeMode === 'function'
                    ? 'function transfer(address to, uint256 amount)'
                    : 'address initialOwner, uint256 maxSupply'
                }
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-emerald-300 focus:border-emerald-500/50 focus:outline-none"
              />
            </div>

            {/* Dynamic Parameter Fields */}
            {!parsedSig.error && (
              <div className="space-y-3 pt-2 border-t border-zinc-800/80">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 block">
                  Arguments ({parsedSig.inputs.length})
                </span>

                {parsedSig.inputs.length === 0 ? (
                  <p className="text-xs text-zinc-500 italic">No input parameters required.</p>
                ) : (
                  <div className="space-y-2.5">
                    {parsedSig.inputs.map((param, idx) => (
                      <div key={idx} className="bg-zinc-950 border border-zinc-800 rounded-xl p-2.5 space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-mono font-semibold text-zinc-200">
                            {param.name || `arg${idx}`}
                          </span>
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-900 text-sky-400 border border-zinc-800">
                            {param.type}
                          </span>
                        </div>
                        <input
                          type="text"
                          value={argValues[idx] ?? ''}
                          onChange={(e) => {
                            const next = [...argValues];
                            next[idx] = e.target.value;
                            setArgValues(next);
                          }}
                          placeholder={
                            param.type.endsWith(']')
                              ? '["0x...", "0x..."]'
                              : param.type === 'address'
                              ? '0x...'
                              : param.type === 'bool'
                              ? 'true or false'
                              : 'Enter value...'
                          }
                          className="w-full bg-zinc-900/70 border border-zinc-800/80 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-100 focus:border-emerald-500/50 focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {encodedOutput.error && (
              <div className="p-3 bg-red-950/40 border border-red-900/60 rounded-xl text-xs text-red-300 flex items-center gap-2 font-mono">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                <span>{encodedOutput.error}</span>
              </div>
            )}
          </div>

          {/* Right: Encoded Hex Calldata & 32-Byte Word Inspector */}
          <div className="lg:col-span-6 flex flex-col gap-4">
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <span className="text-xs font-semibold text-zinc-200">ABI Encoded Hex Output</span>
                <button
                  onClick={() => copyText(encodedOutput.calldata, 'calldata')}
                  disabled={!encodedOutput.calldata}
                  className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors"
                >
                  {copiedKey === 'calldata' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'calldata' ? 'Copied' : 'Copy Calldata'}</span>
                </button>
              </div>

              {encodedOutput.selector && (
                <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5">
                  <div>
                    <span className="text-[10px] text-zinc-500 uppercase block">4-Byte Function Selector</span>
                    <span className="font-mono text-xs font-bold text-amber-400">{encodedOutput.selector}</span>
                  </div>
                  <button
                    onClick={() => copyText(encodedOutput.selector || '', 'sel')}
                    className="p-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 rounded-lg"
                  >
                    {copiedKey === 'sel' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}

              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 block mb-1.5">
                  Full Hex Payload ({encodedOutput.calldata ? (encodedOutput.calldata.length - 2) / 2 : 0} bytes)
                </span>
                <pre className="w-full max-h-36 overflow-auto bg-zinc-950 border border-zinc-800 rounded-xl p-3 font-mono text-xs text-emerald-300 whitespace-pre-wrap break-all leading-relaxed">
                  {encodedOutput.calldata || <span className="text-zinc-600 italic">Waiting for valid parameters...</span>}
                </pre>
              </div>

              {/* 32-Byte ABI Word Breakdown */}
              {encodedOutput.words.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 block">
                    32-Byte ABI Word Layout ({encodedOutput.words.length} words)
                  </span>
                  <div className="max-h-52 overflow-y-auto bg-zinc-950 border border-zinc-800 rounded-xl divide-y divide-zinc-900 font-mono text-[11px]">
                    {encodedOutput.words.map((word, idx) => (
                      <div key={idx} className="px-3 py-1.5 flex items-center gap-3 hover:bg-zinc-900/50">
                        <span className="text-zinc-500 select-none w-12 shrink-0">
                          [0x{(idx * 32).toString(16).padStart(2, '0')}]
                        </span>
                        <span className="text-zinc-300 break-all">{word}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ABI CALLDATA DECODER */}
      {activeTab === 'decode' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Inputs */}
          <div className="lg:col-span-6 bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-200 block">
                Function Signature, Parameter List, or JSON ABI
              </label>
              <textarea
                value={decodeAbiInput}
                onChange={(e) => setDecodeAbiInput(e.target.value)}
                rows={4}
                placeholder='function transfer(address to, uint256 amount) OR [{"type":"function","name":"transfer",...}]'
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs font-mono text-zinc-100 focus:border-emerald-500/50 focus:outline-none resize-y"
                spellCheck="false"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-200 block">Raw Transaction Input / Hex Calldata</label>
              <textarea
                value={decodeHexInput}
                onChange={(e) => setDecodeHexInput(e.target.value)}
                rows={5}
                placeholder="0xa9059cbb000000000000000000000000..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs font-mono text-emerald-300 focus:border-emerald-500/50 focus:outline-none resize-y"
                spellCheck="false"
              />
            </div>

            {decodedOutput.error && (
              <div className="p-3 bg-red-950/40 border border-red-900/60 rounded-xl text-xs text-red-300 flex items-center gap-2 font-mono">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                <span>{decodedOutput.error}</span>
              </div>
            )}
          </div>

          {/* Right Decoded Parameters */}
          <div className="lg:col-span-6 bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div>
                <span className="text-xs font-semibold text-zinc-200 block">
                  {decodedOutput.functionName || 'Decoded Arguments'}
                </span>
                {decodedOutput.selector && (
                  <span className="text-[11px] font-mono text-amber-400">
                    Selector: {decodedOutput.selector}
                  </span>
                )}
              </div>

              <button
                onClick={() =>
                  copyText(
                    JSON.stringify(decodedOutput.params, null, 2),
                    'decoded-json'
                  )
                }
                disabled={decodedOutput.params.length === 0}
                className="px-3 py-1 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-200 text-xs rounded-lg flex items-center gap-1.5"
              >
                {copiedKey === 'decoded-json' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'decoded-json' ? 'Copied' : 'Copy JSON'}</span>
              </button>
            </div>

            {decodedOutput.params.length === 0 ? (
              <div className="p-10 bg-zinc-950/60 border border-zinc-800 rounded-xl text-center text-xs text-zinc-500 italic">
                Provide a matching ABI signature and 0x calldata on the left to inspect decoded values.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
                {decodedOutput.params.map((row) => (
                  <div
                    key={row.index}
                    className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono text-zinc-500">#{row.index}</span>
                        <span className="font-mono font-semibold text-zinc-100">{row.name}</span>
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-sky-400">
                          {row.type}
                        </span>
                      </div>
                      <button
                        onClick={() => copyText(row.value, `param-${row.index}`)}
                        className="text-zinc-400 hover:text-emerald-400 p-1"
                        title="Copy value"
                      >
                        {copiedKey === `param-${row.index}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    <pre className="font-mono text-xs text-emerald-300 whitespace-pre-wrap break-all bg-zinc-900/60 p-2 rounded-lg">
                      {row.value}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: KECCAK-256 & 4-BYTE SELECTOR GENERATOR */}
      {activeTab === 'keccak' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Input */}
          <div className="lg:col-span-5 bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <span className="text-xs font-semibold text-zinc-200">Input Data / Signature</span>
              <div className="flex bg-zinc-950 border border-zinc-800 rounded-lg p-0.5 text-[11px]">
                <button
                  onClick={() => setKeccakFormat('utf8')}
                  className={`px-2.5 py-1 rounded font-semibold ${
                    keccakFormat === 'utf8' ? 'bg-zinc-800 text-emerald-400' : 'text-zinc-400'
                  }`}
                >
                  UTF-8 / Signature
                </button>
                <button
                  onClick={() => setKeccakFormat('hex')}
                  className={`px-2.5 py-1 rounded font-semibold ${
                    keccakFormat === 'hex' ? 'bg-zinc-800 text-emerald-400' : 'text-zinc-400'
                  }`}
                >
                  Hex Bytes (0x)
                </button>
              </div>
            </div>

            <textarea
              value={keccakText}
              onChange={(e) => setKeccakText(e.target.value)}
              rows={5}
              placeholder={
                keccakFormat === 'utf8'
                  ? 'Transfer(address,address,uint256)'
                  : '0xdeadbeef...'
              }
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs font-mono text-zinc-100 focus:border-emerald-500/50 focus:outline-none resize-none"
              spellCheck="false"
            />

            <div className="flex flex-wrap gap-1.5">
              {[
                'Transfer(address,address,uint256)',
                'Approval(address,address,uint256)',
                'eip1967.proxy.implementation',
                'eip1967.proxy.admin'
              ].map((preset) => (
                <button
                  key={preset}
                  onClick={() => {
                    setKeccakFormat('utf8');
                    setKeccakText(preset);
                  }}
                  className="px-2 py-1 bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 rounded-lg font-mono text-[10px] text-zinc-300 transition-colors"
                >
                  {preset}
                </button>
              ))}
            </div>

            {keccakOutput.error && (
              <div className="p-3 bg-red-950/40 border border-red-900/60 rounded-xl text-xs text-red-300 flex items-center gap-2 font-mono">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                <span>{keccakOutput.error}</span>
              </div>
            )}
          </div>

          {/* Right Hashes */}
          <div className="lg:col-span-7 bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-3.5">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-400" />
                <span>Solidity &amp; EVM Cryptographic Digests</span>
              </span>
              <span className="text-[11px] font-mono text-zinc-500">
                Input: {keccakOutput.byteLength} bytes
              </span>
            </div>

            {[
              {
                id: 'full',
                label: 'Keccak-256 Digest (32 Bytes / Event Topic0)',
                value: keccakOutput.eventTopic0,
                color: 'text-emerald-400'
              },
              {
                id: 'selector',
                label: 'Solidity 4-Byte Function Selector (bytes4)',
                value: keccakOutput.functionSelector,
                color: 'text-amber-400'
              },
              {
                id: 'eip1967',
                label: 'EIP-1967 Storage Slot (uint256(keccak256) - 1)',
                value: keccakOutput.eip1967Slot,
                color: 'text-sky-400'
              }
            ].map((item) => (
              <div
                key={item.id}
                className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 block">
                    {item.label}
                  </span>
                  <div className={`font-mono text-xs break-all ${item.color}`}>
                    {item.value || '—'}
                  </div>
                </div>
                <button
                  onClick={() => copyText(item.value, item.id)}
                  disabled={!item.value}
                  className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 text-zinc-200 text-xs rounded-lg flex items-center gap-1 shrink-0"
                >
                  {copiedKey === item.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedKey === item.id ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: EIP-55 CHECKSUM ADDRESS CONVERTER */}
      {activeTab === 'checksum' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Batch Input */}
          <div className="lg:col-span-5 bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-3">
            <div className="border-b border-zinc-800 pb-3">
              <span className="text-xs font-semibold text-zinc-200 block">
                Paste EVM Addresses (One Per Line or Comma-Separated)
              </span>
              <span className="text-[11px] text-zinc-400">
                Validates EIP-55 mixed-case checksums and generates 32-byte ABI words.
              </span>
            </div>

            <textarea
              value={addressBatchInput}
              onChange={(e) => setAddressBatchInput(e.target.value)}
              rows={8}
              placeholder="0x71C7656EC7ab88b098defB751B7401B5f6d8976F"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs font-mono text-zinc-100 focus:border-emerald-500/50 focus:outline-none resize-none leading-relaxed"
              spellCheck="false"
            />
          </div>

          {/* Right Inspection Results */}
          <div className="lg:col-span-7 bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <span className="text-xs font-semibold text-zinc-200">
                Checksum Inspection ({addressRows.length})
              </span>
              <button
                onClick={() =>
                  copyText(
                    addressRows
                      .filter((r) => r.isValid)
                      .map((r) => r.checksummed)
                      .join('\n'),
                    'all-checksum'
                  )
                }
                disabled={!addressRows.some((r) => r.isValid)}
                className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-200 text-xs rounded-lg flex items-center gap-1.5"
              >
                {copiedKey === 'all-checksum' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'all-checksum' ? 'Copied All' : 'Copy All Valid'}</span>
              </button>
            </div>

            {addressRows.length === 0 ? (
              <div className="p-10 bg-zinc-950/60 border border-zinc-800 rounded-xl text-center text-xs text-zinc-500 italic">
                Enter one or more 0x Ethereum / Polygon / Arbitrum / Base addresses to inspect.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {addressRows.map((row, idx) => (
                  <div
                    key={idx}
                    className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {row.status === 'valid-checksum' && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-950 border border-emerald-800 text-emerald-400 flex items-center gap-1 font-medium">
                          <CheckCircle2 className="w-3 h-3" /> Valid EIP-55 Checksum
                        </span>
                      )}
                      {row.status === 'unchecksummed' && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-sky-950 border border-sky-800 text-sky-300 flex items-center gap-1 font-medium">
                          <AlertTriangle className="w-3 h-3" /> Unchecksummed (Converted Below)
                        </span>
                      )}
                      {row.status === 'invalid-checksum' && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-950 border border-amber-800 text-amber-300 flex items-center gap-1 font-medium">
                          <AlertTriangle className="w-3 h-3" /> Invalid Mixed-Case Checksum (Fixed Below)
                        </span>
                      )}
                      {row.status === 'invalid-format' && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-red-950 border border-red-800 text-red-400 flex items-center gap-1 font-medium">
                          <AlertCircle className="w-3 h-3" /> Invalid EVM Address Length/Hex
                        </span>
                      )}

                      {row.isValid && (
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => copyText(row.checksummed, `eip55-${idx}`)}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold rounded-lg flex items-center gap-1"
                          >
                            {copiedKey === `eip55-${idx}` ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>EIP-55</span>
                          </button>
                          <button
                            onClick={() => copyText(row.abiWord32, `pad32-${idx}`)}
                            className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] rounded-lg flex items-center gap-1"
                            title="Copy 32-byte ABI padded hex"
                          >
                            {copiedKey === `pad32-${idx}` ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>32-Byte</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {row.isValid ? (
                      <div className="space-y-1 font-mono text-xs">
                        <div className="text-emerald-300 break-all">{row.checksummed}</div>
                        <div className="text-[10px] text-zinc-500 break-all">
                          ABI Word: {row.abiWord32}
                        </div>
                      </div>
                    ) : (
                      <div className="font-mono text-xs text-red-300 break-all">{row.raw}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
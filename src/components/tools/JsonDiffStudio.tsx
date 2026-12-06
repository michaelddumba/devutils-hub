import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  GitCompare,
  FileJson,
  ArrowDownAZ,
  Copy,
  Check,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Columns,
  AlignJustify,
  EyeOff,
  Eye,
  Upload,
  Wand2,
  Minimize2,
  ArrowLeftRight
} from 'lucide-react';
import type {
  DiffLine,
  DiffStats,
  DiffWorkerRequest,
  DiffWorkerResponse
} from '@/workers/jsonDiffWorker';

const SAMPLE_LEFT = `{
  "service": "payment-gateway",
  "version": "2.4.0",
  "environment": "staging",
  "features": {
    "webhooks": true,
    "instant_payouts": false,
    "retry_limit": 3
  },
  "regions": ["us-east-1", "eu-west-1"]
}`;

const SAMPLE_RIGHT = `{
  "environment": "production",
  "service": "payment-gateway",
  "version": "2.5.0",
  "regions": ["us-east-1", "eu-west-1", "af-south-1"],
  "features": {
    "retry_limit": 5,
    "webhooks": true,
    "instant_payouts": true
  }
}`;

export default function JsonDiffStudio() {
  const [studioMode, setStudioMode] = useState<'diff' | 'formatter'>('diff');
  const [viewLayout, setViewLayout] = useState<'split' | 'unified'>('split');

  // Inputs
  const [leftInput, setLeftInput] = useState<string>(SAMPLE_LEFT);
  const [rightInput, setRightInput] = useState<string>(SAMPLE_RIGHT);
  const [singleInput, setSingleInput] = useState<string>(SAMPLE_LEFT);

  // Options
  const [sortKeys, setSortKeys] = useState<boolean>(true);
  const [indent, setIndent] = useState<number>(2);
  const [minifySingle, setMinifySingle] = useState<boolean>(false);
  const [hideUnchanged, setHideUnchanged] = useState<boolean>(false);

  // Worker Output State
  const [diffLines, setDiffLines] = useState<DiffLine[]>([]);
  const [diffStats, setDiffStats] = useState<DiffStats | null>(null);
  const [singleOutput, setSingleOutput] = useState<string>('');
  const [leftError, setLeftError] = useState<string | null>(null);
  const [rightError, setRightError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef<number>(0);

  // Initialize Dedicated Web Worker
  useEffect(() => {
    const worker = new Worker(new URL('../../workers/jsonDiffWorker.ts', import.meta.url), {
      type: 'module'
    });

    worker.onmessage = (e: MessageEvent<DiffWorkerResponse>) => {
      const data = e.data;
      if (data.id !== requestIdRef.current) return; // Ignore stale responses

      setLeftError(data.leftError);
      setRightError(data.rightError);

      if (data.action === 'format') {
        setSingleOutput(data.formattedSingle ?? '');
      } else {
        setDiffLines(data.lines ?? []);
        setDiffStats(data.stats ?? null);
      }
    };

    workerRef.current = worker;
    return () => worker.terminate();
  }, []);

  // Debounced Worker Dispatch
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!workerRef.current) return;
      const nextId = ++requestIdRef.current;

      const payload: DiffWorkerRequest =
        studioMode === 'diff'
          ? {
              id: nextId,
              action: 'diff',
              leftText: leftInput,
              rightText: rightInput,
              sortKeys,
              indent
            }
          : {
              id: nextId,
              action: 'format',
              leftText: singleInput,
              sortKeys,
              indent,
              minify: minifySingle
            };

      workerRef.current.postMessage(payload);
    }, 120);

    return () => clearTimeout(timer);
  }, [studioMode, leftInput, rightInput, singleInput, sortKeys, indent, minifySingle]);

  const handleCopy = (text: string, key: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const formatPaneInPlace = (side: 'left' | 'right') => {
    const target = side === 'left' ? leftInput : rightInput;
    try {
      const parsed = JSON.parse(target);
      const formatted = JSON.stringify(parsed, null, indent);
      if (side === 'left') setLeftInput(formatted);
      else setRightInput(formatted);
    } catch {
      // Error banner already highlights syntax issue
    }
  };

  const handleFileDrop = (e: React.DragEvent<HTMLTextAreaElement>, target: 'left' | 'right' | 'single') => {
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    e.preventDefault();
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = ev.target?.result;
      if (typeof content === 'string') {
        if (target === 'left') setLeftInput(content);
        if (target === 'right') setRightInput(content);
        if (target === 'single') setSingleInput(content);
      }
    };
    reader.readAsText(file);
  };

  const displayedLines = useMemo(() => {
    if (!hideUnchanged) return diffLines;
    return diffLines.filter((l) => l.type !== 'equal');
  }, [diffLines, hideUnchanged]);

  // Build aligned rows for Split Side-by-Side view
  const splitRows = useMemo(() => {
    const rows: Array<{ left: DiffLine | null; right: DiffLine | null }> = [];
    let i = 0;

    while (i < displayedLines.length) {
      const curr = displayedLines[i];
      if (curr.type === 'equal') {
        rows.push({ left: curr, right: curr });
        i++;
      } else if (curr.type === 'remove') {
        // Pair consecutive remove + add blocks side-by-side
        const removes: DiffLine[] = [];
        const adds: DiffLine[] = [];
        while (i < displayedLines.length && displayedLines[i].type === 'remove') {
          removes.push(displayedLines[i]);
          i++;
        }
        while (i < displayedLines.length && displayedLines[i].type === 'add') {
          adds.push(displayedLines[i]);
          i++;
        }
        const maxLen = Math.max(removes.length, adds.length);
        for (let k = 0; k < maxLen; k++) {
          rows.push({
            left: removes[k] ?? null,
            right: adds[k] ?? null
          });
        }
      } else {
        rows.push({ left: null, right: curr });
        i++;
      }
    }
    return rows;
  }, [displayedLines]);

  const exportUnifiedPatch = () => {
    return diffLines
      .map((l) => {
        const prefix = l.type === 'add' ? '+ ' : l.type === 'remove' ? '- ' : '  ';
        return `${prefix}${l.content}`;
      })
      .join('\n');
  };

  return (
    <div className="flex flex-col gap-5 w-full">
      {/* Top Toolbar */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        {/* Studio Mode Tabs */}
        <div className="flex items-center gap-1.5 bg-zinc-950 p-1 rounded-lg border border-zinc-800">
          <button
            onClick={() => setStudioMode('diff')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              studioMode === 'diff'
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <GitCompare className="w-3.5 h-3.5" />
            <span>Visual JSON Diff</span>
          </button>
          <button
            onClick={() => setStudioMode('formatter')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              studioMode === 'formatter'
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <FileJson className="w-3.5 h-3.5" />
            <span>Formatter & Validator</span>
          </button>
        </div>

        {/* Normalization & View Controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            onClick={() => setSortKeys((prev) => !prev)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border transition-colors ${
              sortKeys
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-300 font-medium'
                : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
            title="Sort object keys alphabetically before comparing or formatting"
          >
            <ArrowDownAZ className="w-3.5 h-3.5" />
            <span>Sort Keys: {sortKeys ? 'ON' : 'OFF'}</span>
          </button>

          <div className="flex items-center bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1">
            <span className="text-[11px] text-zinc-500 mr-1.5">Indent:</span>
            {[2, 4].map((sp) => (
              <button
                key={sp}
                onClick={() => {
                  setIndent(sp);
                  setMinifySingle(false);
                }}
                className={`px-1.5 py-0.5 text-[11px] rounded font-mono ${
                  !minifySingle && indent === sp
                    ? 'bg-emerald-500/20 text-emerald-400 font-bold'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {sp}s
              </button>
            ))}
          </div>

          {studioMode === 'diff' && (
            <>
              <button
                onClick={() => {
                  const temp = leftInput;
                  setLeftInput(rightInput);
                  setRightInput(temp);
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 rounded-lg text-zinc-300 transition-colors"
                title="Swap Left and Right JSON"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Swap</span>
              </button>

              <button
                onClick={() => setHideUnchanged((prev) => !prev)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border transition-colors ${
                  hideUnchanged
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {hideUnchanged ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>{hideUnchanged ? 'Show All Lines' : 'Only Changes'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* MODE 1: VISUAL JSON DIFF */}
      {studioMode === 'diff' ? (
        <>
          {/* Input Editors */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Left JSON */}
            <div className="flex flex-col rounded-xl bg-zinc-900 border border-zinc-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-zinc-950/70 border-b border-zinc-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-red-400"></span>
                  <span className="text-xs font-semibold text-zinc-200">Original JSON (Left)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => formatPaneInPlace('left')}
                    className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] rounded flex items-center gap-1 transition-colors"
                  >
                    <Wand2 className="w-3 h-3" /> Format
                  </button>
                  <button
                    onClick={() => setLeftInput('')}
                    className="p-1 text-zinc-400 hover:text-red-400 rounded transition-colors"
                    title="Clear Left JSON"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <textarea
                value={leftInput}
                onChange={(e) => setLeftInput(e.target.value)}
                onDrop={(e) => handleFileDrop(e, 'left')}
                placeholder="Paste or drag & drop original .json file here..."
                className="w-full h-56 bg-zinc-950/30 p-3 font-mono text-xs text-zinc-200 resize-y focus:outline-none leading-relaxed"
                spellCheck="false"
              />
              {leftError && (
                <div className="px-3.5 py-2 bg-red-950/50 border-t border-red-900/60 text-red-400 text-xs flex items-center gap-2 font-mono">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span className="truncate">{leftError}</span>
                </div>
              )}
            </div>

            {/* Right JSON */}
            <div className="flex flex-col rounded-xl bg-zinc-900 border border-zinc-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-zinc-950/70 border-b border-zinc-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                  <span className="text-xs font-semibold text-zinc-200">Modified JSON (Right)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => formatPaneInPlace('right')}
                    className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] rounded flex items-center gap-1 transition-colors"
                  >
                    <Wand2 className="w-3 h-3" /> Format
                  </button>
                  <button
                    onClick={() => setRightInput('')}
                    className="p-1 text-zinc-400 hover:text-red-400 rounded transition-colors"
                    title="Clear Right JSON"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <textarea
                value={rightInput}
                onChange={(e) => setRightInput(e.target.value)}
                onDrop={(e) => handleFileDrop(e, 'right')}
                placeholder="Paste or drag & drop modified .json file here..."
                className="w-full h-56 bg-zinc-950/30 p-3 font-mono text-xs text-zinc-200 resize-y focus:outline-none leading-relaxed"
                spellCheck="false"
              />
              {rightError && (
                <div className="px-3.5 py-2 bg-red-950/50 border-t border-red-900/60 text-red-400 text-xs flex items-center gap-2 font-mono">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span className="truncate">{rightError}</span>
                </div>
              )}
            </div>
          </div>

          {/* Visual Diff Output Stage */}
          <div className="rounded-xl bg-zinc-900 border border-zinc-800 overflow-hidden shadow-lg">
            {/* Diff Status Header */}
            <div className="px-4 py-3 bg-zinc-950/80 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <span className="font-semibold text-zinc-200">Structural Comparison:</span>
                {diffStats && !leftError && !rightError ? (
                  diffStats.isSemanticallyEqual ? (
                    <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-800/80 text-emerald-400 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Identical JSON ({diffStats.unchanged} lines)</span>
                    </span>
                  ) : (
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span className="px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-800/70 text-emerald-400">
                        +{diffStats.added} added
                      </span>
                      <span className="px-2 py-0.5 rounded bg-red-950/80 border border-red-800/70 text-red-400">
                        -{diffStats.removed} removed
                      </span>
                      <span className="text-zinc-500">{diffStats.unchanged} unchanged</span>
                    </div>
                  )
                ) : (
                  <span className="text-amber-400 text-[11px]">Fix JSON syntax errors above to compare structures</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {/* Split vs Unified Toggle */}
                <div className="flex bg-zinc-900 border border-zinc-800 rounded-lg p-0.5">
                  <button
                    onClick={() => setViewLayout('split')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                      viewLayout === 'split'
                        ? 'bg-zinc-800 text-emerald-400'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Columns className="w-3 h-3" /> Split
                  </button>
                  <button
                    onClick={() => setViewLayout('unified')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                      viewLayout === 'unified'
                        ? 'bg-zinc-800 text-emerald-400'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <AlignJustify className="w-3 h-3" /> Unified
                  </button>
                </div>

                <button
                  onClick={() => handleCopy(exportUnifiedPatch(), 'patch')}
                  disabled={diffLines.length === 0}
                  className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-200 text-xs rounded-lg flex items-center gap-1 transition-colors"
                >
                  {copiedKey === 'patch' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'patch' ? 'Copied' : 'Copy Diff'}</span>
                </button>
              </div>
            </div>

            {/* Diff Table Viewport */}
            <div className="max-h-[520px] overflow-auto bg-zinc-950/60 font-mono text-xs">
              {displayedLines.length === 0 ? (
                <div className="p-8 text-center text-zinc-500 italic">
                  {diffStats?.isSemanticallyEqual && hideUnchanged
                    ? 'No differences found — both JSON objects are structurally identical.'
                    : 'Enter JSON on both sides to view structural diff.'}
                </div>
              ) : viewLayout === 'split' ? (
                <table className="w-full border-collapse table-fixed">
                  <tbody>
                    {splitRows.map((row, idx) => (
                      <tr key={idx} className="border-b border-zinc-900/80 hover:bg-zinc-900/40">
                        {/* Left Column */}
                        <td className="w-10 select-none text-right pr-2 py-0.5 text-[10px] text-zinc-600 bg-zinc-950 border-r border-zinc-800/80">
                          {row.left?.leftLineNum ?? ''}
                        </td>
                        <td
                          className={`w-[calc(50%-2.5rem)] px-2.5 py-0.5 whitespace-pre-wrap break-all border-r border-zinc-800 ${
                            row.left?.type === 'remove'
                              ? 'bg-red-950/45 text-red-300'
                              : row.left === null
                              ? 'bg-zinc-950/90'
                              : 'text-zinc-300'
                          }`}
                        >
                          {row.left ? (
                            <>
                              <span className="inline-block w-4 select-none opacity-60">
                                {row.left.type === 'remove' ? '-' : ' '}
                              </span>
                              {row.left.content}
                            </>
                          ) : (
                            ''
                          )}
                        </td>

                        {/* Right Column */}
                        <td className="w-10 select-none text-right pr-2 py-0.5 text-[10px] text-zinc-600 bg-zinc-950 border-r border-zinc-800/80">
                          {row.right?.rightLineNum ?? ''}
                        </td>
                        <td
                          className={`w-[calc(50%-2.5rem)] px-2.5 py-0.5 whitespace-pre-wrap break-all ${
                            row.right?.type === 'add'
                              ? 'bg-emerald-950/45 text-emerald-300'
                              : row.right === null
                              ? 'bg-zinc-950/90'
                              : 'text-zinc-300'
                          }`}
                        >
                          {row.right ? (
                            <>
                              <span className="inline-block w-4 select-none opacity-60">
                                {row.right.type === 'add' ? '+' : ' '}
                              </span>
                              {row.right.content}
                            </>
                          ) : (
                            ''
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full border-collapse">
                  <tbody>
                    {displayedLines.map((line, idx) => (
                      <tr
                        key={idx}
                        className={`border-b border-zinc-900/70 ${
                          line.type === 'add'
                            ? 'bg-emerald-950/40 text-emerald-300'
                            : line.type === 'remove'
                            ? 'bg-red-950/40 text-red-300'
                            : 'text-zinc-300'
                        }`}
                      >
                        <td className="w-10 select-none text-right pr-2 py-0.5 text-[10px] text-zinc-600 border-r border-zinc-800/70">
                          {line.leftLineNum ?? ''}
                        </td>
                        <td className="w-10 select-none text-right pr-2 py-0.5 text-[10px] text-zinc-600 border-r border-zinc-800/70">
                          {line.rightLineNum ?? ''}
                        </td>
                        <td className="w-6 select-none text-center py-0.5 font-bold opacity-75">
                          {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
                        </td>
                        <td className="px-2 py-0.5 whitespace-pre-wrap break-all">{line.content}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      ) : (
        /* MODE 2: SINGLE JSON FORMATTER & VALIDATOR */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="flex flex-col rounded-xl bg-zinc-900 border border-zinc-800 overflow-hidden">
            <div className="px-4 py-2.5 bg-zinc-950/70 border-b border-zinc-800 flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200">Raw JSON Input</span>
              <button
                onClick={() => setSingleInput('')}
                className="text-xs text-zinc-400 hover:text-red-400 flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /> Clear
              </button>
            </div>
            <textarea
              value={singleInput}
              onChange={(e) => setSingleInput(e.target.value)}
              onDrop={(e) => handleFileDrop(e, 'single')}
              placeholder="Paste or drop .json file..."
              className="w-full h-96 bg-zinc-950/30 p-3 font-mono text-xs text-zinc-200 resize-none focus:outline-none leading-relaxed"
              spellCheck="false"
            />
            {leftError && (
              <div className="px-4 py-2 bg-red-950/50 border-t border-red-900/60 text-red-400 text-xs flex items-center gap-2 font-mono">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{leftError}</span>
              </div>
            )}
          </div>

          <div className="flex flex-col rounded-xl bg-zinc-900 border border-zinc-800 overflow-hidden">
            <div className="px-4 py-2.5 bg-zinc-950/70 border-b border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-emerald-400">Validated Output</span>
                {!leftError && singleOutput && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-950 border border-emerald-800 text-emerald-400">
                    Valid JSON
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setMinifySingle((prev) => !prev)}
                  className={`px-2.5 py-1 text-xs rounded-lg border flex items-center gap-1 transition-colors ${
                    minifySingle
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                      : 'bg-zinc-800 border-zinc-700 text-zinc-300 hover:bg-zinc-700'
                  }`}
                >
                  <Minimize2 className="w-3 h-3" />
                  <span>{minifySingle ? 'Unminify' : 'Minify'}</span>
                </button>
                <button
                  onClick={() => handleCopy(singleOutput, 'single')}
                  disabled={!singleOutput || !!leftError}
                  className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-medium rounded-lg flex items-center gap-1 transition-colors"
                >
                  {copiedKey === 'single' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'single' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
            <pre className="w-full h-96 bg-zinc-950/40 p-3 font-mono text-xs text-emerald-300 whitespace-pre-wrap overflow-auto leading-relaxed">
              {leftError ? (
                <span className="text-zinc-600 italic">Fix JSON syntax error to view formatted output...</span>
              ) : (
                singleOutput || <span className="text-zinc-600 italic">Waiting for input...</span>
              )}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
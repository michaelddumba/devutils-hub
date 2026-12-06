import React, { useState } from 'react';
import { Lock, Copy, Check } from 'lucide-react';

export default function KeyFormatter() {
  const [input, setInput] = useState('DATABASE_URL="postgres://user:pass@localhost:5432/db"\nPRIVATE_KEY="-----BEGIN PRIVATE KEY-----\\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC..."');
  const [mode, setMode] = useState<'unescape' | 'escape' | 'env-json' | 'clean-pem'>('unescape');
  const [copied, setCopied] = useState(false);

  const formatKey = (raw: string) => {
    if (!raw.trim()) return '';
    try {
      if (mode === 'unescape') return raw.replace(/\\n/g, '\n');
      if (mode === 'escape') return raw.replace(/\n/g, '\\n');
      if (mode === 'clean-pem') {
        const lines = raw.trim().split('\n');
        const header = lines.find((l) => l.startsWith('-----BEGIN'));
        const footer = lines.find((l) => l.startsWith('-----END'));
        const body = lines.filter((l) => !l.startsWith('-----')).join('').replace(/\s+/g, '');
        const chunks = body.match(/.{1,64}/g)?.join('\n') || body;
        return [header, chunks, footer].filter(Boolean).join('\n');
      }
      if (mode === 'env-json') {
        const result: Record<string, string> = {};
        raw.split('\n').forEach((line) => {
          const trimmed = line.trim();
          if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
            const idx = trimmed.indexOf('=');
            const k = trimmed.slice(0, idx).trim();
            let v = trimmed.slice(idx + 1).trim();
            if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
              v = v.slice(1, -1);
            }
            result[k] = v;
          }
        });
        return JSON.stringify(result, null, 2);
      }
      return raw;
    } catch {
      return 'Formatting error.';
    }
  };

  const output = formatKey(input);

  const handleCopy = () => {
    navigator.clipboard.writeText(output);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 w-full">
      <div className="flex flex-col bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-zinc-950/70 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-400" />
            <span className="text-xs font-semibold text-zinc-200">Raw Key or Secret</span>
          </div>
          <span className="text-[10px] text-emerald-400 bg-emerald-950/50 border border-emerald-800/80 px-2 py-0.5 rounded-full font-medium">
            Zero Network Traffic
          </span>
        </div>
        <div className="p-2.5 bg-zinc-950/40 border-b border-zinc-800 flex flex-wrap gap-1.5">
          {[
            { id: 'unescape', label: 'Unescape \\n' },
            { id: 'escape', label: 'Escape \\n' },
            { id: 'clean-pem', label: 'Clean PEM' },
            { id: 'env-json', label: '.env -> JSON' }
          ].map((m) => (
            <button
              key={m.id}
              onClick={() => setMode(m.id as any)}
              className={`px-2.5 py-1 text-xs rounded-lg border transition-all ${
                mode === m.id
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 font-medium'
                  : 'bg-zinc-800/60 border-zinc-700/50 text-zinc-400 hover:bg-zinc-800'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          className="w-full h-64 lg:h-80 bg-zinc-950/20 p-3 font-mono text-xs text-zinc-200 resize-none focus:outline-none leading-relaxed"
          placeholder="Paste multiline keys, escaped certificates, or env vars..."
          spellCheck="false"
        />
      </div>

      <div className="flex flex-col bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-zinc-950/70 border-b border-zinc-800 flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-200">Clean Formatted Output</span>
          <button
            onClick={handleCopy}
            disabled={!output}
            className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white text-xs font-medium rounded transition-colors flex items-center gap-1"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
        <pre className="w-full h-64 lg:h-full bg-zinc-950/40 p-3 font-mono text-xs text-amber-300 whitespace-pre-wrap overflow-auto leading-relaxed break-all">
          {output || <span className="text-zinc-600 italic">Formatted output will appear here...</span>}
        </pre>
      </div>
    </div>
  );
}
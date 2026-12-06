import React, { useState } from 'react';
import { Key, ShieldCheck, ShieldAlert, Copy, Check, Trash2 } from 'lucide-react';
import { parseJwt } from '@/utils/jwt';

const DEFAULT_JWT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFsZXggRGV2ZWxvcGVyIiwiaWF0IjoxNTE2MjM5MDIyLCJleHAiOjE5MjQ5NjI0MDB9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

export default function JwtInspector() {
  const [token, setToken] = useState(DEFAULT_JWT);
  const [copiedSection, setCopiedSection] = useState<string | null>(null);

  const { header, payload, isExpired, expDate, error } = parseJwt(token);

  const copyToClipboard = (text: string, section: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSection(section);
    setTimeout(() => setCopiedSection(null), 1500);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 w-full">
      <div className="lg:col-span-5 flex flex-col bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden shadow-sm">
        <div className="px-4 py-3 bg-zinc-950/70 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Key className="w-4 h-4 text-emerald-400" />
            <span className="text-xs font-semibold text-zinc-200">Raw Encoded Token</span>
          </div>
          <button
            onClick={() => setToken('')}
            className="text-xs text-zinc-400 hover:text-zinc-100 flex items-center gap-1 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear
          </button>
        </div>
        <div className="p-3 flex-1 bg-zinc-950/30">
          <textarea
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Paste your JWT token here (eyJhbG...)"
            className="w-full h-72 lg:h-full bg-transparent font-mono text-xs text-emerald-300 resize-none focus:outline-none break-all leading-relaxed"
            spellCheck="false"
          />
        </div>
        {error && (
          <div className="px-4 py-2.5 bg-red-950/40 border-t border-red-900/50 text-red-400 text-xs flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span className="font-mono truncate">{error}</span>
          </div>
        )}
      </div>

      <div className="lg:col-span-7 flex flex-col gap-4">
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg ${isExpired ? 'bg-red-500/10 text-red-400' : 'bg-emerald-500/10 text-emerald-400'}`}>
              {isExpired ? <ShieldAlert className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
            </div>
            <div>
              <div className="text-xs text-zinc-400">Expiration Status</div>
              <div className="text-sm font-semibold text-zinc-100">
                {!expDate ? 'No exp claim detected' : isExpired ? 'Expired Token' : 'Active & Valid'}
              </div>
            </div>
          </div>
          {expDate && (
            <div className="text-right">
              <div className="text-[10px] text-zinc-500 uppercase tracking-wider font-semibold">Expires At</div>
              <div className="text-xs font-mono text-zinc-300">{expDate.toUTCString()}</div>
            </div>
          )}
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-zinc-950/70 border-b border-zinc-800 flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-400">Header: Algorithm & Type</span>
            <button
              onClick={() => copyToClipboard(JSON.stringify(header, null, 2), 'header')}
              disabled={!header}
              className="text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1 transition-colors"
            >
              {copiedSection === 'header' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copiedSection === 'header' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <pre className="p-3 text-xs font-mono text-sky-300 bg-zinc-950/30 overflow-x-auto">
            {header ? JSON.stringify(header, null, 2) : '// No valid header found'}
          </pre>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 bg-zinc-950/70 border-b border-zinc-800 flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-400">Payload: Data Claims</span>
            <button
              onClick={() => copyToClipboard(JSON.stringify(payload, null, 2), 'payload')}
              disabled={!payload}
              className="text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1 transition-colors"
            >
              {copiedSection === 'payload' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copiedSection === 'payload' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <pre className="p-3 text-xs font-mono text-emerald-300 bg-zinc-950/30 overflow-x-auto max-h-64">
            {payload ? JSON.stringify(payload, null, 2) : '// No valid payload found'}
          </pre>
        </div>
      </div>
    </div>
  );
}
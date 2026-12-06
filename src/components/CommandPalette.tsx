import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  X,
  ArrowRight,
  Clock,
  Sparkles,
  Home,
  CornerDownLeft,
  Shield,
  Coins,
  KeyRound,
  Image as ImageIcon,
  FileText,
  Receipt,
  GitCompare,
  TrendingUp,
  QrCode,
  Code2,
  Wrench
} from 'lucide-react';
import type { ToolMetadata } from '@/data/tools';

interface CommandPaletteProps {
  tools: ToolMetadata[];
}

const RECENT_STORAGE_KEY = 'devutils_recent_tools_v1';

export function getToolIcon(id: string) {
  switch (id) {
    case 'jwt-inspector':
      return Shield;
    case 'crypto-units':
      return Coins;
    case 'zero-trust-keys':
      return KeyRound;
    case 'universal-image-converter':
      return ImageIcon;
    case 'pdf-studio':
      return FileText;
    case 'invoice-generator':
      return Receipt;
    case 'json-diff-formatter':
      return GitCompare;
    case 'margin-runway-calculator':
    case 'crypto-profit-dca':
      return TrendingUp;
    case 'qr-vcard-generator':
      return QrCode;
    case 'evm-solidity-toolkit':
      return Code2;
    default:
      return Wrench;
  }
}

export default function CommandPalette({ tools }: CommandPaletteProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [recentIds, setRecentIds] = useState<string[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(RECENT_STORAGE_KEY) || '[]');
      if (Array.isArray(saved)) setRecentIds(saved);

      const match = window.location.pathname.match(/^\/tools\/([^/]+)/);
      if (match?.[1]) {
        const currentId = match[1];
        setRecentIds((prev) => {
          const next = [currentId, ...prev.filter((id) => id !== currentId)].slice(0, 4);
          localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
          return next;
        });
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
        return;
      }

      if (e.key === '/' && !isOpen) {
        const tag = (e.target as HTMLElement)?.tagName;
        const isEditable =
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          (e.target as HTMLElement)?.isContentEditable;
        if (!isEditable) {
          e.preventDefault();
          setIsOpen(true);
        }
      }

      if (e.key === 'Escape' && isOpen) {
        e.preventDefault();
        setIsOpen(false);
      }
    };

    const handleCustomOpen = () => setIsOpen(true);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('devutils:open-palette', handleCustomOpen);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('devutils:open-palette', handleCustomOpen);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [isOpen]);

  const filteredTools = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      const recentSet = new Set(recentIds);
      const recents = recentIds
        .map((id) => tools.find((t) => t.id === id))
        .filter((t): t is ToolMetadata => Boolean(t));
      const rest = tools.filter((t) => !recentSet.has(t.id));
      return [...recents, ...rest];
    }

    const tokens = trimmed.split(/\s+/);

    return tools
      .map((tool) => {
        const nameLower = tool.name.toLowerCase();
        const catLower = tool.category.toLowerCase();
        const descLower = tool.description.toLowerCase();
        const kwLower = tool.keywords.join(' ').toLowerCase();
        const haystack = `${nameLower} ${catLower} ${descLower} ${kwLower} ${tool.id}`;

        const matchesAll = tokens.every((tok) => haystack.includes(tok));
        if (!matchesAll) return null;

        let score = 0;
        if (nameLower.startsWith(trimmed)) score += 100;
        else if (nameLower.includes(trimmed)) score += 60;
        if (kwLower.includes(trimmed)) score += 40;
        if (catLower.includes(trimmed)) score += 25;

        return { tool, score };
      })
      .filter((entry): entry is { tool: ToolMetadata; score: number } => entry !== null)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.tool);
  }, [tools, query, recentIds]);

  const showHomeAction = !query.trim() || 'home directory all tools'.includes(query.trim().toLowerCase());
  const totalItems = filteredTools.length + (showHomeAction ? 1 : 0);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    const container = listRef.current;
    if (!container) return;
    const activeEl = container.querySelector(`[data-palette-idx="${selectedIndex}"]`);
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  const navigateTo = (href: string, toolId?: string) => {
    if (toolId) {
      try {
        const next = [toolId, ...recentIds.filter((id) => id !== toolId)].slice(0, 4);
        localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
    }
    setIsOpen(false);
    window.location.href = href;
  };

  const handleModalKeyDown = (e: React.KeyboardEvent) => {
    if (totalItems === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % totalItems);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + totalItems) % totalItems);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedIndex < filteredTools.length) {
        const chosen = filteredTools[selectedIndex];
        navigateTo(`/tools/${chosen.id}`, chosen.id);
      } else if (showHomeAction) {
        navigateTo('/');
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-black/50 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setIsOpen(false);
      }}
      onKeyDown={handleModalKeyDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        className="w-full max-w-xl bg-white border border-gray-300 rounded-xl shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Top Charcoal Search Bar (#4A4A4A) */}
        <div className="flex items-center gap-3 px-4 py-3.5 bg-[#4A4A4A] border-b-2 border-[#F48120]">
          <Search className="w-4 h-4 text-[#F48120] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tools, formats, or actions (e.g. pdf, diff, invoice, qr, abi)..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-gray-300 focus:outline-none"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="text-gray-300 hover:text-white p-1"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-gray-200 bg-[#3A3A3A] border border-white/20 rounded">
            ESC
          </kbd>
        </div>

        {/* Results List (#FFFFFF) */}
        <div ref={listRef} className="max-h-[380px] overflow-y-auto p-2 space-y-1 bg-white">
          {filteredTools.length === 0 && !showHomeAction ? (
            <div className="py-10 text-center text-xs text-gray-500">
              No tools matching <span className="text-gray-900 font-mono font-semibold">"{query}"</span>
            </div>
          ) : (
            <>
              {filteredTools.length > 0 && (
                <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-gray-500 flex items-center justify-between">
                  <span>{query.trim() ? 'Matching Utilities' : 'Utilities & Workstations'}</span>
                  {!query.trim() && recentIds.length > 0 && (
                    <span className="flex items-center gap-1 text-[#2C93E3]">
                      <Clock className="w-3 h-3" /> Recent first
                    </span>
                  )}
                </div>
              )}

              {filteredTools.map((tool, idx) => {
                const Icon = getToolIcon(tool.id);
                const isSelected = idx === selectedIndex;
                const isRecent = !query.trim() && recentIds.includes(tool.id);

                return (
                  <button
                    key={tool.id}
                    type="button"
                    data-palette-idx={idx}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => navigateTo(`/tools/${tool.id}`, tool.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#2C93E3]/10 border border-[#2C93E3]/40 text-gray-900'
                        : 'border border-transparent text-gray-700 hover:bg-[#F3F4F6]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                          isSelected
                            ? 'bg-[#2C93E3] border-[#2C93E3] text-white'
                            : 'bg-[#F3F4F6] border-gray-200 text-gray-600'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-gray-900 truncate">{tool.name}</span>
                          {isRecent && (
                            <span className="text-[9px] px-1.5 py-0.2 bg-[#F3F4F6] border border-gray-200 text-gray-600 rounded font-mono">
                              Recent
                            </span>
                          )}
                          {tool.badge && (
                            <span className="text-[9px] px-1.5 py-0.2 bg-[#F48120] text-white rounded font-semibold">
                              {tool.badge}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-gray-500 truncate mt-0.5">{tool.description}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="hidden sm:inline text-[10px] font-mono text-gray-500">
                        {tool.category}
                      </span>
                      <ArrowRight
                        className={`w-3.5 h-3.5 transition-transform ${
                          isSelected ? 'text-[#2C93E3] translate-x-0.5' : 'text-gray-400'
                        }`}
                      />
                    </div>
                  </button>
                );
              })}

              {showHomeAction && (
                <div className="pt-1 mt-1 border-t border-gray-200">
                  <button
                    type="button"
                    data-palette-idx={filteredTools.length}
                    onMouseEnter={() => setSelectedIndex(filteredTools.length)}
                    onClick={() => navigateTo('/')}
                    className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      selectedIndex === filteredTools.length
                        ? 'bg-[#2C93E3]/10 border border-[#2C93E3]/40 text-gray-900'
                        : 'border border-transparent text-gray-600 hover:bg-[#F3F4F6]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 text-xs font-medium">
                      <Home className="w-3.5 h-3.5 text-[#2C93E3]" />
                      <span>All Utilities Directory</span>
                    </div>
                    <span className="text-[10px] font-mono text-gray-400">/</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Light Gray Footer (#F3F4F6) */}
        <div className="px-4 py-2 bg-[#F3F4F6] border-t border-gray-200 flex items-center justify-between text-[11px] text-gray-500">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 bg-white border border-gray-300 rounded font-mono text-[10px] text-gray-700">↑↓</kbd>
              Navigate
            </span>
            <span className="flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 bg-white border border-gray-300 rounded font-mono text-[10px] text-gray-700 flex items-center">
                <CornerDownLeft className="w-2.5 h-2.5" />
              </kbd>
              Open
            </span>
          </div>
          <span className="flex items-center gap-1 text-gray-600 font-medium">
            <Sparkles className="w-3 h-3 text-[#F48120]" /> 100% Client-Side
          </span>
        </div>
      </div>
    </div>
  );
}
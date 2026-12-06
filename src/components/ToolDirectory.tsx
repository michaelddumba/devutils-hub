import React, { useState, useMemo } from 'react';
import {
  Search,
  ArrowUpRight,
  Command,
  Layers,
  X
} from 'lucide-react';
import type { ToolMetadata } from '@/data/tools';
import { getToolIcon } from './CommandPalette';

interface ToolDirectoryProps {
  tools: ToolMetadata[];
}

export default function ToolDirectory({ tools }: ToolDirectoryProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [filterQuery, setFilterQuery] = useState<string>('');

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tool of tools) {
      counts.set(tool.category, (counts.get(tool.category) || 0) + 1);
    }
    return [
      { name: 'All', count: tools.length },
      ...Array.from(counts.entries()).map(([name, count]) => ({ name, count }))
    ];
  }, [tools]);

  const visibleTools = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return tools.filter((tool) => {
      const matchesCat = selectedCategory === 'All' || tool.category === selectedCategory;
      if (!matchesCat) return false;
      if (!q) return true;

      const haystack = `${tool.name} ${tool.category} ${tool.description} ${tool.keywords.join(' ')}`.toLowerCase();
      return q.split(/\s+/).every((tok) => haystack.includes(tok));
    });
  }, [tools, selectedCategory, filterQuery]);

  const openGlobalPalette = () => {
    window.dispatchEvent(new CustomEvent('devutils:open-palette'));
  };

  return (
    <div className="space-y-6 w-full">
      {/* Filter Controls Bar (#F3F4F6) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#F3F4F6] border border-gray-200 rounded-xl p-3.5">
        {/* Category Pills (#2C93E3 active state matching "DCR Fields") */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          {categories.map((cat) => {
            const isActive = selectedCategory === cat.name;
            return (
              <button
                key={cat.name}
                type="button"
                onClick={() => setSelectedCategory(cat.name)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#2C93E3] text-white shadow-sm'
                    : 'bg-white text-gray-700 border border-gray-200 hover:border-[#2C93E3]/50 hover:text-[#2C93E3]'
                }`}
              >
                {cat.name === 'All' && <Layers className="w-3.5 h-3.5" />}
                <span>{cat.name}</span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                    isActive ? 'bg-white/20 text-white' : 'bg-[#F3F4F6] text-gray-600'
                  }`}
                >
                  {cat.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Inline Search & Cmd+K Launcher */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter utilities..."
              className="w-full bg-white border border-gray-300 rounded-lg pl-8 pr-7 py-1.5 text-xs text-gray-800 placeholder:text-gray-400 focus:border-[#2C93E3] focus:outline-none"
            />
            {filterQuery && (
              <button
                type="button"
                onClick={() => setFilterQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                aria-label="Clear filter"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={openGlobalPalette}
            className="px-2.5 py-1.5 bg-[#4A4A4A] hover:bg-[#3A3A3A] text-white rounded-lg text-xs flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
            title="Open Quick Command Palette"
          >
            <Command className="w-3.5 h-3.5 text-[#F48120]" />
            <kbd className="font-mono text-[11px]">K</kbd>
          </button>
        </div>
      </div>

      {/* Tools Grid */}
      {visibleTools.length === 0 ? (
        <div className="p-12 bg-[#F3F4F6] border border-gray-200 rounded-xl text-center space-y-3">
          <p className="text-sm text-gray-600">
            No tools match <span className="font-mono text-gray-900">"{filterQuery}"</span> in{' '}
            <span className="text-[#2C93E3] font-semibold">{selectedCategory}</span>.
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('All');
              setFilterQuery('');
            }}
            className="px-4 py-1.5 bg-[#F48120] hover:bg-[#DC6E12] text-white text-xs font-semibold rounded-lg"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleTools.map((tool) => {
            const Icon = getToolIcon(tool.id);
            return (
              <a
                key={tool.id}
                href={`/tools/${tool.id}`}
                className="group bg-white hover:bg-[#F3F4F6]/50 border border-gray-200 hover:border-[#F48120] rounded-xl p-5 flex flex-col justify-between gap-4 transition-all shadow-sm hover:shadow-md"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="w-9 h-9 rounded-lg bg-[#2C93E3]/10 border border-[#2C93E3]/25 group-hover:bg-[#F48120] group-hover:border-[#F48120] flex items-center justify-center text-[#2C93E3] group-hover:text-white transition-colors">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex items-center gap-1.5">
                      {tool.badge && (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-[#2C93E3] text-white font-semibold">
                          {tool.badge}
                        </span>
                      )}
                      <ArrowUpRight className="w-4 h-4 text-gray-400 group-hover:text-[#F48120] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                    </div>
                  </div>

                  <div>
                    <h2 className="text-sm font-bold text-gray-900 group-hover:text-[#F48120] transition-colors">
                      {tool.name}
                    </h2>
                    <p className="text-xs text-gray-600 leading-relaxed mt-1.5 line-clamp-2">
                      {tool.description}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-gray-100 flex items-center justify-between text-[11px]">
                  <span className="font-mono text-gray-500">{tool.category}</span>
                  <span className="font-semibold text-[#2C93E3] group-hover:text-[#F48120] transition-colors">
                    Open Tool →
                  </span>
                </div>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
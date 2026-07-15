'use client';

import { useState } from 'react';
import { isAddress } from 'viem';
import { getTokensForChain, findToken } from '@/config/tokens';
import type { Token } from '@/config/chains';

interface TokenSelectProps {
  chainId: number | undefined;
  selected: Token | null;
  onSelect: (token: Token) => void;
  exclude?: Token | null;
}

export function TokenSelect({ chainId, selected, onSelect, exclude }: TokenSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const tokens = chainId ? getTokensForChain(chainId) : [];
  const filtered = tokens.filter(
    (t) =>
      t.address.toLowerCase() !== exclude?.address.toLowerCase() &&
      (t.symbol.toLowerCase().includes(search.toLowerCase()) ||
        t.name.toLowerCase().includes(search.toLowerCase()) ||
        t.address.toLowerCase().includes(search.toLowerCase()))
  );

  const handleSearch = () => {
    if (chainId && isAddress(search)) {
      const found = findToken(chainId, search);
      if (found) {
        onSelect(found);
        setOpen(false);
        setSearch('');
      }
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="rounded-lg bg-slate-700 px-3 py-1.5 text-sm font-medium hover:bg-slate-600 min-w-[80px]"
      >
        {selected?.symbol ?? '选择'}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 z-50 w-72 rounded-xl bg-slate-800 border border-slate-700 shadow-xl">
          <div className="p-3 border-b border-slate-700">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="搜索名称或粘贴地址"
              className="w-full rounded-lg bg-slate-900 px-3 py-2 text-sm outline-none"
            />
          </div>
          <div className="max-h-60 overflow-y-auto">
            {filtered.map((token) => (
              <button
                key={token.address}
                type="button"
                onClick={() => {
                  onSelect(token);
                  setOpen(false);
                  setSearch('');
                }}
                className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-700 text-left"
              >
                <span className="font-medium">{token.symbol}</span>
                <span className="text-xs text-slate-500">{token.name}</span>
              </button>
            ))}
            {filtered.length === 0 && (
              <p className="px-4 py-3 text-sm text-slate-500">未找到代币</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

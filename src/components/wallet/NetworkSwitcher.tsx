'use client';

import { useSwitchChain } from 'wagmi';
import { SUPPORTED_CHAIN_IDS, chainConfigs } from '@/config/chains';
import type { SupportedChainId } from '@/config/chains';

export function NetworkSwitcher() {
  const { switchChain, isPending } = useSwitchChain();

  return (
    <div className="flex gap-1">
      {SUPPORTED_CHAIN_IDS.map((id) => {
        const config = chainConfigs[id as SupportedChainId];
        return (
          <button
            key={id}
            type="button"
            disabled={isPending}
            onClick={() => switchChain({ chainId: id })}
            className="rounded-lg px-3 py-1.5 text-xs font-medium bg-slate-700 hover:bg-slate-600 disabled:opacity-50 transition-colors"
          >
            {config.name}
          </button>
        );
      })}
    </div>
  );
}

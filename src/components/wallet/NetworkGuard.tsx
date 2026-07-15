'use client';

import { useAccount, useSwitchChain } from 'wagmi';
import { isSupportedChain, chainConfigs } from '@/config/chains';
import type { SupportedChainId } from '@/config/chains';
import type { ReactNode } from 'react';

interface NetworkGuardProps {
  children: ReactNode;
  targetChainId?: number;
}

export function NetworkGuard({ children, targetChainId }: NetworkGuardProps) {
  const { isConnected, chainId } = useAccount();
  const { switchChain, isPending } = useSwitchChain();

  if (!isConnected) {
    return <>{children}</>;
  }

  if (chainId && !isSupportedChain(chainId)) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/95">
        <div className="max-w-md rounded-2xl bg-slate-800 p-8 text-center border border-slate-700">
          <h2 className="text-xl font-bold mb-3">不支持的网络</h2>
          <p className="text-slate-400 mb-6">
            请切换回受支持的网络（以太坊 / BSC / Polygon）
          </p>
          <div className="flex flex-col gap-2">
            {[1, 56, 137].map((id) => (
              <button
                key={id}
                type="button"
                disabled={isPending}
                onClick={() => switchChain({ chainId: id })}
                className="rounded-lg bg-primary-600 px-4 py-2 font-medium hover:bg-primary-700 disabled:opacity-50"
              >
                切换到 {chainConfigs[id as SupportedChainId].name}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (targetChainId && chainId !== targetChainId && isSupportedChain(targetChainId)) {
    const target = chainConfigs[targetChainId as SupportedChainId];
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/95">
        <div className="max-w-md rounded-2xl bg-slate-800 p-8 text-center border border-slate-700">
          <h2 className="text-xl font-bold mb-3">网络不匹配</h2>
          <p className="text-slate-400 mb-6">
            当前页面需要 {target.name} 网络，请切换网络后继续
          </p>
          <button
            type="button"
            disabled={isPending}
            onClick={() => switchChain({ chainId: targetChainId })}
            className="rounded-lg bg-primary-600 px-6 py-2 font-medium hover:bg-primary-700 disabled:opacity-50"
          >
            切换到 {target.name}
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

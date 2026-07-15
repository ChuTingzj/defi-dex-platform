'use client';

import { useState } from 'react';
import { useAccount, useChainId } from 'wagmi';
import { toDisplay } from '@/lib/bigint';
import { findToken } from '@/config/tokens';
import { useFarmData } from '@/hooks/useFarmData';
import { useStake } from '@/hooks/useStake';
import { useHarvest } from '@/hooks/useHarvest';
import { useAllowance } from '@/hooks/useAllowance';
import { getChainConfig } from '@/config/chains';
import { toBigInt } from '@/lib/bigint';
import { TxStatus } from '@/hooks/useTransaction';
import { TransactionToast } from '@/components/common/TransactionToast';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';

export function PoolList() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const config = getChainConfig(chainId);
  const { pools, isLoading, isConfigured, rewardPerBlock, totalAllocPoint } =
    useFarmData(chainId, address);
  const { stake, approveStakingToken, state: stakeState, reset: resetStake } =
    useStake(chainId);
  const { harvest, state: harvestState, reset: resetHarvest } = useHarvest(chainId);

  const [stakeAmounts, setStakeAmounts] = useState<Record<number, string>>({});

  if (!isConfigured) {
    return (
      <div className="rounded-xl bg-slate-800/80 border border-slate-700 p-8 text-center">
        <p className="text-slate-400">Staking 合约尚未部署</p>
        <p className="text-xs text-slate-500 mt-2">
          请设置 NEXT_PUBLIC_STAKING_ADDRESS_{chainId} 环境变量
        </p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner />
      </div>
    );
  }

  if (pools.length === 0) {
    return (
      <div className="rounded-xl bg-slate-800/80 border border-slate-700 p-8 text-center text-slate-400">
        暂无矿池
      </div>
    );
  }

  const activeState =
    stakeState.status !== TxStatus.Idle
      ? stakeState
      : harvestState.status !== TxStatus.Idle
        ? harvestState
        : { status: TxStatus.Idle };

  const handleStake = async (pid: number) => {
    const token = findToken(chainId, pools[pid]?.stakingToken ?? '');
    const amountStr = stakeAmounts[pid] ?? '';
    if (!token || !amountStr) return;

    try {
      const amount = toBigInt(amountStr, token.decimals);
      await approveStakingToken(pools[pid]!.stakingToken, amount);
      await stake(pid, amount);
      setStakeAmounts((prev) => ({ ...prev, [pid]: '' }));
    } catch {
      // handled in state
    }
  };

  return (
    <div className="space-y-4">
      {pools.map((pool) => {
        const token = findToken(chainId, pool.stakingToken);
        const apr =
          rewardPerBlock && totalAllocPoint && totalAllocPoint > 0n && pool.totalStaked > 0n
            ? (
                (Number(rewardPerBlock) * Number(pool.allocPoint)) /
                Number(totalAllocPoint) *
                28800 *
                365 /
                Number(pool.totalStaked)
              ).toFixed(2)
            : '—';

        return (
          <div
            key={pool.pid}
            className="rounded-xl bg-slate-800/80 border border-slate-700 p-4"
          >
            <div className="flex justify-between items-start mb-3">
              <div>
                <h3 className="font-semibold">Pool #{pool.pid}</h3>
                <p className="text-sm text-slate-400">
                  质押: {token?.symbol ?? pool.stakingToken.slice(0, 8)}
                </p>
              </div>
              <div className="text-right text-sm">
                <p className="text-green-400">APR ~{apr}%</p>
                <p className="text-slate-500">
                  TVL: {toDisplay(pool.totalStaked, token?.decimals ?? 18)}
                </p>
              </div>
            </div>

            {isConnected && (
              <>
                <p className="text-sm text-amber-400 mb-2">
                  待领取: {toDisplay(pool.pendingReward, 18)} REWARD
                </p>
                <div className="flex gap-2 mb-3">
                  <input
                    type="text"
                    value={stakeAmounts[pool.pid] ?? ''}
                    onChange={(e) => {
                      if (/^\d*\.?\d*$/.test(e.target.value)) {
                        setStakeAmounts((prev) => ({
                          ...prev,
                          [pool.pid]: e.target.value,
                        }));
                      }
                    }}
                    placeholder="质押数量"
                    className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-sm outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleStake(pool.pid)}
                    className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium hover:bg-primary-700"
                  >
                    Stake
                  </button>
                  <button
                    type="button"
                    onClick={() => harvest(pool.pid)}
                    disabled={pool.pendingReward === 0n}
                    className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium hover:bg-amber-700 disabled:opacity-50"
                  >
                    Harvest
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })}

      {activeState.status !== TxStatus.Idle && (
        <TransactionToast
          state={activeState}
          onDismiss={() => {
            resetStake();
            resetHarvest();
          }}
        />
      )}
    </div>
  );
}

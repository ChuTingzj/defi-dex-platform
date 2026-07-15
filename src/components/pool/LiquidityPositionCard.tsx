'use client';

import { useState } from 'react';
import { useAccount, useChainId } from 'wagmi';
import { getTokensForChain, findToken } from '@/config/tokens';
import { toDisplay } from '@/lib/bigint';
import { usePairAddress, useUserPoolShare } from '@/hooks/usePoolData';
import { useRemoveLiquidity } from '@/hooks/useAddLiquidity';
import { TxStatus } from '@/hooks/useTransaction';
import { TransactionToast } from '@/components/common/TransactionToast';
import type { Address } from 'viem';

export function LiquidityPositionCard() {
  const { address } = useAccount();
  const chainId = useChainId();
  const tokens = getTokensForChain(chainId);

  if (tokens.length < 2) return null;

  const tokenA = tokens[0]!;
  const tokenB = tokens[1]!;

  return (
    <PositionItem
      chainId={chainId}
      tokenA={tokenA.address}
      tokenB={tokenB.address}
      account={address}
    />
  );
}

function PositionItem({
  chainId,
  tokenA,
  tokenB,
  account,
}: {
  chainId: number;
  tokenA: Address;
  tokenB: Address;
  account?: Address;
}) {
  const pairAddress = usePairAddress(chainId, tokenA, tokenB);
  const { lpBalance, amount0, amount1, token0, token1 } = useUserPoolShare(
    chainId,
    pairAddress,
    account
  );
  const [removePercent, setRemovePercent] = useState(100);
  const { removeLiquidity, state, reset } = useRemoveLiquidity();

  if (!account || !lpBalance || lpBalance === 0n) return null;

  const token0Info = findToken(chainId, token0 ?? tokenA);
  const token1Info = findToken(chainId, token1 ?? tokenB);

  const handleRemove = async () => {
    if (!account || !lpBalance) return;
    const liquidity = (lpBalance * BigInt(removePercent)) / 100n;
    await removeLiquidity({
      chainId,
      tokenA: token0 ?? tokenA,
      tokenB: token1 ?? tokenB,
      liquidity,
      to: account,
    });
  };

  return (
    <div className="rounded-xl bg-slate-800/80 border border-slate-700 p-4">
      <div className="flex justify-between items-center mb-3">
        <h3 className="font-semibold">
          {token0Info?.symbol}/{token1Info?.symbol}
        </h3>
        <span className="text-xs text-slate-400">
          LP: {toDisplay(lpBalance, 18)}
        </span>
      </div>
      <div className="text-sm text-slate-400 space-y-1 mb-4">
        <p>
          {token0Info?.symbol}: {token0Info ? toDisplay(amount0, token0Info.decimals) : '0'}
        </p>
        <p>
          {token1Info?.symbol}: {token1Info ? toDisplay(amount1, token1Info.decimals) : '0'}
        </p>
      </div>
      <div className="flex gap-2 mb-3">
        {[25, 50, 75, 100].map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setRemovePercent(p)}
            className={`flex-1 rounded-lg py-1 text-xs ${
              removePercent === p ? 'bg-primary-600' : 'bg-slate-700'
            }`}
          >
            {p}%
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={handleRemove}
        disabled={state.status !== TxStatus.Idle && state.status !== TxStatus.Success && state.status !== TxStatus.Reverted}
        className="w-full rounded-lg bg-red-600/80 py-2 text-sm font-medium hover:bg-red-600 disabled:opacity-50"
      >
        移除流动性
      </button>
      {state.status !== TxStatus.Idle && (
        <TransactionToast state={state} onDismiss={reset} />
      )}
    </div>
  );
}

'use client';

import { useState, useEffect, useMemo } from 'react';
import { useAccount, useChainId } from 'wagmi';
import { ConnectButton } from '@rainbow-me/rainbowkit';
import { getTokensForChain } from '@/config/tokens';
import { getChainConfig } from '@/config/chains';
import { toBigInt, toDisplay } from '@/lib/bigint';
import { useUIStore } from '@/stores/uiStore';
import { useAllowance, useTokenBalance } from '@/hooks/useAllowance';
import { useApprove } from '@/hooks/useApprove';
import { useAddLiquidity } from '@/hooks/useAddLiquidity';
import { usePairAddress, usePoolReserves } from '@/hooks/usePoolData';
import { TxStatus } from '@/hooks/useTransaction';
import { TokenAmountInput } from '@/components/common/TokenAmountInput';
import { TokenSelect } from '@/components/swap/TokenSelect';
import { TransactionToast } from '@/components/common/TransactionToast';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import type { Token } from '@/config/chains';

export function AddLiquidityForm() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const config = getChainConfig(chainId);
  const { slippageBps, approveInfinite } = useUIStore();

  const defaultTokens = getTokensForChain(chainId);
  const [tokenA, setTokenA] = useState<Token | null>(defaultTokens[0] ?? null);
  const [tokenB, setTokenB] = useState<Token | null>(defaultTokens[1] ?? null);
  const [amountAStr, setAmountAStr] = useState('');

  useEffect(() => {
    const tokens = getTokensForChain(chainId);
    setTokenA(tokens[0] ?? null);
    setTokenB(tokens[1] ?? null);
    setAmountAStr('');
  }, [chainId]);

  const amountA = useMemo(() => {
    if (!amountAStr || !tokenA) return undefined;
    try {
      return toBigInt(amountAStr, tokenA.decimals);
    } catch {
      return undefined;
    }
  }, [amountAStr, tokenA]);

  const pairAddress = usePairAddress(chainId, tokenA?.address, tokenB?.address);
  const { reserves } = usePoolReserves(chainId, pairAddress);

  const amountB = useMemo(() => {
    if (!amountA || !reserves || !tokenA || !tokenB) return undefined;
    const [r0, r1] = reserves;
    if (r0 === 0n || r1 === 0n) return amountA;
    return (amountA * r1) / r0;
  }, [amountA, reserves, tokenA, tokenB]);

  const amountBStr = amountB && tokenB ? toDisplay(amountB, tokenB.decimals) : '';

  const { balance: balanceA } = useTokenBalance(chainId, tokenA?.address, address);
  const { needsApproval: needsApprovalA } = useAllowance(
    chainId,
    tokenA?.address,
    address,
    config?.contracts.router
  );
  const { needsApproval: needsApprovalB } = useAllowance(
    chainId,
    tokenB?.address,
    address,
    config?.contracts.router
  );

  const { approve: approveA, state: approveStateA, reset: resetA } = useApprove(
    chainId,
    tokenA?.address,
    amountA,
    approveInfinite
  );
  const { approve: approveB, state: approveStateB, reset: resetB } = useApprove(
    chainId,
    tokenB?.address,
    amountB,
    approveInfinite
  );
  const { addLiquidity, state: addState, reset: resetAdd } = useAddLiquidity();

  const needsApproveA = amountA && amountA > 0n && needsApprovalA(amountA);
  const needsApproveB = amountB && amountB > 0n && needsApprovalB(amountB);

  const handleAdd = async () => {
    if (!tokenA || !tokenB || !amountA || !amountB || !address) return;
    await addLiquidity({
      chainId,
      tokenA,
      tokenB,
      amountADesired: amountA,
      amountBDesired: amountB,
      to: address,
      slippageBps,
    });
  };

  const activeState = [approveStateA, approveStateB, addState].find(
    (s) => s.status !== TxStatus.Idle
  ) ?? { status: TxStatus.Idle };

  return (
    <div className="w-full max-w-md mx-auto">
      <div className="rounded-2xl bg-slate-800/80 border border-slate-700 p-4 space-y-4">
        <h2 className="text-lg font-semibold">添加流动性</h2>

        <div className="relative">
          <TokenAmountInput
            label="Token A"
            value={amountAStr}
            onChange={setAmountAStr}
            symbol={tokenA?.symbol}
            balance={balanceA && tokenA ? toDisplay(balanceA, tokenA.decimals) : '0'}
          />
          <div className="absolute right-4 top-12">
            <TokenSelect chainId={chainId} selected={tokenA} onSelect={setTokenA} exclude={tokenB} />
          </div>
        </div>

        <div className="relative">
          <TokenAmountInput
            label="Token B"
            value={amountBStr}
            onChange={() => {}}
            symbol={tokenB?.symbol}
            disabled
          />
          <div className="absolute right-4 top-12">
            <TokenSelect chainId={chainId} selected={tokenB} onSelect={setTokenB} exclude={tokenA} />
          </div>
        </div>

        {!isConnected ? (
          <ConnectButton.Custom>
            {({ openConnectModal }) => (
              <button
                type="button"
                onClick={openConnectModal}
                className="w-full rounded-xl bg-primary-600 py-3 font-semibold"
              >
                连接钱包
              </button>
            )}
          </ConnectButton.Custom>
        ) : needsApproveA ? (
          <button
            type="button"
            onClick={() => approveA()}
            className="w-full rounded-xl bg-amber-600 py-3 font-semibold"
          >
            Approve {tokenA?.symbol}
          </button>
        ) : needsApproveB ? (
          <button
            type="button"
            onClick={() => approveB()}
            className="w-full rounded-xl bg-amber-600 py-3 font-semibold"
          >
            Approve {tokenB?.symbol}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleAdd}
            disabled={!amountA || !amountB}
            className="w-full rounded-xl bg-primary-600 py-3 font-semibold disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <LoadingSpinner className="h-4 w-4 hidden" />
            添加流动性
          </button>
        )}
      </div>

      <TransactionToast
        state={activeState}
        onDismiss={() => {
          resetA();
          resetB();
          resetAdd();
        }}
      />
    </div>
  );
}

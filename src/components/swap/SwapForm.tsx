'use client';

import { useState, useEffect, useMemo } from 'react';
import { useAccount, useChainId } from 'wagmi';
import { ConnectButton } from '@rainbow-me/rainbowkit';
import { getChainConfig } from '@/config/chains';
import { getTokensForChain } from '@/config/tokens';
import { toBigInt, toDisplay } from '@/lib/bigint';
import { computeAmountOutMin } from '@/lib/slippage';
import { useUIStore } from '@/stores/uiStore';
import { useSwapQuote } from '@/hooks/useSwapQuote';
import { useAllowance, useTokenBalance } from '@/hooks/useAllowance';
import { useApprove } from '@/hooks/useApprove';
import { useSwap } from '@/hooks/useSwap';
import { TxStatus } from '@/hooks/useTransaction';
import { TokenAmountInput } from '@/components/common/TokenAmountInput';
import { TokenSelect } from '@/components/swap/TokenSelect';
import { SlippageSettings } from '@/components/swap/SlippageSettings';
import { TransactionToast } from '@/components/common/TransactionToast';
import { LoadingSpinner } from '@/components/common/LoadingSpinner';
import type { Token } from '@/config/chains';

export function SwapForm() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const config = getChainConfig(chainId);
  const { slippageBps, approveInfinite } = useUIStore();

  const defaultTokens = getTokensForChain(chainId);
  const [tokenIn, setTokenIn] = useState<Token | null>(defaultTokens[1] ?? null);
  const [tokenOut, setTokenOut] = useState<Token | null>(defaultTokens[0] ?? null);
  const [amountInStr, setAmountInStr] = useState('');

  useEffect(() => {
    const tokens = getTokensForChain(chainId);
    setTokenIn(tokens[1] ?? null);
    setTokenOut(tokens[0] ?? null);
    setAmountInStr('');
  }, [chainId]);

  const amountIn = useMemo(() => {
    if (!amountInStr || !tokenIn) return undefined;
    try {
      return toBigInt(amountInStr, tokenIn.decimals);
    } catch {
      return undefined;
    }
  }, [amountInStr, tokenIn]);

  const { amountOut, path, isLoading: quoteLoading } = useSwapQuote(
    chainId,
    tokenIn,
    tokenOut,
    amountIn
  );

  const { balance } = useTokenBalance(chainId, tokenIn?.address, address);
  const { needsApproval, refetch: refetchAllowance } = useAllowance(
    chainId,
    tokenIn?.address,
    address,
    config?.contracts.router
  );

  const { approve, state: approveState, reset: resetApprove } = useApprove(
    chainId,
    tokenIn?.address,
    amountIn,
    approveInfinite
  );

  const { swap, state: swapState, reset: resetSwap } = useSwap();

  const balanceDisplay = balance && tokenIn ? toDisplay(balance, tokenIn.decimals) : '0';
  const amountOutDisplay =
    amountOut && tokenOut ? toDisplay(amountOut, tokenOut.decimals) : '0';

  const requiresApproval =
    amountIn !== undefined && amountIn > 0n && needsApproval(amountIn);

  const isPending =
    approveState.status !== TxStatus.Idle && approveState.status !== TxStatus.Success &&
    approveState.status !== TxStatus.Reverted ||
    swapState.status !== TxStatus.Idle && swapState.status !== TxStatus.Success &&
    swapState.status !== TxStatus.Reverted;

  const handleSwap = async () => {
    if (!tokenIn || !tokenOut || !amountIn || !amountOut || !path || !address) return;
    try {
      await swap({
        chainId,
        amountIn,
        amountOut,
        path,
        to: address,
        slippageBps,
      });
    } catch {
      // error handled in state
    }
  };

  const handleApprove = async () => {
    try {
      await approve();
      await refetchAllowance();
    } catch {
      // error handled in state
    }
  };

  const activeState =
    approveState.status !== TxStatus.Idle ? approveState : swapState;
  const resetActive = () => {
    resetApprove();
    resetSwap();
  };

  const swapDisabled =
    !isConnected ||
    !amountIn ||
    amountIn === 0n ||
    !amountOut ||
    quoteLoading ||
    isPending;

  return (
    <div className="w-full max-w-md mx-auto">
      <div className="rounded-2xl bg-slate-800/80 border border-slate-700 p-4 space-y-3">
        <div className="flex justify-between items-center">
          <h2 className="text-lg font-semibold">Swap</h2>
          <SlippageSettings />
        </div>

        <div className="relative space-y-1">
          <TokenAmountInput
            label="支付"
            value={amountInStr}
            onChange={setAmountInStr}
            symbol={tokenIn?.symbol}
            balance={balanceDisplay}
            onMax={() => {
              if (balance && tokenIn) {
                setAmountInStr(toDisplay(balance, tokenIn.decimals));
              }
            }}
          />
          <div className="absolute right-4 top-12">
            <TokenSelect
              chainId={chainId}
              selected={tokenIn}
              onSelect={setTokenIn}
              exclude={tokenOut}
            />
          </div>
        </div>

        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => {
              const tmp = tokenIn;
              setTokenIn(tokenOut);
              setTokenOut(tmp);
            }}
            className="rounded-full bg-slate-700 p-2 hover:bg-slate-600"
          >
            ↕
          </button>
        </div>

        <div className="relative space-y-1">
          <TokenAmountInput
            label="获得"
            value={amountOutDisplay}
            onChange={() => {}}
            symbol={tokenOut?.symbol}
            disabled
          />
          <div className="absolute right-4 top-12">
            <TokenSelect
              chainId={chainId}
              selected={tokenOut}
              onSelect={setTokenOut}
              exclude={tokenIn}
            />
          </div>
        </div>

        {amountOut && tokenOut && (
          <div className="text-xs text-slate-400 space-y-1 px-1">
            <p>
              最少获得:{' '}
              {toDisplay(computeAmountOutMin(amountOut, slippageBps), tokenOut.decimals)}{' '}
              {tokenOut.symbol}
            </p>
            {quoteLoading && (
              <p className="flex items-center gap-1">
                <LoadingSpinner className="h-3 w-3" /> 获取报价中...
              </p>
            )}
          </div>
        )}

        {!isConnected ? (
          <ConnectButton.Custom>
            {({ openConnectModal }) => (
              <button
                type="button"
                onClick={openConnectModal}
                className="w-full rounded-xl bg-primary-600 py-3 font-semibold hover:bg-primary-700"
              >
                连接钱包
              </button>
            )}
          </ConnectButton.Custom>
        ) : requiresApproval ? (
          <button
            type="button"
            onClick={handleApprove}
            disabled={isPending}
            className="w-full rounded-xl bg-amber-600 py-3 font-semibold hover:bg-amber-700 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {isPending && <LoadingSpinner className="h-4 w-4" />}
            Approve {tokenIn?.symbol}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSwap}
            disabled={swapDisabled}
            className="w-full rounded-xl bg-primary-600 py-3 font-semibold hover:bg-primary-700 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {isPending && <LoadingSpinner className="h-4 w-4" />}
            Swap
          </button>
        )}
      </div>

      <TransactionToast state={activeState} onDismiss={resetActive} />
    </div>
  );
}

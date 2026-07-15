'use client';

import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getChainConfig } from '@/config/chains';
import { UNISWAP_V2_ROUTER_ABI } from '@/config/abis';
import { DEADLINE_MINUTES } from '@/lib/constants';
import { computeAmountOutMin } from '@/lib/slippage';
import { useTransaction } from '@/hooks/useTransaction';
import type { Address } from 'viem';

interface SwapParams {
  chainId: number;
  amountIn: bigint;
  amountOut: bigint;
  path: Address[];
  to: Address;
  slippageBps: number;
}

export function useSwap() {
  const { execute, state, reset } = useTransaction();
  const queryClient = useQueryClient();

  const swap = useCallback(
    async ({ chainId, amountIn, amountOut, path, to, slippageBps }: SwapParams) => {
      const config = getChainConfig(chainId);
      if (!config) throw new Error('Unsupported chain');

      const amountOutMin = computeAmountOutMin(amountOut, slippageBps);
      const deadline = BigInt(Math.floor(Date.now() / 1000) + DEADLINE_MINUTES * 60);

      const hash = await execute(
        {
          address: config.contracts.router,
          abi: UNISWAP_V2_ROUTER_ABI,
          functionName: 'swapExactTokensForTokens',
          args: [amountIn, amountOutMin, path, to, deadline],
          chainId,
        },
        'swap'
      );

      await queryClient.invalidateQueries({ queryKey: ['balance'] });
      return hash;
    },
    [execute, queryClient]
  );

  return { swap, state, reset };
}
